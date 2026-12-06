import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Mail, ArrowRight, CheckCircle2, AlertTriangle, Inbox, RefreshCw, Settings } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { useAuth } from '@/hooks/useAuth.jsx'
import { sendRecoveryEmail, getRecoveryStatus, fetchDevRecoveryCode } from '@/lib/recovery.js'
import { tr } from '@/lib/i18n.js'
import ResendCodeButton from '@/components/ResendCodeButton.jsx'

export default function ForgotPassword() {
  const { requestPasswordReset } = useAuth()
  // Settings' "Forgot your current password?" link passes ?email= (#831).
  const [email, setEmail] = useState(() => { try { return String(new URLSearchParams(window.location.search).get('email') || '').slice(0, 254) } catch { return '' } })
  const [code, setCode] = useState('')
  const [delivery, setDelivery] = useState({ status: 'idle', reason: '', missingVars: [] })
  const [serverInfo, setServerInfo] = useState({ ok: false, smtpConfigured: false, missingVars: [], backendAvailable: false })
  const [retrying, setRetrying] = useState(false)
  const [sentAt, setSentAt] = useState(0)
  const [err, setErr] = useState('')

  useEffect(() => { getRecoveryStatus().then(setServerInfo) }, [])

  const attemptDelivery = async ({ email, code, type }) => {
    const status = await getRecoveryStatus()
    setServerInfo(status)
    if (!status.backendAvailable) {
      return { ok: false, reason: 'no-backend', backendAvailable: false }
    }
    const result = await sendRecoveryEmail({ email, code, type })
    if (!result.ok && result.missingVars?.length) {
      const dev = await fetchDevRecoveryCode(email)
      if (dev.ok) return { ok: true, code: dev.code, viaDev: true }
    }
    return result
  }

  const onSubmit = async (e) => {
    e.preventDefault()
    setErr('')
    setDelivery({ status: 'sending', reason: '', missingVars: [] })

    try {
      const generated = await requestPasswordReset(email)
      setCode(generated)

      const result = await attemptDelivery({ email, code: generated, type: 'password' })
      // Nothing local and nothing sent: there is no code to show, so say so
      // rather than landing on a "code ready" screen with no code on it.
      if (!generated && !result.ok) {
        setDelivery({ status: 'idle', reason: '', missingVars: [] })
        setErr(result.backendAvailable === false
          ? 'No account with that email on this device.'
          : 'We could not send the recovery email. Please try again in a few minutes.')
        return
      }
      if (result.ok && result.code) setCode(result.code)
      // The server issued its own code for this account (see
      // /api/send-reset-email). Ours is not the one that was emailed, so it
      // must not stay on screen pretending to be usable.
      else if (result.serverGenerated) setCode('')

      if (result.ok) setSentAt(Date.now())
      setDelivery(
        result.ok
          ? { status: 'sent', reason: '', missingVars: [], from: result.from || null }
          : { status: 'fallback', reason: result.reason, missingVars: result.missingVars || [] }
      )
    } catch (error) {
      setDelivery({ status: 'idle', reason: '', missingVars: [] })
      setErr(error.message)
    }
  }

  const resend = async () => {
    setRetrying(true)
    const result = await attemptDelivery({ email, code, type: 'password' })
    if (result.ok && result.code) setCode(result.code)
    else if (result.serverGenerated) setCode('')
    if (result.ok) setSentAt(Date.now())
    setDelivery(
      result.ok
        ? { status: 'sent', reason: '', missingVars: [] }
        : { status: 'fallback', reason: result.reason, missingVars: result.missingVars || serverInfo.missingVars || [] }
    )
    setRetrying(false)
  }

  const delivered = delivery.status === 'sent' || delivery.status === 'fallback'

  return (
    <div className="min-h-screen grid place-items-center px-4 page-shell">
      <div className="w-full max-w-md">
        <Link to="/" className="flex items-center gap-2.5 justify-center mb-6 animate-fade-in-up">
          <img src={`${import.meta.env.BASE_URL}logo-icon.webp`} alt="" className="w-10 h-10 object-contain" />
          <span className="font-display font-bold text-2xl">VolunTrack</span>
        </Link>

        <Card padded={false} className="p-7 animate-scale-in">
          {code && !delivered && (
            <div className="mb-6 rounded-2xl border border-brand-500/20 bg-brand-500/10 p-3 text-sm text-brand-900 dark:text-brand-100">
              {tr('Password recovery code:')}{' '}<span className="font-semibold">{code}</span>
            </div>
          )}

          {delivered ? (
            <div className="animate-fade-in-up">
              <div className="w-12 h-12 rounded-full bg-brand-100 dark:bg-brand-900/30 grid place-items-center text-brand-700 mx-auto animate-bounce-in">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h1 className="text-2xl font-bold mt-3 text-center animate-fade-in-up" style={{ animationDelay: '100ms' }}>{tr('Password recovery code ready')}</h1>

              {delivery.status === 'sent' ? (
                <div className="mt-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-800 dark:text-emerald-200 flex items-start gap-2 animate-fade-in-up" style={{ animationDelay: '200ms' }}>
                  <Inbox className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>
                    {tr('A password recovery code has been emailed to')}{' '}<span className="font-semibold">{email}</span>{tr('. It expires in 15 minutes.')}
                    {delivery.from && <>{' '}{tr('Look for an email from')}{' '}<span className="font-semibold">VolunTrack</span> ({delivery.from}).</>}{' '}
                    {tr("Don't see it? Check the Spam folder and Promotions/Updates tab.")}
                  </span>
                </div>
              ) : null}
              {delivery.status === 'sent' ? (
                <div className="mt-3">
                  <ResendCodeButton sentAt={sentAt} onClick={resend} busy={retrying} hint={false} />
                </div>
              ) : (
                <div className="space-y-3 mt-4 animate-fade-in-up" style={{ animationDelay: '200ms' }}>
                  <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                      <div className="flex-1">
                        {delivery.reason === 'no-backend' ? (
                          <div>
                            {tr('This deployment is a static site, so there’s no email server reachable from here. The password recovery code is shown below — only you can see this screen.')}
                          </div>
                        ) : (
                          <div>
                            {tr('Email delivery is not available right now')}{delivery.reason && delivery.reason !== 'no-backend' ? ` (${delivery.reason})` : ''}{tr('. Use the code below to continue.')}
                          </div>
                        )}
                        {delivery.missingVars?.length > 0 && (
                          <div className="mt-1 text-xs">
                            {tr('Add')}{' '}<code className="font-mono">{delivery.missingVars.join(', ')}</code>{' '}{tr('to your')}{' '}<code className="font-mono">{tr('.env')}</code>{' '}{tr('and restart the backend to enable real email.')}
                          </div>
                        )}
                        {delivery.reason !== 'no-backend' && (
                          <button
                            type="button"
                            onClick={resend}
                            disabled={retrying}
                            className="mt-2 inline-flex items-center gap-1 text-xs font-semibold underline underline-offset-2 disabled:opacity-50"
                          >
                            <RefreshCw className={`w-3 h-3 ${retrying ? 'animate-spin' : ''}`} /> {retrying ? tr('Retrying…') : tr('Try again')}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="rounded-2xl border border-brand-500/20 bg-brand-500/10 p-3 text-sm text-brand-900 dark:text-brand-100">
                    {tr('Password recovery code:')}{' '}<span className="font-semibold">{code}</span>
                  </div>
                </div>
              )}

              <Link to="/reset-password" state={{ email }} className="btn-primary mt-6 inline-flex w-full justify-center animate-fade-in-up" style={{ animationDelay: '300ms' }}>
                {tr('Continue to reset')}{' '}<ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          ) : (
            <div className="animate-fade-in-up">
              <h1 className="text-2xl font-bold mb-1">{tr('Forgot password?')}</h1>
              <p className="text-sm text-earth-500 dark:text-earth-400 mb-6">
                {tr('Enter the email on your account and we’ll email a password recovery code.')}
              </p>
              <form onSubmit={onSubmit} className="space-y-4">
                <div className="animate-fade-in-up" style={{ animationDelay: '100ms' }}>
                  <label className="label">Email</label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-earth-400" />
                    <input
                      type="email"
                      required
                      className="input pl-9"
                      placeholder={tr('you@school.edu')}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                </div>

                {serverInfo.ok && !serverInfo.smtpConfigured && (
                  <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200 animate-fade-in-up" style={{ animationDelay: '200ms' }}>
                    <div className="flex items-start gap-2">
                      <Settings className="w-4 h-4 mt-0.5 shrink-0" />
                      <div>
                        {tr('SMTP isn’t configured. Add')}{' '}
                        {serverInfo.missingVars.length ? (
                          <code className="font-mono">{serverInfo.missingVars.join(', ')}</code>
                        ) : (
                          tr('your email credentials')
                        )}{' '}
                        {tr('to')}{' '}<code className="font-mono">{tr('.env')}</code>{' '}{tr('and restart')}{' '}<code className="font-mono">{tr('npm run backend')}</code>.
                      </div>
                    </div>
                  </div>
                )}

                {err && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 dark:text-red-300 px-3 py-2 rounded-lg animate-shake">{err}</div>}

                <button className="btn-primary w-full animate-fade-in-up" style={{ animationDelay: '300ms' }} type="submit" disabled={delivery.status === 'sending'}>
                  {delivery.status === 'sending' ? tr('Sending email… code below') : tr('Email me a password recovery code')}
                </button>
              </form>
              <div className="text-center text-sm text-earth-500 dark:text-earth-400 mt-6 animate-fade-in-up" style={{ animationDelay: '400ms' }}>
                {tr('Remembered it?')}{' '}
                <Link to="/login" className="text-brand-700 dark:text-brand-300 font-medium hover:underline">{tr('Back to sign in')}</Link>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
