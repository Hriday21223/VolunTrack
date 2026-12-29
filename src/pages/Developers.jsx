import { useState } from 'react'
import { Link } from 'react-router-dom'
import { KeyRound, Webhook, ShieldCheck, Gauge, FileJson, ListChecks, Play } from 'lucide-react'
import Footer from '@/components/Footer.jsx'
import PublicHeader from '@/components/PublicHeader.jsx'
import { useSeo } from '@/hooks/useSeo.js'

// /developers (#622, part 4): the public API and webhooks, for the people who
// connect a school's or district's systems. Prerendered and in the sitemap.
// English only, like /for-schools; the code samples are the same in any language.

// The website's own address: /api/v1 is passed on to the backend by a Vercel
// rewrite, so the backend's address is never shown (#1378).
const API = (import.meta.env.VITE_SITE_URL || 'https://volunteer-track-two.vercel.app').replace(/\/$/, '')

const ENDPOINTS = [
  ['GET', '/v1/me', '—', 'The key, its permissions and who it belongs to.'],
  ['GET', '/v1/schools', '—', 'The schools the key covers (school and organization keys).'],
  ['GET', '/v1/students', 'students:read', 'Students: id, name, email, grade, student ID, school, joined, updatedAt. updatedSince. Paged.'],
  ['GET', '/v1/students/:id', 'students:read', 'One student.'],
  ['GET', '/v1/hours', 'hours:read', 'Hours, newest first. from, to, status (unconfirmed, approved, rejected), studentId, createdSince, updatedSince. Paged.'],
  ['GET', '/v1/removed', 'hours:read or students:read', 'What to delete on your side since a time (since, required): deleted entries, and students who left, moved or were deleted. type=hours|student. Kept 90 days. Paged.'],
  ['GET', '/v1/students/:id/hours', 'hours:read', "One student's hours."],
  ['POST', '/v1/hours/:id/approve', 'hours:write', 'Approve an entry that is still waiting. Optional note. 409 already_decided if it was approved or sent back already.'],
  ['POST', '/v1/hours/:id/reject', 'hours:write', 'Send an entry back to the student. note (why) is required; the student is told and can fix it.'],
  ['POST', '/v1/hours', 'hours:write', 'Add hours for one of your students, approved: studentId, date, hours, activity, and optional category, place, notes. 409 duplicate (with existingId) for the same student, date and activity.'],
  ['GET', '/v1/progress', 'progress:read', 'Per student: hours, requirement target, hours remaining, met, award level.'],
  ['GET', '/v1/progress/summary', 'progress:read', 'Counts: students, with a requirement, met, behind.'],
  ['GET', '/v1/reports/hours', 'reports:read', 'Approved hours and entries per student by student id, as CSV-like rows (columns, rows, totals). Optional from, to and schoolId.'],
  ['GET', '/v1/reports/impact', 'reports:read', 'Impact report numbers for period=year|all, or from and to. Organizations also get per-school totals.'],
  ['GET', '/v1/events', 'events:read', "An organizer's events with sign-up counts. Paged."],
  ['GET', '/v1/events/:id/signups', 'events:read', 'Sign-ups, volunteers as first name and last initial. 409 event_closed once the event is signed off or 30 days old.'],
  ['GET', '/v1/events/:id/attendance', 'events:read', 'Approved volunteers and whether they came. 409 event_closed once the event is signed off or 30 days old.'],
]

