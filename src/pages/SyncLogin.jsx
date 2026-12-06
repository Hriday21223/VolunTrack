import { useState, useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Shield, ArrowRight, Smartphone, Monitor, ScanQrCode, Camera, CameraOff, Fingerprint } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth.jsx'
import Card from '@/components/Card.jsx'
import Toast from '@/components/Toast.jsx'
import Turnstile from '@/components/Turnstile.jsx'
import { turnstileEnabled } from '@/lib/turnstile.js'
import { useSeo } from '@/hooks/useSeo.js'
import { Html5Qrcode } from 'html5-qrcode'
import { passkeyErrorMessage } from '@/lib/passkey.js'
import { tr } from '@/lib/i18n.js'
import ResendCodeButton from '@/components/ResendCodeButton.jsx'

export default function SyncLogin() {
  useSeo({
    title: 'Sync Your Device',
    description: 'Enter your 5-digit sync PIN or scan a QR code to bring your VolunTrack account to a new device.',
    path: '/sync-login',
  })

  const { loginWithSyncPin, verifyTotp, verifyPasskey, verifyBackupCode, sendEmailCode, verifyEmailCode } = useAuth()
  const nav = useNavigate()
  const [syncPin, setSyncPin] = useState('')
  // A sync PIN alone signs an account in, so every attempt — typed or scanned —
  // carries a Turnstile token. The QR callbacks outlive the render that
  // created them, so they read the token through a ref rather than state.
  const [captchaToken, setCaptchaTokenState] = useState('')
  const captchaTokenRef = useRef('')
  const setCaptchaToken = (t) => { captchaTokenRef.current = t; setCaptchaTokenState(t) }
  // Tokens are single-use — bump this to remount the widget after an attempt.
  const [captchaKey, setCaptchaKey] = useState(0)
  const captchaMissing = turnstileEnabled && !captchaToken
  // Spends the current token on one sync attempt and queues a fresh widget.
  const syncWithCaptcha = (pin) => {
    const token = captchaTokenRef.current
    setCaptchaToken('')
    setCaptchaKey((k) => k + 1)
    return loginWithSyncPin(pin, token)
  }
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [toast, setToast] = useState(false)
  const [isMobile, setIsMobile] = useState(false)
  const [scanning, setScanning] = useState(false)
  // Set when the account has 2FA on: the PIN is spent, but no session is
  // issued until the second factor is verified too.
  const [totpTempToken, setTotpTempToken] = useState('')
  const [totpMethods, setTotpMethods] = useState(['totp'])
  const [totpCode, setTotpCode] = useState('')
  const [useBackupCode, setUseBackupCode] = useState(false)
  // Emailed-code second step: the account's own, or the one every sync PIN
  // without another second step needs (sent by the server straight away).
  const [emailMode, setEmailMode] = useState(false)
  const [emailSent, setEmailSent] = useState(false)
  const [emailSentAt, setEmailSentAt] = useState(0)
  const [emailCode, setEmailCode] = useState('')
  // A passkey-only account has no authenticator app: the code box can only
  // ever take one of its backup codes.
  const backupOnly = !totpMethods.includes('totp')
  const usingBackup = useBackupCode || backupOnly
  const scannerRef = useRef(null)
  const scannerInstance = useRef(null)

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)')
    setIsMobile(mq.matches)
    const handler = (e) => setIsMobile(e.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  useEffect(() => {
    return () => {
      if (scannerInstance.current) {
        scannerInstance.current.stop().catch(() => {})
      }
    }
  }, [])

  // What happens after the sync PIN (typed or scanned) is accepted: the
  // second step if one is needed (it always is now), else straight in.
  const afterSync = (result) => {
    if (result?.requiresTotp) {
      const methods = result.methods || ['totp']
      setTotpTempToken(result.tempToken)
      setTotpMethods(methods)
      // Emailed code first when it's the only way, or already on its way.
      setEmailMode(result.emailSent || (methods.length === 1 && methods[0] === 'email'))
      setEmailSent(Boolean(result.emailSent))
      if (result.emailSent) setEmailSentAt(Date.now())
      setSyncPin('')
      setBusy(false)
      return
    }
    setToast(true)
    setTimeout(() => nav('/', { replace: true }), 600)
  }

  const onSendEmail = async () => {
    setErr('')
    setBusy(true)
    try {
      await sendEmailCode(totpTempToken)
      setEmailSent(true)
      setEmailSentAt(Date.now())
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  const onSubmitEmail = async (e) => {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      await verifyEmailCode(totpTempToken, emailCode.trim())
      setToast(true)
      setTimeout(() => nav('/', { replace: true }), 600)
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  const onSubmit = async (e) => {
    e.preventDefault()
    setErr('')
    if (captchaMissing) { setErr(tr('Please complete the CAPTCHA below.')); return }
    setBusy(true)
    try {
      afterSync(await syncWithCaptcha(syncPin))
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  const onSubmitTotp = async (e) => {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      const verify = usingBackup ? verifyBackupCode : verifyTotp
      await verify(totpTempToken, totpCode.trim())
      setToast(true)
      setTimeout(() => nav('/', { replace: true }), 600)
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  const onPasskey = async () => {
    setErr('')
    setBusy(true)
    try {
      await verifyPasskey(totpTempToken)
      setToast(true)
      setTimeout(() => nav('/', { replace: true }), 600)
    } catch (e) {
      setErr(passkeyErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const startScanning = async () => {
    setScanning(true)
    setErr('')
    try {
      const cameras = await Html5Qrcode.getCameras().catch(() => [])
      if (cameras.length === 0) {
        setErr(tr('No camera found. Upload a QR code screenshot below.'))
        return
      }
      const scanner = new Html5Qrcode('qr-reader')
      scannerInstance.current = scanner
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 250, height: 250 } },
        (decodedText) => {
          scanner.stop().catch(() => {})
          scannerInstance.current = null
          setScanning(false)
          const pin = decodedText.replace(/[^0-9]/g, '').slice(0, 5)
          if (pin.length === 5) {
            setSyncPin(pin)
            setBusy(true)
            syncWithCaptcha(pin)
              .then(afterSync)
              .catch((e) => {
                setErr(e.message)
                setBusy(false)
              })
          } else {
            setErr(tr('Invalid QR code — no 5-digit PIN found.'))
            setBusy(false)
          }
        },
        () => {},
      )
    } catch (e) {
      setErr(tr('Camera unavailable. Upload a QR code screenshot below.'))
    }
  }

  const scanFromFile = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setErr('')
    setBusy(true)
    try {
      const scanner = new Html5Qrcode('qr-reader-file')
      scannerInstance.current = scanner
      const decodedText = await scanner.scanFile(file, false)
      const pin = decodedText.replace(/[^0-9]/g, '').slice(0, 5)
      if (pin.length === 5) {
        setSyncPin(pin)
        scannerInstance.current = null
        afterSync(await syncWithCaptcha(pin))
      } else {
        setErr(tr('Invalid QR code — no 5-digit PIN found.'))
        setBusy(false)
        scannerInstance.current = null
      }
    } catch (e) {
      setErr(tr('Could not read QR code from the image. Try a clearer screenshot.'))
      setBusy(false)
      scannerInstance.current = null
    }
  }

  const stopScanning = () => {
    if (scannerInstance.current) {
      scannerInstance.current.stop().catch(() => {})
      scannerInstance.current = null
    }
    setScanning(false)
  }

  return (
    <div className="min-h-screen relative overflow-hidden bg-[radial-gradient(circle_at_top_left,rgba(63,131,68,0.24),transparent_28%),radial-gradient(circle_at_top_right,rgba(160,124,68,0.18),transparent_20%),radial-gradient(circle_at_bottom_left,rgba(39,84,45,0.22),transparent_22%),linear-gradient(180deg,#0a130d_0%,#0f1f15_40%,#151f10_100%)] text-white px-4 py-8">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_10%,rgba(255,255,255,0.08),transparent_14%),radial-gradient(circle_at_80%_20%,rgba(184,149,93,0.18),transparent_18%),radial-gradient(circle_at_50%_80%,rgba(63,131,68,0.16),transparent_16%)]" />
      <div className="relative mx-auto max-w-md">
        <Link to="/login" className="btn-ghost mb-6 inline-flex items-center gap-2 text-sm text-slate-300 hover:text-white">
          <ArrowLeft className="w-4 h-4" />{' '}{tr('Back to sign in')}
        </Link>

        <div className="mb-8 text-center">
          <div className="inline-flex items-center gap-3 rounded-full border border-white/10 bg-slate-900/60 px-4 py-2 text-sm text-brand-100 shadow-soft backdrop-blur">
            {isMobile ? <Monitor className="w-4 h-4" /> : <Smartphone className="w-4 h-4" />}
            {isMobile ? tr('Laptop sync') : tr('Mobile sync')}
          </div>
        </div>

        <Card padded={false} className="overflow-hidden border border-white/10 bg-slate-950/80 shadow-soft">
          <div className="bg-[radial-gradient(circle_at_top_left,rgba(56,189,248,0.12),transparent_25%),radial-gradient(circle_at_bottom_right,rgba(168,85,247,0.14),transparent_25%)] p-8">
            <div className="flex items-center justify-between mb-6">
              <div>
                <p className="text-sm text-brand-200 uppercase tracking-[0.3em]">{tr('Sync your device')}</p>
                <h1 className="text-3xl font-bold text-white">{tr('Enter sync PIN')}</h1>
              </div>
              <Shield className="w-12 h-12 text-brand-400" />
            </div>

            <div id="qr-reader-file" className="hidden" />
            {scanning ? (
              <div className="space-y-4">
                <div id="qr-reader" ref={scannerRef} className="w-full overflow-hidden rounded-xl" />
                <div className="border-t border-white/10 pt-4">
                  <p className="text-xs text-slate-400 mb-2 text-center">{tr('Upload a QR code screenshot')}</p>
                  <label className="btn-secondary w-full flex items-center justify-center cursor-pointer">
                    <Camera className="w-4 h-4 mr-2" />{' '}{tr('Choose QR image')}
                    <input type="file" accept="image/*" className="hidden" onChange={scanFromFile} />
                  </label>
                </div>
                <button onClick={stopScanning} className="btn-ghost w-full text-sm">
                  <CameraOff className="w-4 h-4 mr-2" />{' '}{tr('Cancel')}
                </button>
              </div>
            ) : totpTempToken && emailMode ? (
              <>
                <p className="text-sm text-slate-300 mb-6">
                  {emailSent
                    ? tr('To finish syncing, enter the 6-digit code we just emailed to your account’s email address.')
                    : tr('To finish syncing, we’ll email a 6-digit code to your account’s email address.')}
                </p>
                {emailSent ? (
                  <form onSubmit={onSubmitEmail} className="space-y-5">
                    <div>
                      <label className="label text-slate-300" htmlFor="emailCode">{tr('6-digit code')}</label>
                      <input
                        id="emailCode"
                        type="text"
                        required
                        autoFocus
                        autoComplete="one-time-code"
                        inputMode="numeric"
                        maxLength={6}
                        className="input bg-slate-900/80 text-white border-white/10 text-center text-2xl tracking-widest font-mono"
                        placeholder="123456"
                        value={emailCode}
                        onChange={(e) => setEmailCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                      />
                    </div>
                    <button type="submit" className="btn-primary w-full py-3 text-sm font-semibold" disabled={busy}>
                      {busy ? tr('Verifying…') : <>{tr('Verify and sync')}{' '}<ArrowRight className="w-4 h-4" /></>}
                    </button>
                  </form>
                ) : (
                  <button type="button" onClick={onSendEmail} className="btn-primary w-full py-3 text-sm font-semibold" disabled={busy}>
                    {busy ? tr('Sending…') : tr('Email me a code')}
                  </button>
                )}

                {err && <div className="mt-4 rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-100">{err}</div>}

                {emailSent && (
                  <div className="mt-4">
                    <ResendCodeButton sentAt={emailSentAt} onClick={onSendEmail} busy={busy} className="w-full text-center text-sm text-sky-200 font-semibold hover:text-white disabled:opacity-60" />
                  </div>
                )}
                {(totpMethods.includes('totp') || totpMethods.includes('passkey')) && (
                  <button type="button" onClick={() => { setEmailMode(false); setErr('') }} className="mt-3 w-full text-center text-sm text-sky-200 font-semibold hover:text-white">
                    {totpMethods.includes('totp') ? tr('Use your authenticator app instead') : tr('Use a passkey instead')}
                  </button>
                )}
              </>
            ) : totpTempToken ? (
              <>
                <p className="text-sm text-slate-300 mb-6">
                  {backupOnly
                    ? tr('This account signs in with a passkey. Use it below, or enter one of your backup codes to finish syncing.')
                    : tr('This account uses two-factor authentication. Enter the current code from your authenticator app to finish syncing.')}
                </p>

                {/* A passkey-only account: the passkey is the way in, so it leads;
                    the backup-code box below is the fallback. */}
                {backupOnly && totpMethods.includes('passkey') && (
                  <>
                    <button type="button" onClick={onPasskey} disabled={busy} className="btn-primary w-full py-3 text-sm font-semibold inline-flex items-center justify-center gap-2">
                      <Fingerprint className="w-5 h-5" aria-hidden="true" />{' '}{busy ? tr('Verifying…') : tr('Use your passkey')}
                    </button>
                    <p className="my-5 text-center text-xs uppercase tracking-widest text-slate-400">{tr('or use a backup code')}</p>
                  </>
                )}

                <form onSubmit={onSubmitTotp} className="space-y-5">
                  <div>
                    <label className="label text-slate-300" htmlFor="totpCode">
                      {usingBackup ? tr('Backup code') : tr('6-digit code')}
                    </label>
                    <input
                      id="totpCode"
                      type="text"
                      required
                      autoFocus={!backupOnly}
                      autoComplete="one-time-code"
                      inputMode={usingBackup ? 'text' : 'numeric'}
                      maxLength={usingBackup ? 32 : 6}
                      className="input bg-slate-900/80 text-white border-white/10 text-center text-2xl tracking-widest font-mono"
                      placeholder={usingBackup ? tr('backup code') : '123456'}
                      value={totpCode}
                      onChange={(e) => setTotpCode(
                        usingBackup ? e.target.value : e.target.value.replace(/[^0-9]/g, '').slice(0, 6),
                      )}
                    />
                  </div>

                  <button type="submit" className={`${backupOnly ? 'btn-secondary' : 'btn-primary'} w-full py-3 text-sm font-semibold`} disabled={busy}>
                    {busy ? tr('Verifying…') : <>{tr('Verify and sync')}{' '}<ArrowRight className="w-4 h-4" /></>}
                  </button>
                </form>

                {err && <div className="mt-4 rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-100">{err}</div>}

                {!backupOnly && (
                  <button
                    type="button"
                    onClick={() => { setUseBackupCode((v) => !v); setTotpCode(''); setErr('') }}
                    className="mt-4 w-full text-center text-sm text-sky-200 font-semibold hover:text-white"
                  >
                    {useBackupCode ? tr('Use your authenticator app instead') : tr('Use a backup code instead')}
                  </button>
                )}
                {totpMethods.includes('email') && (
                  <button type="button" onClick={() => { setEmailMode(true); setErr('') }} className="mt-3 w-full text-center text-sm text-sky-200 font-semibold hover:text-white">
                    {tr('Email me a code instead')}
                  </button>
                )}
                {totpMethods.includes('passkey') && !backupOnly && (
                  <button
                    type="button"
                    onClick={onPasskey}
                    disabled={busy}
                    className="mt-3 w-full text-center text-sm text-sky-200 font-semibold hover:text-white"
                  >
                    {tr('Use a passkey instead')}
                  </button>
                )}
              </>
            ) : (
              <>
                <p className="text-sm text-slate-300 mb-6">
                  {isMobile
                    ? tr('Enter the 5-digit sync PIN from your laptop settings or scan the QR code.')
                    : tr('Enter the 5-digit sync PIN from your mobile device or scan the QR code.')}
                </p>

                <form onSubmit={onSubmit} className="space-y-5">
                  <div>
                    <label className="label text-slate-300" htmlFor="syncPin">{tr('5-digit sync PIN')}</label>
                    <input
                      id="syncPin"
                      type="text"
                      required
                      inputMode="numeric"
                      pattern="[0-9]{5}"
                      maxLength={5}
                      className="input bg-slate-900/80 text-white border-white/10 text-center text-2xl tracking-widest font-mono"
                      placeholder="12345"
                      value={syncPin}
                      onChange={(e) => setSyncPin(e.target.value.replace(/[^0-9]/g, '').slice(0, 5))}
                    />
                  </div>

                  <Turnstile key={captchaKey} onVerify={setCaptchaToken} action="sync-login" />

                  <div className="flex gap-2">
                    <button type="submit" className="btn-primary flex-1 py-3 text-sm font-semibold" disabled={busy || captchaMissing}>
                      {busy ? tr('Syncing…') : <>{tr('Sync account')}{' '}<ArrowRight className="w-4 h-4" /></>}
                    </button>
                    {/* Scanning signs in the moment a code is read, so it needs a token up front. */}
                    {/* A QR-code icon and a word, so it's clear what the button does
                        (the old bare corners icon didn't say "QR"). */}
                    <button
                      type="button"
                      onClick={startScanning}
                      className="btn-secondary px-4 text-sm font-semibold inline-flex items-center gap-2"
                      disabled={busy || captchaMissing}
                      title={captchaMissing ? tr('Complete the CAPTCHA first') : tr('Scan a QR code')}
                      aria-label={tr('Scan a QR code')}
                    >
                      <ScanQrCode className="w-5 h-5" aria-hidden="true" />
                      <span>{tr('Scan QR')}</span>
                    </button>
                  </div>
                </form>

                {err && <div className="mt-4 rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-100">{err}</div>}

                <div className="mt-6 text-center text-sm text-slate-400">
                  {isMobile ? tr('Open on your laptop to generate a PIN.') : tr("Don't have the mobile app?")}{' '}
                  {!isMobile && (
                    <a href="https://github.com/Hriday21223/VolunTrack" target="_blank" rel="noopener noreferrer" className="text-sky-200 font-semibold hover:text-white">
                      {tr('Get VolunTrack mobile')}
                    </a>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-center gap-4 text-sm text-slate-400">
                  <Link to="/register" className="text-sky-200 font-semibold hover:text-white">{tr('Create an account')}</Link>
                  <span className="text-slate-600">·</span>
                  <Link to="/help" className="text-sky-200 font-semibold hover:text-white">{tr('Need help?')}</Link>
                </div>
              </>
            )}
          </div>
        </Card>
      </div>

      <Toast open={toast} onClose={() => setToast(false)}>{tr('Account synced successfully!')}</Toast>
    </div>
  )
}
