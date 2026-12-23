import OrganizerPitch from '@/components/OrganizerPitch.jsx'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2, XCircle, ShieldCheck, AlertTriangle, FileSignature, Smartphone } from 'lucide-react'
import QRCode from 'qrcode'
import Card from '@/components/Card.jsx'
import SignaturePad from '@/components/SignaturePad.jsx'
import { getVerificationStatus } from '@/lib/supervisorNotify.js'
import { isTouchDevice } from '@/lib/platform.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

// How often the laptop checks whether the phone has signed, and when it gives
// up — a forgotten tab shouldn't poll forever.
const HANDOFF_POLL_MS = 3000
const HANDOFF_MAX_MS = 10 * 60 * 1000

// Rotating appreciation notes for the supervisor. Built as opener x closer
// combinations (10 x 10 = 100 unique notes per context) rather than 100 flat
// strings, so the pool stays reviewable while still rarely repeating.
const SUPERVISOR_THANKS_OPENERS = [
  (name) => `Thank you for taking the time to support ${name}'s volunteer work`,
  (name) => `${name} is lucky to have a supervisor who follows through on things like this`,
  (name) => `A quick thank you for verifying ${name}'s hours`,
  (name) => `Thanks for backing up ${name}'s hard work with your verification`,
  (name) => `We know your day is busy, so thank you for making time for ${name}'s verification`,
  (name) => `On behalf of ${name}, thank you for confirming this`,
  (name) => `Appreciate you taking a moment for ${name}'s hours`,
  (name) => `Thanks for standing behind ${name}'s work here`,
  (name) => `${name}'s record just got a little stronger, thanks to you`,
  (name) => `Big thanks for looking this over for ${name}`,
]
const SUPERVISOR_THANKS_CLOSERS = [
  'supervisors like you make programs like this possible.',
  "it's a small thing on your end, but it matters a lot on theirs.",
  'this kind of follow-through is what keeps student records trustworthy.',
  'volunteer work only counts for as much as someone is willing to vouch for it — and you just did.',
  "we don't take that for granted.",
  'that kind of support adds up over a school year.',
  'it genuinely helps more than a quick click might suggest.',
  'students notice when adults follow through like this.',
  "it's supervisors like you who make this program trustworthy.",
  'thanks for being part of how this works.',
]
const SUPERVISOR_STANDING_OPENERS = [
  (name) => `Thanks for taking a moment to verify ${name}'s hours`,
  (name) => `Your review helps keep ${name}'s record accurate and trusted`,
  (name) => `We know your time is limited, so thanks for spending some of it on ${name}'s work`,
  (name) => `${name} is counting on you here, and we appreciate you showing up for it`,
  (name) => `Reviewing this only takes a minute, but it matters a lot to ${name}`,
  (name) => `Thanks in advance for looking this over for ${name}`,
  (name) => `${name} listed you because they trust your word`,
  (name) => `Thanks for being the person ${name} can point to for this`,
  (name) => `A minute of your time helps ${name}'s record hold up`,
  (name) => `We appreciate supervisors like you making time for ${name}`,
]
const SUPERVISOR_STANDING_CLOSERS = [
  'it means a lot to have supervisors like you supporting student volunteers.',
  'thank you for making time for this.',
  "it's a small ask, but it counts for a lot.",
  'that trust is worth a lot to a student building a record.',
  'we appreciate it more than a quick click might suggest.',
  'thanks for helping keep this program credible.',
  'it genuinely helps.',
  'thank you for being someone students can rely on.',
  "we don't take it for granted.",
  'thanks for being part of how this works.',
]

function pickCombo(openers, closers, name) {
  const opener = openers[Math.floor(Math.random() * openers.length)](name)
  const closer = closers[Math.floor(Math.random() * closers.length)]
  return `${opener} — ${closer}`
}