const EVENTS = [
  ['hours.created', 'Hours logged by a student, or added by an adviser or organizer.'],
  ['hours.approved', 'Hours confirmed by a supervisor, organizer or the school.'],
  ['hours.rejected', 'Hours rejected or sent back.'],
  ['hours.updated', 'A student edited an entry (date, activity, hours, place…). If the edit undid an approval, status is unconfirmed again.'],
  ['hours.deleted', 'A student deleted an entry. The body is the entry as it was.'],
  ['student.joined', 'A student joined the school.'],
  ['student.left', 'A student left or moved to another school.'],
  ['requirement.met', "A student reached the school's hour requirement (once)."],
  ['award.reached', 'A student reached a new award level: award.level, award.previous, award.hours. Checked once a day.'],
  ['student.behind_pace', 'A student fell behind the pace needed to finish the requirement by its deadline (a straight line from August 1, give or take 5%): pace.hours, expected, target, remaining, deadline, daysLeft. Once each time they fall behind; checked once a day.'],
  ['deadline.approaching', 'The requirement is due in about 30, 14 or 3 days and the student is still short (the same moments the student is reminded): deadline.date, daysLeft, hours, target, remaining.'],
  ['event.signup', "Someone signed up for an organizer's event."],
  ['event.attendance', 'A volunteer was marked present or absent, or checked in or out.'],
]

const CURL = `curl ${API}/api/v1/hours?from=2026-08-01&status=approved \\
  -H "Authorization: Bearer vt_live_…"`

const WRITE = `curl -X POST ${API}/api/v1/hours/log_123/reject \\
  -H "Authorization: Bearer vt_live_…" -H "Content-Type: application/json" \\
  -d '{"note": "Please add who supervised you."}'`

const SYNC = `// Every 15 minutes: only what changed since last time.
const since = await db.get('voluntrack_synced_at') // from the last run
const changed = await getAll(\`/api/v1/hours?updatedSince=\${since}\`)   // add or update by id
const removed = await getAll(\`/api/v1/removed?since=\${since}\`)        // delete by type + id
await db.set('voluntrack_synced_at', changed.syncedAt)`

const PAGING = `let cursor = null
do {
  const url = new URL('${API}/api/v1/students')
  url.searchParams.set('limit', '500')
  if (cursor) url.searchParams.set('cursor', cursor)
  const res = await fetch(url, { headers: { Authorization: \`Bearer \${process.env.VOLUNTRACK_KEY}\` } })
  const { data, nextCursor } = await res.json()
  // …save data…
  cursor = nextCursor
} while (cursor)`

const VERIFY_NODE = `import crypto from 'node:crypto'

// rawBody: the request body exactly as received (a string or Buffer).
export function verifyVolunTrack(rawBody, header, secret) {
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=')))
  const t = Number(parts.t)
  if (!t || Math.abs(Date.now() / 1000 - t) > 300) return false // older than 5 minutes
  const expected = crypto.createHmac('sha256', secret).update(\`\${t}.\${rawBody}\`).digest('hex')
  const a = Buffer.from(expected), b = Buffer.from(parts.v1 || '')
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}`

const VERIFY_PY = `import hashlib, hmac, time

def verify_voluntrack(raw_body: bytes, header: str, secret: str) -> bool:
    parts = dict(p.split("=", 1) for p in header.split(","))
    t = int(parts.get("t", "0"))
    if abs(time.time() - t) > 300:
        return False
    expected = hmac.new(secret.encode(), f"{t}.".encode() + raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, parts.get("v1", ""))`

const SHEETS = `function importApprovedHours() {
  const key = PropertiesService.getScriptProperties().getProperty('VOLUNTRACK_KEY')
  const res = UrlFetchApp.fetch('${API}/api/v1/hours?status=approved&limit=500', {
    headers: { Authorization: 'Bearer ' + key },
  })
  const rows = JSON.parse(res.getContentText()).data
    .map((h) => [h.date, h.studentId, h.activity, h.hours, h.place])
  const sheet = SpreadsheetApp.getActiveSheet()
  sheet.clear().appendRow(['Date', 'Student', 'Activity', 'Hours', 'Place'])
  if (rows.length) sheet.getRange(2, 1, rows.length, 5).setValues(rows)
}`

// Try it (#1380): calls the sandbox, which needs no key and answers with the
// same sample data a vt_test_ key gets. A real key never goes into this page.
const TRY = {
  school: ['/me', '/schools', '/students', '/students/usr_sample_1', '/hours?status=approved', '/hours?updatedSince=2026-10-01T00:00:00Z', '/students/usr_sample_2/hours', '/progress', '/progress/summary', '/reports/impact?period=year', '/reports/hours'],
  organization: ['/me', '/schools', '/students', '/hours', '/progress/summary', '/reports/impact?period=year'],
  organizer: ['/me', '/events', '/events/pt_sample_1/signups', '/events/pt_sample_1/attendance'],
}
const OWNER_NAMES = { school: 'School key', organization: 'Organization key', organizer: 'Event organizer key' }

