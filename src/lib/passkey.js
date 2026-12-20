// Passkeys as a second sign-in step (server/routes/passkeys.js).
//
// The website uses the browser's WebAuthn API. The apps can't — their page
// origin is https://localhost / capacitor://localhost, which can't own a
// passkey — so they go through the native passkey APIs via
// @capgo/capacitor-passkey, naming the website's origin, which the site's
// /.well-known association files vouch for. Both paths send the server the
// same JSON.

import { isNativeApp } from '@/lib/platform.js'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

// The relying-party origin the apps claim. Must be the site the passkeys
// belong to (WEBAUTHN_RP_ID on the server) and serve the association files.
const SITE_ORIGIN = (() => {
  try { return new URL(import.meta.env.VITE_SITE_URL || '').origin } catch { return null }
})()

// The module, not the plugin: resolving a promise to a Capacitor plugin
// proxy probes its `.then`, which the proxy throws on.
const passkeyModule = () => import('@capgo/capacitor-passkey')

/** Whether this device can use a passkey at all. */
export async function passkeysAvailable() {
  if (isNativeApp) {
    if (!SITE_ORIGIN) return false
    try { return (await (await passkeyModule()).CapacitorPasskey.isSupported()).available } catch { return false }
  }
  return typeof window !== 'undefined' && !!window.PublicKeyCredential
}

async function createCredential(optionsJSON) {
  if (isNativeApp) {
    return (await passkeyModule()).CapacitorPasskey.createCredential({ origin: SITE_ORIGIN, publicKey: optionsJSON })
  }
  const { startRegistration } = await import('@simplewebauthn/browser')
  return startRegistration({ optionsJSON })
}

async function getCredential(optionsJSON) {
  if (isNativeApp) {
    // `mediation` must be there: the plugin tells a sign-in from a new
    // passkey by it, and without it reads the request as a new passkey and
    // fails on `publicKey.rp.id` (undefined is not an object).
    return (await passkeyModule()).CapacitorPasskey.getCredential({ origin: SITE_ORIGIN, publicKey: optionsJSON, mediation: 'optional' })
  }
  const { startAuthentication } = await import('@simplewebauthn/browser')
  return startAuthentication({ optionsJSON })
}

const errorText = (err) => `${err?.name || ''} ${err?.code || ''} ${err?.message || ''} ${err?.data?.native?.failureReason || ''}`

/**
 * The app isn't linked to the website, so the phone refuses passkeys for it
 * (#1587): iOS says "Application … is not associated with domain …",
 * Android that the app's signature doesn't match the site's assetlinks.json.
 * Happens in a personal test build, or before APPLE_TEAM_ID /
 * ANDROID_CERT_SHA256 publish the association files. Nothing the person can
 * fix, so it gets its own plain message instead of looking like a cancel.
 */
export function isPasskeyAppNotLinked(err) {
  return /not associated with (the )?domain|associated domain|RP ID .*(not|cannot).*(associated|validated)|assetlinks|does not match.*(signature|digital asset)/i.test(errorText(err))
}

// The user closing the system sheet isn't an error worth a red message.
export function isPasskeyCancel(err) {
  if (isPasskeyAppNotLinked(err)) return false
  return /NotAllowedError|cancel/i.test(errorText(err))
}

/** Adding a passkey in Settings failed: what to tell them (null = say nothing). */
export function addPasskeyErrorMessage(err) {
  if (isPasskeyAppNotLinked(err)) return tr('Passkeys aren’t available in this version of the app yet. Sign in with your password instead.')
  if (isPasskeyCancel(err)) return null
  return err?.message || tr('Passkey check didn’t work.')
}

/**
 * Whether a refused passkey call was refused because the page didn't have
 * focus (Chrome: "The document is not focused."), as when its "Save
 * password?" bubble is up the moment the password form goes away (#1469).
 * A refusal that comes back almost at once without a prompt counts too,
 * since a person can't close a prompt that fast.
 */
export function refusedUnfocused(err, elapsedMs) {
  if (!isPasskeyCancel(err)) return false
  const s = `${err?.message || ''}`
  return /focus/i.test(s) || elapsedMs < 1200 || (typeof document !== 'undefined' && !document.hasFocus())
}

/** Resolves true once the page has focus (at once if it has), false after `ms`. */
export function waitForFocus(ms = 30000) {
  if (typeof document === 'undefined') return Promise.resolve(false)
  if (document.hasFocus() && document.visibilityState === 'visible') return Promise.resolve(true)
  return new Promise((resolve) => {
    const done = (ok) => { clearTimeout(timer); window.removeEventListener('focus', onFocus); resolve(ok) }
    const onFocus = () => done(true)
    const timer = setTimeout(() => done(false), ms)
    window.addEventListener('focus', onFocus)
  })
}

/**
 * What to tell someone whose passkey check at sign-in didn't work. Browsers
 * report "no passkey for this account on this device" and "cancelled" as the
 * same error, so one message covers both, and every case points to the other
 * ways on the screen (authenticator, emailed code, backup code).
 */
export function passkeyErrorMessage(err) {
  const s = errorText(err)
  if (isPasskeyAppNotLinked(err)) {
    return tr('Passkeys aren’t available in this version of the app yet. Use a different way below.')
  }
  if (/NotSupported|not supported|isn.t supported|PublicKeyCredential/i.test(s)) {
    return tr('This browser can’t use passkeys. Use a different way below.')
  }
  if (isPasskeyCancel(err)) {
    return tr('No passkey was used. This device may not have a passkey for your account, or the check was cancelled. Try again, or use a different way below.')
  }
  if (/isn.t registered to this account|No passkey is set up/i.test(s)) {
    return tr('That passkey isn’t set up for this account. Use a different way below.')
  }
  return `${err?.message || tr('Passkey check didn’t work.')} ${tr('Use a different way below.')}`
}

async function post(path, body, token) {
  const res = await fetch(`${apiUrl}/auth/passkey${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body || {}),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Passkey request failed.')
  return data
}

/** Second step of sign-in: answer the server's challenge with a passkey. */
// `ready` is the challenge that came back with the password step (#1471);
// without it (a retry, an older server) the page asks for one.
export async function signInWithPasskey(tempToken, ready = null) {
  const options = ready || await post('/challenge/options', { tempToken })
  const response = await getCredential(options)
  return post('/challenge/verify', { tempToken, response }) // { token, user }
}

/** Register a new passkey on the signed-in account. */
export async function addPasskey(token, name) {
  const options = await post('/register/options', {}, token)
  const response = await createCredential(options)
  return post('/register/verify', { response, name }, token)
}

export async function listPasskeys(token) {
  const res = await fetch(`${apiUrl}/auth/passkey`, { headers: { Authorization: `Bearer ${token}` } })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Could not load passkeys.')
  return data.passkeys || []
}

export async function removePasskey(token, id, password) {
  const res = await fetch(`${apiUrl}/auth/passkey/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ password }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Could not remove passkey.')
}

/** A default name for a new passkey, so the list tells them apart. */
export function defaultPasskeyName() {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''
  if (/iPhone/.test(ua)) return 'iPhone'
  if (/iPad/.test(ua)) return 'iPad'
  if (/Android/.test(ua)) return 'Android phone'
  if (/Mac/.test(ua)) return 'Mac'
  if (/Windows/.test(ua)) return 'Windows PC'
  return 'Passkey'
}
