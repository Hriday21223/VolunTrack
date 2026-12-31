// ClassLink roster client (#1856), behind the `roster_sync_clever_classlink`
// switch and off until CLASSLINK_CLIENT_ID / CLASSLINK_CLIENT_SECRET are set.
// A school's main account saves its ClassLink OneRoster address (and token
// address) in Students → Add; we sign in with our app's client credentials
// (OAuth 2 client_credentials, OneRoster 1.2) and read only the classes the
// adviser teaches and their students. `fetchImpl` is passed in so tests use a
// fake; nothing here talks to the database.

export class ClassLinkError extends Error {
  constructor(message, status = 400) { super(message); this.status = status }
}

export const classlinkConfigured = (env = process.env) => Boolean(env.CLASSLINK_CLIENT_ID && env.CLASSLINK_CLIENT_SECRET)

const ALLOWED_HOSTS = /(^|\.)(classlink\.com|classlink\.io|rosterserver\.com)$/i
const MAX_STUDENTS = 200

/** A ClassLink address the school typed, or throws. https only, ClassLink's own hosts (we fetch it). */
export function classlinkUrl(raw, what = 'address') {
  let u
  try { u = new URL(String(raw || '').trim()) } catch { throw new ClassLinkError(`That ClassLink ${what} isn't a web address.`) }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) throw new ClassLinkError(`Use the https ClassLink ${what}.`)
  if (!ALLOWED_HOSTS.test(u.hostname)) throw new ClassLinkError(`The ClassLink ${what} must be on classlink.com or rosterserver.com.`)
  return u.toString().replace(/\/$/, '')
}

async function getJson(fetchImpl, url, init, what) {
  const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(15_000) })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new ClassLinkError(`${what} failed (${res.status}).`, res.status === 401 || res.status === 403 ? 409 : 502)
  return body
}

async function token(conf, fetchImpl, env) {
  const auth = Buffer.from(`${env.CLASSLINK_CLIENT_ID}:${env.CLASSLINK_CLIENT_SECRET}`).toString('base64')
  const body = await getJson(fetchImpl, conf.tokenUrl, {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials' }),
  }, 'ClassLink sign-in')
  if (!body.access_token) throw new ClassLinkError('ClassLink did not give us access.', 502)
  return body.access_token
}

async function teacherId(conf, bearer, email, fetchImpl) {
  const want = String(email || '').toLowerCase().replace(/'/g, '')
  const url = `${conf.baseUrl}/users?filter=${encodeURIComponent(`email='${want}'`)}&limit=5`
  const body = await getJson(fetchImpl, url, { headers: { Authorization: `Bearer ${bearer}` } }, 'ClassLink')
  const me = (body.users || []).find((u) => String(u.email || '').toLowerCase() === want)
  return me?.sourcedId || null
}

/** The classes the adviser (matched by email) teaches: [{ id, name }]. */
export async function classlinkSections(conf, email, { fetchImpl = fetch, env = process.env } = {}) {
  const bearer = await token(conf, fetchImpl, env)
  const id = await teacherId(conf, bearer, email, fetchImpl)
  if (!id) return []
  const body = await getJson(fetchImpl, `${conf.baseUrl}/teachers/${encodeURIComponent(id)}/classes?limit=100`, { headers: { Authorization: `Bearer ${bearer}` } }, 'ClassLink')
  return (body.classes || []).filter((c) => c.status !== 'tobedeleted').map((c) => ({ id: c.sourcedId, name: [c.title, c.classCode].filter(Boolean).join(' · ') }))
}

/** One class's students, only if the adviser teaches it: [{ email, name, grade }]. */
export async function classlinkStudents(conf, email, classId, { fetchImpl = fetch, env = process.env } = {}) {
  const bearer = await token(conf, fetchImpl, env)
  const id = await teacherId(conf, bearer, email, fetchImpl)
  if (!id) throw new ClassLinkError('That class isn’t one of yours in ClassLink.', 404)
  const mine = await getJson(fetchImpl, `${conf.baseUrl}/teachers/${encodeURIComponent(id)}/classes?limit=100`, { headers: { Authorization: `Bearer ${bearer}` } }, 'ClassLink')
  if (!(mine.classes || []).some((c) => c.sourcedId === classId)) throw new ClassLinkError('That class isn’t one of yours in ClassLink.', 404)
  const body = await getJson(fetchImpl, `${conf.baseUrl}/classes/${encodeURIComponent(classId)}/students?limit=${MAX_STUDENTS}`, { headers: { Authorization: `Bearer ${bearer}` } }, 'ClassLink')
  return (body.users || [])
    .filter((u) => u.email && u.status !== 'tobedeleted')
    .map((u) => ({ email: String(u.email).toLowerCase(), name: [u.givenName, u.familyName].filter(Boolean).join(' '), grade: (u.grades || [])[0] || '' }))
    .slice(0, MAX_STUDENTS)
}