function TryIt() {
  const [as, setAs] = useState('school')
  const [path, setPath] = useState(TRY.school[0])
  const [out, setOut] = useState(null)
  const [busy, setBusy] = useState(false)
  const pick = (who) => { setAs(who); setPath(TRY[who][0]); setOut(null) }
  const send = async () => {
    setBusy(true)
    const join = path.includes('?') ? '&' : '?'
    try {
      const res = await fetch(`/api/v1/sandbox${path}${join}as=${as}`, { headers: { Accept: 'application/json' } })
      const text = await res.text()
      let body = text
      try { body = JSON.stringify(JSON.parse(text), null, 2) } catch { /* not JSON */ }
      setOut({ status: res.status, body })
    } catch {
      setOut({ status: 0, body: 'Could not reach the sandbox. Check your connection and try again.' })
    } finally { setBusy(false) }
  }
  return (
    <div className="rounded-2xl border border-earth-200 dark:border-white/10 p-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs font-medium">Kind of key
          <select className="input mt-1 block" value={as} onChange={(e) => pick(e.target.value)}>
            {Object.keys(TRY).map((k) => <option key={k} value={k}>{OWNER_NAMES[k]}</option>)}
          </select>
        </label>
        <label className="text-xs font-medium flex-1 min-w-[14rem]">Endpoint
          <select className="input mt-1 block w-full font-mono" value={path} onChange={(e) => { setPath(e.target.value); setOut(null) }}>
            {TRY[as].map((p) => <option key={p} value={p}>GET /v1{p}</option>)}
          </select>
        </label>
        <button type="button" className="btn-primary btn-sm" onClick={send} disabled={busy}><Play className="w-4 h-4" aria-hidden="true" /> {busy ? 'Sending…' : 'Send'}</button>
      </div>
      <p className="mt-2 text-xs text-earth-500 dark:text-earth-400 font-mono break-all">GET {API}/api/v1/sandbox{path}{path.includes('?') ? '&' : '?'}as={as}</p>
      {out && (
        <div className="mt-3" aria-live="polite">
          <p className="text-xs font-medium">Status {out.status || 'error'}</p>
          <pre tabIndex={0} className="mt-1 max-h-96 overflow-auto rounded-xl bg-slate-950 p-4 text-xs leading-relaxed text-slate-100"><code>{out.body}</code></pre>
        </div>
      )}
    </div>
  )
}

function Code({ children }) {
  return <pre tabIndex={0} className="mt-2 overflow-x-auto focus-visible:ring-2 focus-visible:ring-brand-500 rounded-xl bg-slate-950 p-4 text-xs leading-relaxed text-slate-100"><code>{children}</code></pre>
}

function Section({ icon: Icon, title, children, id }) {
  return (
    <section id={id} className="mt-10 scroll-mt-24">
      <h2 className="font-display text-xl font-semibold flex items-center gap-2"><Icon className="w-5 h-5 text-brand-700 dark:text-brand-300" aria-hidden="true" /> {title}</h2>
      <div className="mt-3 space-y-3 text-sm text-earth-600 dark:text-earth-300 leading-relaxed">{children}</div>
    </section>
  )
}

