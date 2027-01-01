import { useState, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Mail, MessageSquare, Send, CheckCircle2, XCircle, Loader2, Instagram, Building2 } from 'lucide-react'
import Card from '@/components/Card.jsx'
import Footer from '@/components/Footer.jsx'
import PublicHeader from '@/components/PublicHeader.jsx'
import Toast from '@/components/Toast.jsx'
import Turnstile from '@/components/Turnstile.jsx'
import { turnstileEnabled } from '@/lib/turnstile.js'
import { useSeo } from '@/hooks/useSeo.js'
import { OPERATOR_NAME, OPERATOR_LOCATION } from '@/lib/business.js'
import { CONTACT_DRAFT_KEY } from '@/lib/contactDraft.js'
import { tr } from '@/lib/i18n.js'
import WhatsAppChat from '@/components/WhatsAppChat.jsx'
import BookCallCard from '@/components/BookCallCard.jsx'
import { useAuth } from '@/hooks/useAuth.jsx'

// "I am a…" (#1137). Signed in, it's filled from the account and locked.
const ROLE_OF_ACCOUNT = { student: 'student', parent: 'parent', volunteer: 'volunteer', school: 'school', school_staff: 'school', org: 'organization', admin: 'other' }

export default function Contact() {
  useSeo({
    title: 'Contact Us',
    description: 'Found a bug, have a feature request, or want to say hi? Get in touch with the VolunTrack team.',
    path: '/contact',
    image: '/og/contact.png',
  })

  useEffect(() => { window.scrollTo(0, 0) }, [])
  const { user } = useAuth()
  const accountRole = user ? ROLE_OF_ACCOUNT[user.role] || '' : ''
  // /for-schools links here with ?topic=school (#491), so an adviser lands on
  // the partnership form rather than having to find it in the list; /press
  // with ?topic=press, so a writer's message is marked as press already.
  const [params] = useSearchParams()
  const topic = params.get('topic')
  const initialSubject = topic === 'school' ? 'School or organization partnership' : topic === 'press' ? 'Press or media' : 'General question'
  const initialRole = topic === 'press' ? 'other' : ''
  // The help assistant's *Talk to a person* leaves the last question here
  // (#1122), never in the address; it's used once (cleared after the first
  // render, since React may run this initializer twice).
  const [form, setForm] = useState(() => {
    let message = ''
    try { message = sessionStorage.getItem(CONTACT_DRAFT_KEY) || '' } catch { /* private mode */ }
    return { name: '', email: '', subject: initialSubject, accountCode: '', couponCode: '', message, senderRole: initialRole }
  })
  useEffect(() => {
    try { sessionStorage.removeItem(CONTACT_DRAFT_KEY) } catch { /* private mode */ }
  }, [])
  // Signed in: fill in who they are, and their name and email if still empty.
  useEffect(() => {
    if (!user) return
    setForm((f) => ({
      ...f,
      senderRole: accountRole || f.senderRole,
      name: f.name || user.name || '',
      email: f.email || user.email || '',
    }))
  }, [user, accountRole])
  // The offer currently running, so a typed coupon can be confirmed against it.
  const [promo, setPromo] = useState(null)
  const [busy, setBusy] = useState(false)
  const [consent, setConsent] = useState(false)
  const [done, setDone] = useState(false)
  const [sendErr, setSendErr] = useState('')
  const [captchaToken, setCaptchaToken] = useState('')
  // Bumped after a successful send to remount the widget for a fresh token.
  const [captchaKey, setCaptchaKey] = useState(0)
  // Result of checking the typed customer ID against real accounts: null
  // (nothing typed, or the check couldn't run), 'checking', 'malformed',
  // 'unknown', or { name }.
  const [accountCheck, setAccountCheck] = useState(null)
  const [officeHours, setOfficeHours] = useState({
    days: 'Monday – Friday',
    hours: '9:00 AM – 5:00 PM (CT)',
    note: 'Replies may take up to 48 hours.',
  })

  useEffect(() => {
    const apiUrl = import.meta.env.VITE_API_URL || '/api'
    fetch(`${apiUrl}/settings/office-hours`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { if (data) setOfficeHours(data) })
      .catch(() => {})
  }, [])

  useEffect(() => {
    const apiUrl = import.meta.env.VITE_API_URL || '/api'
    let cancelled = false
    fetch(`${apiUrl}/settings/promo`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { if (!cancelled) setPromo(data?.offer || null) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  // The field is optional, so an empty box is fine — but a typed ID has to
  // resolve to a real account before the message can be sent.
  const accountCode = form.accountCode.trim().toUpperCase()
  useEffect(() => {
    if (!accountCode) { setAccountCheck(null); return }
    if (!/^VT-(SCH|ORG)-[A-Z2-9]{6}$/.test(accountCode)) { setAccountCheck('malformed'); return }
    setAccountCheck('checking')
    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        const apiUrl = import.meta.env.VITE_API_URL || '/api'
        const res = await fetch(`${apiUrl}/contact/verify-account/${encodeURIComponent(accountCode)}`)
        // Only a 200 can tell us the ID is unknown. Rate limiting (429) or a
        // server error means we couldn't check — never call a real customer's
        // ID fake because of that. The server re-checks on submit either way.
        if (cancelled) return
        if (res.status === 400) { setAccountCheck('malformed'); return }
        if (!res.ok) { setAccountCheck(null); return }
        const data = await res.json()
        if (!cancelled) setAccountCheck(data.valid ? { name: data.name } : 'unknown')
      } catch { if (!cancelled) setAccountCheck(null) }
    }, 400)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [accountCode])

  // Blocked only when we positively know the ID is bad. A check that couldn't
  // run leaves accountCheck null, and the server rejects a bad ID on submit.
  const accountCodeOk = accountCheck !== 'malformed' && accountCheck !== 'unknown'

  // Confirmed against the running offer purely as reassurance. A code that
  // doesn't match is never a reason to block the message — the sender may be
  // quoting an older campaign, and refusing to accept a partnership enquiry
  // over a mistyped promo code would be absurd. The admin sees what was typed.
  const couponCode = form.couponCode.trim().toUpperCase()
  const couponMatches = Boolean(couponCode && promo?.code && couponCode === promo.code)

  const onChange = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  const onSubmit = async (e) => {
    e.preventDefault()
    setSendErr('')
    setDone(false)
    if (!form.message.trim() || !form.name.trim() || !form.email.trim()) {
      return
    }
    if (!accountCodeOk) {
      setSendErr('Please fix the customer ID, or leave it blank.')
      return
    }
    if (turnstileEnabled && !captchaToken) {
      setSendErr('Please complete the CAPTCHA below.')
      return
    }
    setBusy(true)
    try {
      const apiUrl = import.meta.env.VITE_API_URL || '/api'
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          name: form.name,
          email: form.email,
          subject: form.subject,
          accountCode: form.accountCode,
          couponCode: form.couponCode,
          message: form.message,
          senderRole: form.senderRole,
          turnstileToken: captchaToken,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to send message.')
      // Bug reports and feature requests get their own thanks (wording only).
      setDone(form.subject)
      setForm({ name: user?.name || '', email: user?.email || '', subject: 'General question', accountCode: '', couponCode: '', message: '', senderRole: accountRole })
      setAccountCheck(null)
      setCaptchaToken('')
      setCaptchaKey((k) => k + 1)
    } catch (e) {
      setSendErr(e.message || 'Failed to send message. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen page-shell">
      <PublicHeader>
        <Link to="/" className="btn-ghost hidden sm:inline-flex">{tr('Home')}</Link>
        <Link to="/help" className="btn-ghost hidden sm:inline-flex">{tr('Help')}</Link>
        <Link to="/login" className="btn-ghost"><ArrowLeft className="w-4 h-4" /> {tr('Back to sign in')}</Link>
      </PublicHeader>

      <main className="max-w-4xl mx-auto px-4 md:px-8 pb-20">
        <h1 className="text-3xl md:text-4xl font-bold text-center">{tr('Contact us')}</h1>
        <p className="text-center text-earth-600 dark:text-earth-300 mt-3 max-w-xl mx-auto">
          {tr("Found a bug, have a feature request, or just want to say hi? We'd love to hear from you.")}
        </p>

        <div className="grid md:grid-cols-5 gap-6 mt-10">
          <Card className="md:col-span-3">
            <h2 className="font-display font-semibold text-lg mb-1 flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-brand-600" /> {tr('Send a message')}
            </h2>
            <p className="text-sm text-earth-500 dark:text-earth-400 mb-5">
              {tr('We typically reply within a couple of days.')}
            </p>

            <form onSubmit={onSubmit} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="label" htmlFor="contact-name">{tr('Your name')}</label>
                  <input id="contact-name" className="input" value={form.name} onChange={onChange('name')} required />
                </div>
                <div>
                  <label className="label" htmlFor="contact-email">{tr('Email')}</label>
                  <input id="contact-email" type="email" className="input" value={form.email} onChange={onChange('email')} required />
                </div>
              </div>
              <div>
                <label className="label" htmlFor="contact-sender-role">{tr('I am a…')}</label>
                <select id="contact-sender-role" className="input" value={form.senderRole} onChange={onChange('senderRole')} disabled={Boolean(accountRole)} required>
                  <option value="" disabled>{tr('Choose one')}</option>
                  <option value="student">{tr('Student')}</option>
                  <option value="parent">{tr('Parent or guardian')}</option>
                  <option value="volunteer">{tr('Volunteer Task Maker')}</option>
                  <option value="school">{tr('School or club adviser')}</option>
                  <option value="organization">{tr('Organization or district')}</option>
                  <option value="other">{tr('Visitor')}</option>
                </select>
                {accountRole && <p className="text-xs text-earth-500 mt-1">{tr('Filled in from your account.')}</p>}
              </div>
              <div>
                <label className="label" htmlFor="contact-subject">{tr('What is it about?')}</label>
                <select id="contact-subject" className="input" value={form.subject} onChange={onChange('subject')}>
                  <option value="General question">{tr('General question')}</option>
                  <option value="Bug report">{tr('Bug report')}</option>
                  <option value="Feature request">{tr('Feature request')}</option>
                  <option value="School or organization partnership">{tr('School or organization partnership')}</option>
                  <option value="Press or media">{tr('Press or media')}</option>
                </select>
              </div>
              {form.subject === 'School or organization partnership' && (
                <div>
                  <label className="label">{tr('Customer ID')} <span className="text-earth-400 font-normal">(optional)</span></label>
                  <input
                    className="input font-mono uppercase"
                    value={form.accountCode}
                    onChange={onChange('accountCode')}
                    placeholder="VT-SCH-4F2K9A"
                    aria-invalid={accountCheck === 'malformed' || accountCheck === 'unknown'}
                  />
                  {accountCheck === 'checking' && (
                    <p className="text-xs text-earth-500 mt-1 flex items-center gap-1">
                      <Loader2 className="w-3 h-3 animate-spin" /> {tr('Checking…')}
                    </p>
                  )}
                  {accountCheck === 'malformed' && (
                    <p className="text-xs text-red-600 dark:text-red-400 mt-1 flex items-center gap-1">
                      <XCircle className="w-3 h-3" /> {tr("That doesn't look like a VolunTrack account ID (e.g. VT-SCH-4F2K9A).")}
                    </p>
                  )}
                  {accountCheck === 'unknown' && (
                    <p className="text-xs text-red-600 dark:text-red-400 mt-1 flex items-center gap-1">
                      <XCircle className="w-3 h-3" /> {tr('No account has that ID. Check it against your invoice, or leave it blank.')}
                    </p>
                  )}
                  {accountCheck?.name && (
                    <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> {accountCheck.name}
                    </p>
                  )}
                  <p className="text-xs text-earth-500 mt-1">{tr('Already a VolunTrack customer? Enter the account ID from your invoice so we can pull up your account.')}</p>
                </div>
              )}
              {form.subject === 'School or organization partnership' && (
                <div>
                  <label className="label">{tr('Coupon code')} <span className="text-earth-400 font-normal">(optional)</span></label>
                  <input
                    className="input font-mono uppercase tracking-wider"
                    value={form.couponCode}
                    onChange={onChange('couponCode')}
                    placeholder={promo?.code || 'LAUNCH10'}
                  />
                  {couponMatches ? (
                    <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> {promo.headline} — {promo.percentOff}% off applies to your first invoice.
                    </p>
                  ) : (
                    <p className="text-xs text-earth-500 mt-1">
                      {promo?.code
                        ? tr('Have a coupon? Enter it here and we\'ll apply it when we set you up. {offer} is running now.', { offer: promo.headline })
                        : tr('Have a coupon from a flyer, email or event? Enter it here and we\'ll apply it when we set you up.')}
                    </p>
                  )}
                </div>
              )}
              <div>
                <label className="label">{tr('Message')}</label>
                <textarea aria-label={tr('Message')}
                  className="input min-h-[140px] resize-y" required
                  value={form.message} onChange={onChange('message')}
                  placeholder={tr('Tell us a little about what you need…')}
                />
              </div>
              {/* Consent to use these details to reply (#1641). */}
              <label className="flex items-start gap-2 text-sm cursor-pointer">
                <input type="checkbox" className="mt-0.5 w-4 h-4" checked={consent} onChange={(e) => setConsent(e.target.checked)} required />
                <span>{tr('VolunTrack may use my name, email and message to reply to me, as the')} <Link to="/privacy" className="text-brand-700 dark:text-brand-300 hover:underline">{tr('Privacy Policy')}</Link> {tr('says. We never add you to a mailing list.')}</span>
              </label>
              {sendErr && <div role="alert" className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 dark:text-red-300 px-3 py-2 rounded-lg">{sendErr}</div>}
              <Turnstile key={captchaKey} onVerify={setCaptchaToken} action="contact" />
              <button className="btn-primary" disabled={busy || !consent || !accountCodeOk || (turnstileEnabled && !captchaToken)}>
                {busy ? 'Sending…' : <>{tr('Send message')} <Send className="w-4 h-4" /></>}
              </button>
            </form>
          </Card>

          <div className="md:col-span-2 space-y-4">
            <Card>
              <h3 className="font-display font-semibold flex items-center gap-2 mb-2">
                <Mail className="w-4 h-4 text-brand-600" /> {tr('Email')}
              </h3>
               <a href="mailto:volunteertrackinfo@gmail.com" className="text-brand-700 dark:text-brand-300 hover:underline font-medium">
                volunteertrackinfo@gmail.com
              </a>
              <p className="text-sm text-earth-500 dark:text-earth-400 mt-1">{tr('For general questions and support.')}</p>
            </Card>

            <WhatsAppChat />

            <Card>
              <h3 className="font-display font-semibold flex items-center gap-2 mb-2">
                <Building2 className="w-4 h-4 text-brand-600" /> {tr('Who runs VolunTrack')}
              </h3>
              <p className="text-sm">{OPERATOR_NAME}</p>
              {OPERATOR_LOCATION && <p className="text-sm text-earth-500 dark:text-earth-400">{OPERATOR_LOCATION}</p>}
            </Card>

            {['school', 'school_staff', 'org'].includes(user?.role) && <BookCallCard />}

            <Card>
              <h3 className="font-display font-semibold flex items-center gap-2 mb-2">
                <MessageSquare className="w-4 h-4 text-brand-600" /> {tr('Office hours')}
              </h3>
              <div className="text-sm text-earth-700 dark:text-earth-200">
                {officeHours.days}<br />{officeHours.hours}
              </div>
              <p className="text-sm text-earth-500 dark:text-earth-400 mt-1">{officeHours.note}</p>
            </Card>

            <Card>
              <h3 className="font-display font-semibold mb-3">{tr('Follow along')}</h3>
              <div className="flex gap-3">
                <a className="p-2 rounded-lg bg-earth-100 hover:bg-earth-200 dark:bg-[#1b2a22] dark:hover:bg-[#243529]" href="https://www.instagram.com/volunteertrackofficial/?hl=en" target="_blank" rel="noreferrer" aria-label="Instagram"><Instagram className="w-4 h-4" /></a>
              </div>
            </Card>
          </div>
        </div>
      </main>

      <Footer />

      <Toast open={Boolean(done)} onClose={() => setDone(false)} variant="success">
        {done === 'Bug report'
          ? tr("Thanks for the report! We're on it and will fix it as soon as we can.")
          : done === 'Feature request'
            ? tr("Thanks for the idea! We'll review it and let you know.")
            : tr("Message sent! We'll be in touch.")}
      </Toast>
    </div>
  )
}