export default function VerifyHours() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') || ''
  // The receipt email's link (#1780): withdraw an approval.
  const withdrawToken = searchParams.get('withdraw') || ''
  const [state, setState] = useState({ loading: true, data: null, error: '' })
  const [busy, setBusy] = useState(false)
  const [respondError, setRespondError] = useState('')
  // 'review' (approve/reject buttons) or 'signing' (approval needs a
  // signature first) — reject skips this step entirely. The phone opened
  // from the handoff QR (`sign=1`) goes straight to the pad.
  const fromHandoff = searchParams.get('sign') === '1'
  const [mode, setMode] = useState(fromHandoff ? 'signing' : 'review')
  const [signature, setSignature] = useState('')
  // Skills the supervisor saw (#1526), sent with the approval.
  const [vouched, setVouched] = useState([])
  // A note for the student (#1530), sent with the approval.
  const [note, setNote] = useState('')
  const [handoff, setHandoff] = useState(false)
  // Sign-off checks (#1780).
  const [signerName, setSignerName] = useState('')
  const [attest, setAttest] = useState(false)
  const [code, setCode] = useState('')
  const [codeSentTo, setCodeSentTo] = useState('')
  const [reason, setReason] = useState('')

  // While the QR is showing, watch for the phone's decision so this page
  // follows along instead of inviting a second, refused, submission.
  const pending = state.data?.status === 'pending'
  useEffect(() => {
    if (!handoff || !pending) return undefined
    const startedAt = Date.now()
    const id = setInterval(async () => {
      if (Date.now() - startedAt > HANDOFF_MAX_MS) {
        clearInterval(id)
        setHandoff(false)
        return
      }
      const data = await getVerificationStatus(token)
      if (data && data.status !== 'pending') setState({ loading: false, data, error: '' })
    }, HANDOFF_POLL_MS)
    return () => clearInterval(id)
  }, [handoff, pending, token])

  useEffect(() => {
    if (withdrawToken) return
    if (!token) {
      setState({ loading: false, data: null, error: 'Missing verification token.' })
      return
    }
    getVerificationStatus(token).then((data) => {
      if (!data) {
        setState({ loading: false, data: null, error: 'This verification link is invalid or has expired.' })
      } else {
        setState({ loading: false, data, error: '' })
      }
    })
  }, [token, withdrawToken])

  const sendCode = async () => {
    setBusy(true)
    setRespondError('')
    try {
      const response = await fetch(`${apiUrl}/verify-hours/${encodeURIComponent(token)}/send-code`, { method: 'POST' })
      const body = await response.json().catch(() => ({}))
      if (response.ok) setCodeSentTo(body.sentTo || 'your email')
      else setRespondError(body.error || 'We couldn’t send the code. Try again in a minute.')
    } catch {
      setRespondError('We couldn’t send the code. Try again in a minute.')
    } finally {
      setBusy(false)
    }
  }

  const respond = async (action, sig) => {
    setBusy(true)
    setRespondError('')
    try {
      const response = await fetch(`${apiUrl}/verify-hours/${encodeURIComponent(token)}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          signature: sig || null,
          ...(action === 'approve' && vouched.length ? { skills: vouched } : {}),
          ...(action === 'approve' && note.trim() ? { note: note.trim() } : {}),
          ...(action === 'approve' ? { signerName: signerName.trim(), attest, ...(code ? { code } : {}) } : {}),
          ...(action === 'reject' && reason.trim() ? { reason: reason.trim() } : {}),
        }),
      })
      const body = await response.json().catch(() => ({}))
      if (response.ok && body.status) {
        setState((s) => ({ ...s, data: { ...s.data, status: body.status, supervisorSignature: sig || s.data.supervisorSignature, endorsedSkills: action === 'approve' ? vouched : s.data.endorsedSkills, note: action === 'approve' && note.trim() ? note.trim() : s.data.note, declineReason: action === 'reject' && reason.trim() ? reason.trim() : s.data.declineReason } }))
      } else {
        setRespondError(body.error || 'Something went wrong — please try again.')
      }
    } catch {
      setRespondError('Something went wrong — please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen grid place-items-center px-4 py-8 page-shell text-earth-900 dark:text-earth-100">
      <div className="w-full max-w-md">
        <Link to="/" className="flex items-center gap-2.5 justify-center mb-6">
          <img src={`${import.meta.env.BASE_URL}logo-icon.webp`} alt="" className="w-10 h-10 object-contain" />
          <span className="font-display font-bold text-2xl">VolunTrack</span>
        </Link>

        <Card padded={false} className="p-7">
          {withdrawToken ? (
            <WithdrawCard token={withdrawToken} />
          ) : state.loading ? (
            <div className="text-center text-sm text-earth-500 dark:text-earth-400">Loading…</div>
          ) : state.error ? (
            <div className="text-center">
              <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto mb-3" />
              <p className="text-sm text-earth-500 dark:text-earth-400">{state.error}</p>
            </div>
          ) : (
            <VerifyCard
              data={state.data}
              busy={busy}
              error={respondError}
              mode={mode}
              signature={signature}
              onSign={setSignature}
              vouched={vouched}
              onVouch={setVouched}
              note={note}
              onNote={setNote}
              onStartApproval={() => setMode('signing')}
              onCancelApproval={() => { setMode('review'); setSignature(''); setHandoff(false) }}
              token={token}
              handoff={handoff}
              // Already on the device the QR handed off to — don't offer it again.
              canHandoff={!isTouchDevice && !fromHandoff}
              onHandoff={setHandoff}
              onReject={() => respond('reject', null)}
              checks={{ signerName, setSignerName, attest, setAttest, code, setCode, codeSentTo, sendCode, reason, setReason }}
              onNotMe={() => { if (window.confirm('Tell us this isn’t you? We’ll stop emailing you about these hours and ask the student to check the address.')) respond('not-me', null) }}
              onConfirmApproval={() => respond('approve', signature)}
            />
          )}
        </Card>
      </div>
    </div>
  )
}

// Supervisors arrive from an email and have nothing left to do once they've
// answered — say so, rather than leave them looking for a next step.
function CloseTabNote() {
  return <p className="text-xs text-earth-400 mt-4">You may close this tab.</p>
}

// A signature drawn with a mouse or trackpad comes out scrawled, so on a
// device without a touchscreen (isTouchDevice) we offer to hand signing off to
// a phone. The QR carries the same link the supervisor's email did — it grants
// nothing they didn't already hold — plus `sign=1` so the phone opens on the pad.
function PhoneHandoff({ token, onClose }) {
  const canvasRef = useRef(null)
  useEffect(() => {
    if (!canvasRef.current) return
    const url = `${window.location.origin}${import.meta.env.BASE_URL}verify-hours?token=${encodeURIComponent(token)}&sign=1`
    QRCode.toCanvas(canvasRef.current, url, {
      width: 200,
      margin: 2,
      color: { dark: '#111827', light: '#ffffff' },
    })
  }, [token])

  return (
    <div className="rounded-2xl border border-earth-100 dark:border-[#1f2e25] p-4 mb-4 text-center">
      <canvas ref={canvasRef} className="mx-auto rounded-lg" />
      <p className="text-sm mt-3">Scan with your phone or iPad camera and sign there with your finger.</p>
      <p className="text-xs text-earth-500 dark:text-earth-400 mt-1">This page will update automatically once you&apos;ve signed.</p>
      <button type="button" onClick={onClose} className="text-xs text-brand-600 dark:text-brand-400 mt-3 underline">
        Sign here instead
      </button>
    </div>
  )
}

function VerifyCard({ data, busy, error, mode, signature, onSign, vouched, onVouch, note, onNote, onStartApproval, onCancelApproval, onReject, onNotMe, onConfirmApproval, token, handoff, canHandoff, onHandoff, checks }) {
  const [rejecting, setRejecting] = useState(false)
  const needCode = Boolean(data.needsEmailCode)
  const canConfirm = Boolean(signature) && checks.signerName.trim().length >= 2 && checks.attest && (!needCode || checks.code.replace(/\D/g, '').length === 6)
  const thanksNote = useMemo(
    () => pickCombo(SUPERVISOR_THANKS_OPENERS, SUPERVISOR_THANKS_CLOSERS, data.studentName),
    [data.studentName],
  )
  const standingNote = useMemo(
    () => pickCombo(SUPERVISOR_STANDING_OPENERS, SUPERVISOR_STANDING_CLOSERS, data.studentName),
    [data.studentName],
  )

  if (data.status === 'approved') {
    return (
      <div className="text-center">
        <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto mb-3" />
        <h1 className="text-xl font-bold">Hours approved</h1>
        <p className="text-sm text-earth-500 dark:text-earth-400 mt-2">
          You approved {data.hours} hour(s) logged by {data.studentName} for "{data.activity}".
        </p>
        {data.supervisorSignature && (
          <img src={data.supervisorSignature} alt="Your signature" className="mx-auto mt-3 h-16 rounded-lg border border-earth-200 dark:border-[#1f2e25] bg-white" />
        )}
        {data.note && (
          <p className="text-sm mt-3 italic">&ldquo;{data.note}&rdquo;</p>
        )}
        {data.endorsedSkills?.length > 0 && (
          <p className="text-sm mt-3">
            You vouched for: <span className="font-medium">{data.endorsedSkills.join(', ')}</span>
          </p>
        )}
        <p className="text-sm text-brand-600 dark:text-brand-400 mt-4 font-medium">
          {thanksNote}
        </p>
        <CloseTabNote />
        <OrganizerPitch className="mt-6" />
      </div>
    )
  }
  // These hours were resolved before this link was used: the task organizer
  // reviewed them, or the student asked again with a newer link. Without this branch the page would fall through to the
  // review form and invite a decision that the server will refuse.
  // A waiting link stops working 60 days after the request (#1508).
  if (data.status === 'expired') {
    return (
      <div className="text-center">
        <ShieldCheck className="w-12 h-12 text-earth-400 mx-auto mb-3" />
        <h1 className="text-xl font-bold">This link has expired</h1>
        <p className="text-sm text-earth-500 dark:text-earth-400 mt-2">
          Links to confirm hours work for 60 days. This one, for the {data.hours} hour(s) {data.studentName} logged
          for &quot;{data.activity}&quot;, is too old to use.
        </p>
        <p className="text-sm text-earth-500 dark:text-earth-400 mt-3">
          If these hours still need confirming, ask {data.studentName} to send you a new link from VolunTrack.
        </p>
        <CloseTabNote />
      </div>
    )
  }
  if (data.status === 'superseded') {
    return (
      <div className="text-center">
        <ShieldCheck className="w-12 h-12 text-earth-400 mx-auto mb-3" />
        <h1 className="text-xl font-bold">Already reviewed</h1>
        <p className="text-sm text-earth-500 dark:text-earth-400 mt-2">
          This link for the {data.hours} hour(s) {data.studentName} logged for &quot;{data.activity}&quot;
          is no longer active — the organizer running this activity already reviewed them, or{' '}
          {data.studentName} sent you a newer link.
        </p>
        <p className="text-sm text-earth-500 dark:text-earth-400 mt-3">
          If you have a newer email or message from them, use the link in that one. Otherwise, no action is needed.
        </p>
        <CloseTabNote />
      </div>
    )
  }
  // The person emailed said it isn't them (#1514).
  if (data.status === 'wrong_person') {
    return (
      <div className="text-center">
        <ShieldCheck className="w-12 h-12 text-earth-400 mx-auto mb-3" />
        <h1 className="text-xl font-bold">Thanks for telling us</h1>
        <p className="text-sm text-earth-500 dark:text-earth-400 mt-2">
          We won’t email you about these hours again. We’ve asked {data.studentName} to check the email address and send it to the right person.
        </p>
        <CloseTabNote />
      </div>
    )
  }
  if (data.status === 'withdrawn') {
    return (
      <div className="text-center">
        <XCircle className="w-12 h-12 text-earth-400 mx-auto mb-3" />
        <h1 className="text-xl font-bold">Approval withdrawn</h1>
        <p className="text-sm text-earth-500 dark:text-earth-400 mt-2">
          The approval of {data.hours} hour(s) {data.studentName} logged for &quot;{data.activity}&quot; was withdrawn, so they no longer count.
        </p>
        <CloseTabNote />
      </div>
    )
  }
  if (data.status === 'rejected') {
    return (
      <div className="text-center">
        <XCircle className="w-12 h-12 text-red-500 mx-auto mb-3" />
        <h1 className="text-xl font-bold">Hours rejected</h1>
        <p className="text-sm text-earth-500 dark:text-earth-400 mt-2">
          You rejected {data.hours} hour(s) logged by {data.studentName} for "{data.activity}".
        </p>
        {data.declineReason && <p className="text-sm mt-3 italic">&ldquo;{data.declineReason}&rdquo;</p>}
        <CloseTabNote />
      </div>
    )
  }
  return (
    <div>
      <div className="flex items-center gap-3 mb-4">
        <ShieldCheck className="w-6 h-6 text-brand-500 shrink-0" />
        <div>
          <h1 className="text-xl font-bold">Review these hours</h1>
          <p className="text-sm text-earth-500 dark:text-earth-400">You were listed as the supervisor.</p>
        </div>
      </div>
      <div className="rounded-2xl border border-earth-100 dark:border-[#1f2e25] p-4 mb-5">
        <p className="text-sm">
          <span className="font-semibold">{data.studentName}</span> logged{' '}
          <span className="font-semibold">{data.hours}</span> hour(s) for "{data.activity}".
        </p>
      </div>

      {error && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 dark:text-red-300 px-3 py-2 rounded-lg mb-4">{error}</div>}

      {mode === 'signing' ? (
        <div>
          <SkillVouch data={data} value={vouched} onChange={onVouch} />
          <div className="mb-5">
            <label className="label" htmlFor="kind-note">A note for {data.studentName} (optional)</label>
            <textarea
              id="kind-note"
              className="input min-h-[4.5rem] resize-y"
              maxLength={300}
              placeholder="Thank you for showing up every week. The kids loved your reading corner."
              value={note}
              onChange={(e) => onNote(e.target.value)}
            />
            <p className="hint mt-1">The student keeps it, and may show it on their volunteer portfolio as from &ldquo;Supervisor&rdquo;, without your name.</p>
          </div>
          <label className="label flex items-center gap-1.5"><FileSignature className="w-4 h-4" /> Your signature</label>
          {handoff ? (
            <PhoneHandoff token={token} onClose={() => onHandoff(false)} />
          ) : (
            <>
              <SignaturePad value={signature} onChange={onSign} />
              {canHandoff && (
                <button type="button" onClick={() => onHandoff(true)} className="flex items-center gap-1.5 text-sm text-brand-600 dark:text-brand-400 mt-2 font-medium">
                  <Smartphone className="w-4 h-4" /> Sign on your phone or iPad instead
                </button>
              )}
            </>
          )}
          <div className="hint mb-4">Sign to confirm this work was completed as described — this is what makes the approval count.</div>
          <div className="mb-4">
            <label className="label" htmlFor="signer-name">Your full name</label>
            <input id="signer-name" className="input" autoComplete="name" maxLength={120} value={checks.signerName} onChange={(e) => checks.setSignerName(e.target.value)} placeholder="Jordan Ortiz" />
          </div>
          <label className="flex items-start gap-2 text-sm mb-4">
            <input type="checkbox" className="mt-1" checked={checks.attest} onChange={(e) => checks.setAttest(e.target.checked)} />
            <span>{data.attestText || 'I supervised this work and confirm it happened as described.'} <span className="text-earth-500 dark:text-earth-400">The student’s school can see who signed.</span></span>
          </label>
          {needCode && (
            <div className="rounded-2xl border border-earth-100 dark:border-[#1f2e25] p-4 mb-4">
              <p className="text-sm font-medium">Confirm it’s you</p>
              <p className="text-xs text-earth-500 dark:text-earth-400 mt-1">
                {data.studentName} sent you this link, so we email a code to {data.codeGoesTo || 'the supervisor’s address'} to make sure the right person signs.
              </p>
              {checks.codeSentTo ? (
                <>
                  <label className="label mt-3" htmlFor="signoff-code">Code we sent to {checks.codeSentTo}</label>
                  <input id="signoff-code" className="input font-mono tracking-widest" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={checks.code} onChange={(e) => checks.setCode(e.target.value.replace(/[^\d ]/g, ''))} placeholder="123456" />
                  <button type="button" onClick={checks.sendCode} disabled={busy} className="text-xs text-brand-600 dark:text-brand-400 mt-2 underline">Send a new code</button>
                </>
              ) : (
                <button type="button" onClick={checks.sendCode} disabled={busy} className="btn-secondary btn-sm mt-3">Email me a code</button>
              )}
            </div>
          )}
          <div className="flex gap-3">
            <button onClick={onConfirmApproval} disabled={busy || !canConfirm} className="btn-primary flex-1 justify-center">
              Confirm approval
            </button>
            <button onClick={onCancelApproval} disabled={busy} className="btn-ghost flex-1 justify-center border border-earth-200 dark:border-[#1f2e25]">
              Back
            </button>
          </div>
        </div>
      ) : rejecting ? (
        <div>
          <label className="label" htmlFor="decline-reason">Why? (optional, {data.studentName} will see it)</label>
          <textarea id="decline-reason" className="input min-h-[4rem] resize-y mb-3" maxLength={300} value={checks.reason} onChange={(e) => checks.setReason(e.target.value)} placeholder="I only saw you for 2 of these hours." />
          <div className="flex gap-3">
            <button onClick={onReject} disabled={busy} className="btn-primary flex-1 justify-center">Reject these hours</button>
            <button onClick={() => setRejecting(false)} disabled={busy} className="btn-ghost flex-1 justify-center border border-earth-200 dark:border-[#1f2e25]">Back</button>
          </div>
        </div>
      ) : (
        <div className="flex gap-3">
          <button onClick={onStartApproval} disabled={busy} className="btn-primary flex-1 justify-center">
            Approve
          </button>
          <button onClick={() => setRejecting(true)} disabled={busy} className="btn-ghost flex-1 justify-center border border-earth-200 dark:border-[#1f2e25]">
            Reject
          </button>
        </div>
      )}
      {mode !== 'signing' && !rejecting && (
        <p className="text-center mt-3">
          <button type="button" onClick={onNotMe} disabled={busy} className="text-sm text-earth-500 dark:text-earth-400 underline hover:text-earth-700 dark:hover:text-earth-200">
            This isn’t me, or I didn’t supervise this
          </button>
        </p>
      )}

      <p className="text-xs text-earth-500 dark:text-earth-400 text-center mt-4">
        {standingNote}
      </p>
    </div>
  )
}

// Skill vouching (#1526): the supervisor ticks the skills they actually saw.
// Optional. The student's own tags come first; the starter list is one tap
// away. The server accepts only these words, at most 6.
const MAX_VOUCH = 6
function SkillVouch({ data, value, onChange }) {
  const tagged = data.skills || []
  const [more, setMore] = useState(tagged.length === 0)
  const others = (data.starterSkills || []).filter((s) => !tagged.some((t) => t.toLowerCase() === s.toLowerCase()))
  const shown = more ? [...tagged, ...others] : tagged
  if (shown.length === 0 && others.length === 0) return null
  const toggle = (skill) => {
    if (value.includes(skill)) onChange(value.filter((s) => s !== skill))
    else if (value.length < MAX_VOUCH) onChange([...value, skill])
  }
  return (
    <fieldset className="mb-5">
      <legend className="label">Skills you saw (optional)</legend>
      <p className="hint -mt-1 mb-2">
        Tick the skills {data.studentName} really showed. They appear on the student&apos;s record as vouched for by you.
      </p>
      <div className="flex flex-wrap gap-2">
        {shown.map((skill) => {
          const on = value.includes(skill)
          return (
            <button
              key={skill}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(skill)}
              disabled={!on && value.length >= MAX_VOUCH}
              className={`chip px-3 py-1.5 text-sm ${on ? 'bg-brand-600 text-white dark:bg-brand-500' : 'border border-earth-200 dark:border-[#2a3d31] hover:ring-1 hover:ring-brand-400'} disabled:opacity-40`}
            >
              {on ? '✓ ' : ''}{skill}
            </button>
          )
        })}
      </div>
      {!more && others.length > 0 && (
        <button type="button" className="text-sm text-brand-600 dark:text-brand-400 mt-2 font-medium" onClick={() => setMore(true)}>
          More skills
        </button>
      )}
    </fieldset>
  )
}

// Withdraw an approval from the receipt email's link (#1780).
function WithdrawCard({ token }) {
  const [info, setInfo] = useState(null)
  const [error, setError] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  useEffect(() => {
    fetch(`${apiUrl}/verify-hours/withdraw/${encodeURIComponent(token)}`)
      .then(async (r) => { const b = await r.json().catch(() => ({})); if (r.ok) setInfo(b); else setError(b.error || 'This link isn’t valid.') })
      .catch(() => setError('Could not load this approval. Try again in a minute.'))
  }, [token])
  const withdraw = async () => {
    setBusy(true)
    setError('')
    try {
      const r = await fetch(`${apiUrl}/verify-hours/withdraw/${encodeURIComponent(token)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: reason.trim() || null }),
      })
      const b = await r.json().catch(() => ({}))
      if (r.ok) setDone(true)
      else setError(b.error || 'Could not withdraw the approval.')
    } catch {
      setError('Could not withdraw the approval.')
    } finally {
      setBusy(false)
    }
  }
  if (!info && !error) return <div className="text-center text-sm text-earth-500 dark:text-earth-400">Loading…</div>
  if (!info) {
    return (
      <div className="text-center">
        <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto mb-3" />
        <p className="text-sm text-earth-500 dark:text-earth-400">{error}</p>
      </div>
    )
  }
  if (done || info.status === 'withdrawn') {
    return (
      <div className="text-center">
        <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto mb-3" />
        <h1 className="text-xl font-bold">Approval withdrawn</h1>
        <p className="text-sm text-earth-500 dark:text-earth-400 mt-2">
          The {info.hours} hour(s) {info.studentName} logged for &quot;{info.activity}&quot; no longer count, and we’ve told {info.studentName}.
        </p>
        <CloseTabNote />
      </div>
    )
  }
  return (
    <div>
      <div className="flex items-center gap-3 mb-4">
        <ShieldCheck className="w-6 h-6 text-brand-500 shrink-0" />
        <h1 className="text-xl font-bold">Withdraw your approval?</h1>
      </div>
      <div className="rounded-2xl border border-earth-100 dark:border-[#1f2e25] p-4 mb-4 text-sm">
        <span className="font-semibold">{info.studentName}</span>: <span className="font-semibold">{info.hours}</span> hour(s) for &quot;{info.activity}&quot;
        {info.approvedAt && <span className="text-earth-500 dark:text-earth-400">, approved {new Date(info.approvedAt).toLocaleDateString()}</span>}
      </div>
      {info.canWithdraw ? (
        <>
          <p className="text-sm text-earth-500 dark:text-earth-400 mb-3">
            Use this if you didn’t sign it, or the hours weren’t right. They’ll stop counting and the student will be told.
          </p>
          <label className="label" htmlFor="withdraw-reason">Why? (optional, the student will see it)</label>
          <textarea id="withdraw-reason" className="input min-h-[4rem] resize-y mb-3" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="I didn’t sign this." />
          {error && <div role="alert" className="text-sm text-red-600 dark:text-red-300 mb-3">{error}</div>}
          <button onClick={withdraw} disabled={busy} className="btn-primary w-full justify-center">{busy ? 'Withdrawing…' : 'Withdraw my approval'}</button>
        </>
      ) : (
        <p className="text-sm text-earth-500 dark:text-earth-400">
          {info.tooLate
            ? `Approvals can be withdrawn for ${info.withdrawDays} days. To change this one, contact ${info.studentName}’s school.`
            : 'This approval can’t be withdrawn any more: the hours were already changed.'}
        </p>
      )}
    </div>
  )
}