export default function Developers() {
  useSeo({
    title: 'VolunTrack API and webhooks for schools and districts',
    description: 'Connect VolunTrack to your student information system, spreadsheets or dashboards: API keys for students, hours, progress and impact reports, approving and adding hours, and signed webhooks.',
    path: '/developers',
  })
  return (
    <div className="min-h-screen bg-white text-earth-900 dark:bg-[#0b1410] dark:text-earth-100">
      <PublicHeader />
      <main className="mx-auto max-w-4xl px-4 py-12">
        <p className="text-sm font-medium text-brand-700 dark:text-brand-300">For developers</p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold mt-1">The VolunTrack API</h1>
        <p className="mt-4 text-earth-600 dark:text-earth-300 max-w-2xl">
          Schools, districts and event organizers can connect VolunTrack to the systems they already use: a student information system,
          a spreadsheet, a dashboard or a tool like Zapier. Read students, hours and progress, approve or add hours if you allow it, and get webhooks the moment something happens.
        </p>
        <nav className="mt-6 flex flex-wrap gap-2 text-sm">
          {[['#keys', 'API keys'], ['#try', 'Try it'], ['#endpoints', 'Endpoints'], ['#paging', 'Paging and limits'], ['#webhooks', 'Webhooks'], ['#privacy', 'Privacy'], ['#examples', 'Examples']].map(([h, t]) => (
            <a key={h} href={h} className="chip hover:ring-1 hover:ring-brand-400">{t}</a>
          ))}
        </nav>

        <Section id="keys" icon={KeyRound} title="API keys">
          <p>A school&apos;s main admin, an organization, or a Volunteer Task Maker makes keys in VolunTrack under <strong>Settings → API keys</strong>. Name the key, tick what it may read, and copy it: it is shown once. Revoke it there at any time; it stops working at once.</p>
          <p>Send the key on every request as <code>Authorization: Bearer vt_live_…</code>. A <strong>test key</strong> (<code>vt_test_…</code>) answers every endpoint with sample data, so you can build before touching real students.</p>
          <p>Permissions: <code>students:read</code>, <code>hours:read</code>, <code>progress:read</code>, <code>reports:read</code>, <code>hours:write</code> (schools and organizations) and <code>events:read</code> (organizers). Only a key with <code>hours:write</code> can change anything: it approves or sends back hours still waiting, and adds approved hours. An organization&apos;s key covers all its schools; add <code>?schoolId=</code> to look at one.</p>
          <Code>{CURL}</Code>
          <p>Changes send JSON. Each key may make 120 changes every 15 minutes; they stop while the school&apos;s account isn&apos;t active or a payment is pending at the bank (403 <code>view_only</code>).</p>
          <Code>{WRITE}</Code>
        </Section>

        <Section id="try" icon={Play} title="Try it">
          <p>Send a request right here, with no key. The <strong>sandbox</strong> answers every read endpoint with the same sample students, hours and events a test key gets, so you can see the shape of each answer before you write any code. Nothing real is ever shown.</p>
          <TryIt />
          <p>From your own code, the sandbox is <code>{API}/api/v1/sandbox/…</code> with <code>?as=school</code>, <code>organization</code> or <code>organizer</code>, GET only, 120 requests every 15 minutes per address. For anything more, make a test key.</p>
        </Section>

        <Section id="endpoints" icon={ListChecks} title="Endpoints">
          <p>Base address: <code>{API}/api/v1</code>. The full description is at <a className="text-brand-700 dark:text-brand-300 underline" href={`${API}/api/v1/openapi.json`}>/api/v1/openapi.json</a> (OpenAPI 3.1), which Postman and code generators can import.</p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead><tr className="border-b border-earth-200 dark:border-white/10"><th className="py-2 pr-3">Endpoint</th><th className="py-2 pr-3">Permission</th><th className="py-2">What it returns</th></tr></thead>
              <tbody>
                {ENDPOINTS.map(([m, p, s, d]) => (
                  <tr key={`${m} ${p}`} className="border-b border-earth-100 dark:border-white/5 align-top">
                    <td className="py-2 pr-3 font-mono whitespace-nowrap">{m} {p}</td>
                    <td className="py-2 pr-3 font-mono whitespace-nowrap">{s}</td>
                    <td className="py-2">{d}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>Errors look like <code>{'{ "error": { "code": "missing_scope", "message": "…" } }'}</code> with a matching status: 401 for a missing, invalid or revoked key, 402 when a school&apos;s account isn&apos;t active, 403 for a missing permission, 404, 429 and 500. Dates are <code>YYYY-MM-DD</code>; times are ISO 8601 in UTC.</p>
        </Section>

        <Section id="paging" icon={Gauge} title="Paging and limits">
          <p>Lists return <code>{'{ data, nextCursor }'}</code>. Pass <code>cursor=nextCursor</code> to get the next page, until it is <code>null</code>. <code>limit</code> is 100 by default and at most 500.</p>
          <p><strong>Only what changed.</strong> Pull everything once. After that, send <code>updatedSince</code> to <code>/v1/students</code> and <code>/v1/hours</code> to get only records that were added or changed (a new status, hours, name, school…), and ask <code>/v1/removed?since=</code> what to delete: entries that were deleted, and students who left your school, moved or were deleted, with their entries. Each of these answers carries <code>syncedAt</code>: save it and send it next time. It is a minute in the past, so you may see a record twice; update by <code>id</code>. Removals are kept 90 days; if your last pull is older, pull everything again.</p>
          <p>Each key may make 600 requests every 15 minutes. The <code>RateLimit</code> headers say how many are left; a 429 means wait and try again.</p>
          <Code>{PAGING}</Code>
          <Code>{SYNC}</Code>
        </Section>

        <Section id="webhooks" icon={Webhook} title="Webhooks">
          <p>Add your https address in <strong>Settings → Webhooks</strong> and pick the events you want. VolunTrack sends a <code>POST</code> with a JSON body <code>{'{ id, type, createdAt, data }'}</code> as soon as it happens. Answer with any 2xx within 10 seconds. A failed delivery is tried again after 1 minute, 10 minutes, 1 hour, 6 hours and 24 hours; an address failing for 3 days is turned off and you get an email. The settings page lists every attempt, can resend one, and can send a test event.</p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <tbody>{EVENTS.map(([e, d]) => <tr key={e} className="border-b border-earth-100 dark:border-white/5"><td className="py-2 pr-3 font-mono">{e}</td><td className="py-2">{d}</td></tr>)}</tbody>
            </table>
          </div>
          <p><strong>Check every delivery.</strong> The <code>VolunTrack-Signature</code> header is <code>t=&lt;unix seconds&gt;,v1=&lt;signature&gt;</code>, where the signature is an HMAC-SHA256 of <code>t.body</code> with the signing secret you copied when you added the address. Compare it in constant time and reject anything older than 5 minutes. <code>VolunTrack-Delivery</code> is the same on a retry, so you can ignore repeats.</p>
          <Code>{VERIFY_NODE}</Code>
          <Code>{VERIFY_PY}</Code>
        </Section>

        <Section id="privacy" icon={ShieldCheck} title="Privacy">
          <p>Most VolunTrack students are minors, so the API shares less than the dashboard:</p>
          <ul className="list-disc pl-5 space-y-1">
            <li>Each key reaches only its own school, organization or events. Keys only read unless you tick <code>hours:write</code>, and even then they can only approve, send back or add hours.</li>
            <li>A student&apos;s reflections, skills, notes, proof files and signatures never leave through the API or webhooks.</li>
            <li>Students under 13 still waiting for a parent&apos;s approval are never included.</li>
            <li>Event volunteers appear as first name and last initial.</li>
            <li>Every read of students&apos; records, and every change to hours, is in the school&apos;s audit trail, against the person who made the key. The student is told when hours are approved or sent back, as when the school does it.</li>
          </ul>
          <p>The school decides where it sends its students&apos; data. See the <Link to="/privacy" className="text-brand-700 dark:text-brand-300 underline">privacy policy</Link>.</p>
        </Section>

        <Section id="examples" icon={FileJson} title="Example: approved hours into Google Sheets">
          <p>In a Google Sheet, open Extensions → Apps Script, paste this, save your key as a script property named <code>VOLUNTRACK_KEY</code>, and run it (or put it on a daily trigger).</p>
          <Code>{SHEETS}</Code>
          <p>Questions, or need a permission that isn&apos;t here yet? <Link to="/contact" className="text-brand-700 dark:text-brand-300 underline">Get in touch</Link>.</p>
        </Section>
      </main>
      <Footer />
    </div>
  )
}
