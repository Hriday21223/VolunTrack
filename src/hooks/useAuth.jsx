import { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react'
import { saveSignedOutReason, reasonFromResponse } from '@/lib/signedOutReason.js'
import { keys, read, write, remove } from '@/lib/storage.js'
import {
  findUserByEmail, verifyPassword, createUser, updateUser as persistUser,
  deleteUser, clearUserData, verifyPin, hashPin, hashPassword, sendPinResetCode,
  isResetPinCodeValid, clearPinResetCode,
  sendPasswordResetCode, isResetPasswordCodeValid, clearPasswordResetCode,
  findUserBySyncPin, updateSyncPin,
} from '@/api/index.js'
import { syncPullLogs, ADOPT_KEY } from '@/lib/logSync.js'
import { setTenantCode } from '@/lib/tenant.js'
import { syncKeptSession } from '@/lib/appSession.js'
import { signInWithPasskey } from '@/lib/passkey.js'
import { syncNativeReminders } from '@/lib/nativeReminders.js'
import { clearWidget } from '@/lib/widget.js'
import { forgetNativePushOnSignOut } from '@/lib/nativePush.js'
import { syncLanguageWithServer, tr } from '@/lib/i18n.js'

const AuthContext = createContext(null)

// While the admin is signed in as a test account, their own token waits here.
export const ADMIN_RETURN_KEY = 'voluntrack:admin-return-token'
export const SESSION_KEY = `${keys.user}::session`

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => read(SESSION_KEY, null))
  // A sign-in token with no saved account yet (#1231): the account is still
  // being fetched, so guarded pages wait instead of bouncing to /login.
  const [checking, setChecking] = useState(() => !read(SESSION_KEY, null) && !!localStorage.getItem('voluntrack:auth_token'))

  // Apps only: keep the Keychain/Keystore copy behind "Keep me signed in" in
  // step with who is signed in — saved, refreshed, or removed on sign-out.
  useEffect(() => { syncKeptSession(user) }, [user])

  // Once per signed-in account per page load, tell the server this device's
  // language if it differs (#416) — so emails can be sent in it. Only a user
  // object that came from the server carries `language`; a local-only account
  // has neither it nor a token, and is skipped.
  const languageSyncedFor = useRef(null)
  useEffect(() => {
    if (!user || !('language' in user) || languageSyncedFor.current === user.id) return
    languageSyncedFor.current = user.id
    syncLanguageWithServer(user.language)
  }, [user])

  // Keep the session in sync across tabs.
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === SESSION_KEY) setUser(e.newValue ? JSON.parse(e.newValue) : null)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  // Re-fetches the session user from the backend so server-side changes
  // (e.g. a school's payment status flipping) show up without a re-login.
  const refreshUser = useCallback(async () => {
    const token = localStorage.getItem('voluntrack:auth_token')
    if (!token) return null
    const apiUrl = import.meta.env.VITE_API_URL || '/api'
    try {
      const r = await fetch(`${apiUrl}/auth/me`, { headers: { Authorization: `Bearer ${token}` } })
      // The server no longer accepts this login: it expired, or the account
      // was signed out everywhere (a password change, or handing a school to
      // a new principal, #550). Sign out here too rather than show a
      // dashboard whose every request now fails.
      if (r.status === 401) {
        const body = await r.json().catch(() => null)
        saveSignedOutReason(reasonFromResponse(body))
        remove(SESSION_KEY)
        localStorage.removeItem('voluntrack:auth_token')
        clearUserData()
        syncNativeReminders([])
        clearWidget()
        setUser(null)
        return null
      }
      if (!r.ok) return null
      const data = await r.json()
      if (data?.user) {
        write(SESSION_KEY, data.user)
        setUser(data.user)
        return data.user
      }
    } catch {}
    return null
  }, [])

  // Refresh user from backend on mount (syncs schoolId, role, etc.)
  useEffect(() => {
    refreshUser().finally(() => setChecking(false))
  }, [refreshUser])

  const login = useCallback(async (email, password, turnstileToken) => {
    // Try backend API first. Only a genuinely unreachable backend (the
    // fetch itself throwing — offline, static-host demo, etc.) falls back
    // to the local-only account. A real response from the backend (wrong
    // password, unknown email, etc.) must surface as a real error instead
    // of silently retrying against a local account that may not match —
    // that used to mask real failures and leave the session with no auth
    // token, breaking every server-backed feature with no explanation.
    const apiUrl = import.meta.env.VITE_API_URL || '/api'
    let response
    try {
      response = await fetch(`${apiUrl}/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ email, password, turnstileToken })
      })
    } catch {
      response = null
    }

    if (response) {
      if (!response.ok) {
        const error = await response.json().catch(() => ({}))
        const e = new Error(error.error || 'Login failed')
        // An inactive student can still message their school (#1174).
        if (error.schoolChatToken) e.schoolChatToken = error.schoolChatToken
        throw e
      }

      const data = await response.json()

      // 2FA required — return the temp token and which second steps the
      // account can answer with (a TOTP code, a passkey, or either).
      if (data.requiresTotp) {
        return { requiresTotp: true, tempToken: data.tempToken, methods: data.methods || ['totp'], passkeyOptions: data.passkeyOptions || null }
      }

      // Privileged account past its MFA deadline. There is deliberately no
      // session token here — the enrolment token opens only the TOTP setup
      // routes, so the user must finish enrolling to get in.
      if (data.requiresMfaEnrollment) {
        return {
          requiresMfaEnrollment: true,
          enrollmentToken: data.enrollmentToken,
          deadline: data.deadline,
          user: data.user,
        }
      }

      // Store the token for future authenticated requests
      localStorage.setItem('voluntrack:auth_token', data.token)

      // Bring the account's server-side logs onto this device, as every
      // sign-in does — see syncPullLogs.
      await syncPullLogs(data.user.id)

      // Store user session
      write(SESSION_KEY, data.user)
      setUser(data.user)
      return data.user
    }

    // Backend unreachable — fall back to local storage for demo mode.
    const account = findUserByEmail(email)
    if (!account) throw new Error('No account with that email.')
    if (!verifyPassword(account, password)) throw new Error('Incorrect password.')
    const { passwordHash, pinHash, resetPinCode, resetPinCodeExpiresAt, ...safe } = account
    write(SESSION_KEY, safe)
    setUser(safe)
    return safe
  }, [])

  // The TOTP step sits between the password (or sync PIN) and the session, so
  // the sign-in's log pull happens here for 2FA accounts.
  const verifyTotp = useCallback(async (tempToken, code) => {
    const apiUrl = import.meta.env.VITE_API_URL || '/api'
    const response = await fetch(`${apiUrl}/auth/totp/challenge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tempToken, code }),
    })
    if (!response.ok) {
      const err = await response.json().catch(() => ({}))
      throw new Error(err.error || 'Invalid code')
    }
    const data = await response.json()
    localStorage.setItem('voluntrack:auth_token', data.token)
    await syncPullLogs(data.user.id)
    write(SESSION_KEY, data.user)
    setUser(data.user)
    return data.user
  }, [])

  // Phone sign-in approval (Dec 22, 2026): once the phone app approved
  // request `id`, trade it for the session, the same way as a code.
  const verifyPhoneApproval = useCallback(async (tempToken, id) => {
    const apiUrl = import.meta.env.VITE_API_URL || '/api'
    const response = await fetch(`${apiUrl}/auth/phone-approval/${encodeURIComponent(id)}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tempToken }),
    })
    if (!response.ok) {
      const err = await response.json().catch(() => ({}))
      throw new Error(err.error || 'Could not sign you in.')
    }
    const data = await response.json()
    localStorage.setItem('voluntrack:auth_token', data.token)
    await syncPullLogs(data.user.id)
    write(SESSION_KEY, data.user)
    setUser(data.user)
    return data.user
  }, [])

  // Two-step sign-in by emailed code (#470): ask for a code, then check it.
  const sendEmailCode = useCallback(async (tempToken) => {
    const apiUrl = import.meta.env.VITE_API_URL || '/api'
    const response = await fetch(`${apiUrl}/auth/email-otp/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tempToken }),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(data.error || 'Could not send the code')
    return data
  }, [])

  const verifyEmailCode = useCallback(async (tempToken, code) => {
    const apiUrl = import.meta.env.VITE_API_URL || '/api'
    const response = await fetch(`${apiUrl}/auth/email-otp/challenge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tempToken, code }),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(data.error || 'Invalid code')
    localStorage.setItem('voluntrack:auth_token', data.token)
    await syncPullLogs(data.user.id)
    write(SESSION_KEY, data.user)
    setUser(data.user)
    return data.user
  }, [])

  // Away lock (#869): re-check the password of the account already signed in.
  // → { ok: true } | { requiresTotp, tempToken, methods } | { noPassword: true }
  // | throws (with .signOut / .triesLeft on a wrong password).
  const reauth = useCallback(async (password, { pin, picks } = {}) => {
    const apiUrl = import.meta.env.VITE_API_URL || '/api'
    const response = await fetch(`${apiUrl}/auth/reauth${picks ? '/picture' : pin != null ? '/pin' : ''}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` },
      body: JSON.stringify(picks ? { picks } : pin != null ? { pin } : { password }),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) {
      const err = new Error(data.error || 'Could not check your password.')
      err.signOut = Boolean(data.signOut)
      err.triesLeft = data.triesLeft
      throw err
    }
    if (data.noPassword) return { noPassword: true }
    if (data.requiresTotp) return { requiresTotp: true, tempToken: data.tempToken, methods: data.methods || ['totp'] }
    localStorage.setItem('voluntrack:auth_token', data.token)
    write(SESSION_KEY, data.user)
    setUser(data.user)
    return { ok: true }
  }, [])

  const verifyPasskey = useCallback(async (tempToken, ready = null) => {
    const data = await signInWithPasskey(tempToken, ready)
    localStorage.setItem('voluntrack:auth_token', data.token)
    await syncPullLogs(data.user.id)
    write(SESSION_KEY, data.user)
    setUser(data.user)
    return data.user
  }, [])

  const verifyBackupCode = useCallback(async (tempToken, code) => {
    const apiUrl = import.meta.env.VITE_API_URL || '/api'
    const response = await fetch(`${apiUrl}/auth/totp/backup-recovery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tempToken, code }),
    })
    if (!response.ok) {
      const err = await response.json().catch(() => ({}))
      throw new Error(err.error || 'Invalid backup code')
    }
    const data = await response.json()
    localStorage.setItem('voluntrack:auth_token', data.token)
    // The last backup code was used and a new set was emailed (#1716):
    // the Backup codes card in Settings says so.
    if (data.newCodesEmailed) sessionStorage.setItem('voluntrack:backup-codes-emailed', '1')
    await syncPullLogs(data.user.id)
    write(SESSION_KEY, data.user)
    setUser(data.user)
    return data.user
  }, [])

  // Picture key as the second step (server/pictureKey.js).
  const verifyPictureKey = useCallback(async (tempToken, picks) => {
    const apiUrl = import.meta.env.VITE_API_URL || '/api'
    const response = await fetch(`${apiUrl}/auth/picture-key/challenge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tempToken, picks }),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) {
      const left = data.triesLeft != null ? ` ${tr('{n} tries left.', { n: data.triesLeft })}` : ''
      throw new Error((data.error || tr('That’s not your picture key.')) + left)
    }
    localStorage.setItem('voluntrack:auth_token', data.token)
    await syncPullLogs(data.user.id)
    write(SESSION_KEY, data.user)
    setUser(data.user)
    return data.user
  }, [])

  // `enrollmentToken` is passed when the user has no session yet because
  // login forced them into enrolment.
  const setupTotp = useCallback(async (enrollmentToken) => {
    const token = enrollmentToken || localStorage.getItem('voluntrack:auth_token')
    if (!token) throw new Error('Not authenticated')
    const apiUrl = import.meta.env.VITE_API_URL || '/api'
    const response = await fetch(`${apiUrl}/auth/totp/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    })
    if (!response.ok) {
      const err = await response.json().catch(() => ({}))
      throw new Error(err.error || 'Failed to set up 2FA')
    }
    return response.json()
  }, [])

  const verifyTotpSetup = useCallback(async (code, enrollmentToken) => {
    const token = enrollmentToken || localStorage.getItem('voluntrack:auth_token')
    if (!token) throw new Error('Not authenticated')
    const apiUrl = import.meta.env.VITE_API_URL || '/api'
    const response = await fetch(`${apiUrl}/auth/totp/verify-setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ code }),
    })
    if (!response.ok) {
      const err = await response.json().catch(() => ({}))
      throw new Error(err.error || 'Invalid code')
    }
    const data = await response.json()
    // Enrolment completed with no prior session: the server issues the real
    // token here, which is what turns forced enrolment into a way in rather
    // than a dead end.
    if (data.token) {
      localStorage.setItem('voluntrack:auth_token', data.token)
      await syncPullLogs(data.user.id)
    }
    write(SESSION_KEY, data.user)
    setUser(data.user)
    return data.user
  }, [])

  const disableTotp = useCallback(async (password) => {
    const token = localStorage.getItem('voluntrack:auth_token')
    if (!token) throw new Error('Not authenticated')
    const apiUrl = import.meta.env.VITE_API_URL || '/api'
    const response = await fetch(`${apiUrl}/auth/totp/disable`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ password }),
    })
    if (!response.ok) {
      const err = await response.json().catch(() => ({}))
      throw new Error(err.error || 'Failed to disable 2FA')
    }
    const data = await response.json()
    write(SESSION_KEY, data.user)
    setUser(data.user)
    return data.user
  }, [])

  const loginWithPin = useCallback(async (email, pin) => {
    const account = findUserByEmail(email)
    if (!account) throw new Error(tr('PIN sign-in is for accounts saved on this device. Use your password, or "Use sync PIN" below to bring your account here.'))
    if (!verifyPin(account, pin)) throw new Error('Incorrect PIN.')
    const { passwordHash, pinHash, resetPinCode, resetPinCodeExpiresAt, ...safe } = account
    write(SESSION_KEY, safe)
    setUser(safe)
    return safe
  }, [])

  const loginWithSyncPin = useCallback(async (syncPin, turnstileToken) => {
    // Mirrors login()/register(): only a genuinely unreachable backend (the
    // fetch itself throwing) falls back to the local-only account. A real
    // backend response (invalid/expired PIN) must surface as an error rather
    // than silently "succeeding" against a local account.
    const apiUrl = import.meta.env.VITE_API_URL || '/api'
    let response
    try {
      response = await fetch(`${apiUrl}/auth/sync-login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ syncPin, turnstileToken })
      })
    } catch {
      response = null
    }

    if (response) {
      if (!response.ok) {
        const error = await response.json().catch(() => ({}))
        throw new Error(error.error || 'Invalid sync PIN')
      }

      const data = await response.json()

      // 2FA required — the PIN has already been spent server-side; the caller
      // finishes with verifyTotp(tempToken, code) — or
      // verifyPasskey when `methods` includes 'passkey'.
      if (data.requiresTotp) {
        return { requiresTotp: true, tempToken: data.tempToken, methods: data.methods || ['totp'], emailSent: Boolean(data.emailSent) }
      }

      // Store the token for future authenticated requests
      localStorage.setItem('voluntrack:auth_token', data.token)

      // Bring this account's server-side logs onto the new device before the
      // session goes live, so DataProvider's user-change effect re-reads them
      // in the same pass. Best-effort — never blocks the sync from succeeding.
      await syncPullLogs(data.user.id)

      // Store user session
      write(SESSION_KEY, data.user)
      setUser(data.user)
      return data.user
    }

    // Backend unreachable — fall back to local storage for demo mode.
    const account = findUserBySyncPin(syncPin)
    if (!account) throw new Error('Invalid sync PIN.')
    const { passwordHash, pinHash, resetPinCode, resetPinCodeExpiresAt, ...safe } = account
    write(SESSION_KEY, safe)
    setUser(safe)
    return safe
  }, [])

  // Step one of sign-up (#310): the server checks the form and emails a
  // 6-digit code, which register() then sends as `emailCode`. Resolves
  // { offline: true } when the backend is unreachable, where register() makes
  // a local-only demo account that needs no code.
  const sendSignupCode = useCallback(async (data) => {
    const apiUrl = import.meta.env.VITE_API_URL || '/api'
    let response
    try {
      response = await fetch(`${apiUrl}/auth/register/send-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
    } catch {
      return { offline: true }
    }
    const result = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(result.error || 'Could not send the verification code.')
    return result
  }, [])

  const register = useCallback(async (data) => {
    // See login()'s comment — only a genuinely unreachable backend falls
    // back to a local-only account. A real backend response (e.g. "email
    // already exists") must surface as a real error, not silently create a
    // token-less local account instead.
    const apiUrl = import.meta.env.VITE_API_URL || '/api'
    let response
    try {
      response = await fetch(`${apiUrl}/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(data)
      })
    } catch {
      response = null
    }

    if (response) {
      if (!response.ok) {
        const error = await response.json().catch(() => ({}))
        throw new Error(error.error || 'Registration failed')
      }

      const result = await response.json()

      // An under-13 sign-up is created locked: there is no session until a
      // parent approves it by email, so there is nothing to store yet.
      if (result.pendingParentalConsent) return { pendingParentalConsent: true }

      // Store the token for future authenticated requests
      localStorage.setItem('voluntrack:auth_token', result.token)

      // A device-only account that asked to keep its hours (#917): send them up.
      await syncPullLogs(result.user.id)

      // Store user session
      write(SESSION_KEY, result.user)
      setUser(result.user)
      return result.user
    }

    // Backend unreachable — fall back to local storage for demo mode.
    const account = createUser(data)
    const { passwordHash, pinHash, resetPinCode, resetPinCodeExpiresAt, ...safe } = account
    write(SESSION_KEY, safe)
    setUser(safe)
    return safe
  }, [])

  // --- School SSO -------------------------------------------------------
  // Email-first routing: ask whether this address belongs to a school with SSO
  // configured. Returns { connectionId, displayName } or null. Never throws —
  // a failure here just means the normal password form stays visible.
  const ssoDiscover = useCallback(async (email) => {
    const apiUrl = import.meta.env.VITE_API_URL || '/api'
    try {
      const res = await fetch(`${apiUrl}/auth/sso/discover?email=${encodeURIComponent(email)}`)
      if (!res.ok) return null
      const data = await res.json()
      return data.sso || null
    } catch {
      return null
    }
  }, [])

  // Full-page navigation, not fetch — the IdP needs to own the browser for the
  // redirect dance (and may need to show its own login/consent screens).
  const ssoStart = useCallback((connectionId, returnTo = '/') => {
    const apiUrl = import.meta.env.VITE_API_URL || '/api'
    const url = `${apiUrl}/auth/sso/${encodeURIComponent(connectionId)}/start?returnTo=${encodeURIComponent(returnTo)}`
    window.location.assign(url.startsWith('http') ? url : `${window.location.origin}${url}`)
  }, [])

  // Redeems the single-use code the callback handed back, producing the same
  // token/session as a password login.
  const ssoExchange = useCallback(async (code) => {
    const apiUrl = import.meta.env.VITE_API_URL || '/api'
    const response = await fetch(`${apiUrl}/auth/sso/exchange`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    })
    if (!response.ok) {
      const err = await response.json().catch(() => ({}))
      throw new Error(err.error || 'Could not complete sign-in.')
    }
    const data = await response.json()
    localStorage.setItem('voluntrack:auth_token', data.token)
    await syncPullLogs(data.user.id)
    write(SESSION_KEY, data.user)
    setUser(data.user)
    return data.user
  }, [])

  // This device remembers the school of whoever signs in (#934), so the next
  // sign-in page shows it; "Not from <school>?" there forgets it. No school
  // (parent, Task Maker, organization): whatever was remembered stays.
  useEffect(() => { if (user?.schoolCode) setTenantCode(user.schoolCode) }, [user?.schoolCode])

  const logout = useCallback(() => {
    // Phone push (#603): forget this install's token while the session still works.
    forgetNativePushOnSignOut()
    remove(SESSION_KEY)
    localStorage.removeItem('voluntrack:auth_token')
    // The admin's own session, kept while trying a test account (#890).
    localStorage.removeItem(ADMIN_RETURN_KEY)
    // Local logs/goals/achievements are stored under one global key, not
    // scoped per account — without this, the next account signed into on
    // this browser would see the previous account's cached local data.
    clearUserData()
    // In the apps, cancel the reminders already booked with the phone now —
    // the runner would only notice the cleared list on its next tick.
    syncNativeReminders([])
    // And the home-screen widget stops showing this account's hours.
    clearWidget()
    setUser(null)
  }, [])

  // "Save my hours to an account" (#917): leave the device-only account
  // without clearing its entries, so the sign-up or sign-in that follows can
  // send them up (ADOPT_KEY, read by syncPullLogs).
  const leaveDeviceAccountKeepingHours = useCallback(() => {
    try { localStorage.setItem(ADOPT_KEY, String(Date.now())) } catch { /* */ }
    remove(SESSION_KEY)
    setUser(null)
  }, [])

  // Switch this browser to another session the server just issued: the admin
  // trying a test account, and back (#890). Local data belongs to the account
  // being left, so it's cleared like at sign-out.
  const adoptSession = useCallback(({ token, user: next }) => {
    clearUserData()
    syncNativeReminders([])
    clearWidget()
    localStorage.setItem('voluntrack:auth_token', token)
    write(SESSION_KEY, next)
    setUser(next)
  }, [])

  // A server-backed account is erased on the server first. Until
  // DELETE /api/auth/account existed this cleared the browser only, so the
  // account and every log stayed in Postgres while the UI said otherwise
  // (#183). A local-only account has nothing to call.
  const deleteAccount = useCallback(async ({ password, email } = {}) => {
    if (!user) return
    const token = localStorage.getItem('voluntrack:auth_token')
    if (token) {
      const apiUrl = import.meta.env.VITE_API_URL || '/api'
      const res = await fetch(`${apiUrl}/auth/account`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ password: password || '', email: email || '' }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        // Nothing local is cleared on failure: the account still exists on the
        // server, and wiping the device would strand it with no way back in.
        throw new Error(data.error || 'Could not delete your account.')
      }
      localStorage.removeItem('voluntrack:auth_token')
    }
    deleteUser(user.id)
    clearUserData()
    syncNativeReminders([])
    remove(SESSION_KEY)
    setUser(null)
  }, [user])

  const updateProfile = useCallback((patch) => {
    if (!user) return null
    const updated = persistUser(user.id, patch)
    if (!updated) return null
    const { passwordHash, pinHash, resetPinCode, resetPinCodeExpiresAt, ...safe } = updated
    write(SESSION_KEY, safe)
    setUser(safe)
    return safe
  }, [user])

  const requestPinReset = useCallback(async (email) => {
    const updated = sendPinResetCode(email)
    if (!updated) throw new Error('No account with that email.')
    return updated.resetPinCode
  }, [])

  const completePinReset = useCallback(async (email, code, pin) => {
    const account = findUserByEmail(email)
    if (!account) throw new Error('No account with that email.')
    if (!isResetPinCodeValid(account, code)) throw new Error('Invalid or expired code.')
    const updated = persistUser(account.id, { pinHash: hashPin(pin), resetPinCode: null, resetPinCodeExpiresAt: null })
    if (!updated) throw new Error('Failed to update PIN.')
    return updated
  }, [])

  const requestPasswordReset = useCallback(async (email) => {
    // No local copy is the normal case on a browser this account has never
    // signed in on. The server owns the code for a server-backed account, so
    // an empty string here just means "nothing local to fall back on".
    const updated = sendPasswordResetCode(email)
    return updated ? updated.resetPasswordCode : ''
  }, [])

  const completePasswordReset = useCallback(async (email, code, password) => {
    // The server is asked first, because for a server-backed account it owns
    // the code (see /api/send-reset-email) and the local copy in this browser
    // is not the one that was emailed. The local check is the fallback for
    // client-only mode and for an account that exists only in this browser.
    const apiUrl = import.meta.env.VITE_API_URL || '/api'
    let serverOk = false
    let serverError = null
    try {
      const res = await fetch(`${apiUrl}/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code, newPassword: password }),
      })
      if (res.ok) {
        serverOk = true
      } else if (res.status !== 503 && res.status !== 404) {
        // 503 = no server database, 404 = no such server account: both mean
        // "this account is local-only", so fall through. Anything else is the
        // server rejecting the code, and must not be papered over locally.
        const body = await res.json().catch(() => ({}))
        serverError = new Error(body.error || 'Invalid or expired code.')
      }
    } catch {
      // Backend unreachable — fall through to the local-only path.
    }
    // The server answers an unknown email like a wrong code (so it can't be
    // used to find accounts); an account that only exists in this browser
    // still resets with its own local code.
    if (serverError) {
      const local = findUserByEmail(email)
      if (!(local && isResetPasswordCodeValid(local, code))) throw serverError
    }

    const account = findUserByEmail(email)
    if (!account) {
      if (serverOk) return null
      throw new Error('No account with that email.')
    }
    if (!serverOk && !isResetPasswordCodeValid(account, code)) {
      throw new Error('Invalid or expired code.')
    }
    const updated = persistUser(account.id, { passwordHash: hashPassword(password), resetPasswordCode: null, resetPasswordCodeExpiresAt: null })
    if (!updated) throw new Error('Failed to update password.')
    return updated
  }, [])

  const setSyncPin = useCallback(async (pin) => {
    if (!user) throw new Error('You must be logged in to set a sync PIN.')
    if (!/^\d{5}$/.test(pin)) throw new Error('Sync PIN must be exactly 5 digits.')
    
    // Mirrors login()/register(): only a genuinely unreachable backend (or no
    // auth token at all — demo mode) falls back to the local-only update. A
    // real backend response (e.g. 409 "This sync PIN is already in use") must
    // surface as an error rather than being silently masked by a local write.
    const apiUrl = import.meta.env.VITE_API_URL || '/api'
    const token = localStorage.getItem('voluntrack:auth_token')
    let response
    if (token) {
      try {
        response = await fetch(`${apiUrl}/auth/sync-pin`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ syncPin: pin })
        })
      } catch {
        response = null
      }
    }

    if (response) {
      if (!response.ok) {
        const error = await response.json().catch(() => ({}))
        throw new Error(error.error || 'Failed to update sync PIN')
      }

      const data = await response.json()

      // Update the user session with the sync PIN
      write(SESSION_KEY, data.user)
      setUser(data.user)
      return data.user
    }

    // No auth token (demo mode) or backend unreachable — fall back to local storage.
    const updated = updateSyncPin(user.id, pin)
    if (!updated) throw new Error('Failed to update sync PIN.')
    const { passwordHash, pinHash, resetPinCode, resetPinCodeExpiresAt, ...safe } = updated
    write(SESSION_KEY, safe)
    setUser(safe)
    return safe
  }, [user])

  return (
    <AuthContext.Provider value={{ user, checking, login, reauth, verifyTotp, verifyPhoneApproval, verifyPasskey, sendEmailCode, verifyEmailCode, verifyBackupCode, verifyPictureKey, setupTotp, verifyTotpSetup, disableTotp, adoptSession, leaveDeviceAccountKeepingHours, loginWithPin, loginWithSyncPin, sendSignupCode, register, logout, deleteAccount, updateProfile, requestPinReset, completePinReset, requestPasswordReset, completePasswordReset, setSyncPin, refreshUser, ssoDiscover, ssoStart, ssoExchange }}>
      {children}
    </AuthContext.Provider>
  )
}

// Hook and provider live together on purpose (standard React context idiom).
// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
