// OneRoster CSV roster sync (#1856). A school's main account uploads the
// OneRoster 1.1 / 1.2 files its student information system exports (a zip,
// or users.csv with optional enrollments / classes / orgs / roles csv). This
// module is pure apart from unzipping (tests/rosterSync.test.js): it reads the
// files, keeps only students, and plans what a sync would do. The route
// (server/routes/rosterSync.js) reads accounts and sends the invites through
// inviteStudentsToSchool(), so nobody is linked without accepting.
//
// Matching: a OneRoster sourcedId seen in an earlier sync (roster_source_links)
// wins, then emailKey() (Gmail dots, +tags), the rule every "is this email
// taken?" check uses. Students who were in an earlier sync and are missing
// now are listed as leaving; they are never removed unless the adviser ticks
// them, and even then only unlinked from the school (hours stay theirs).
import { unzipSync } from 'fflate'
import { emailKey } from './requirements.js'
import { namesDiffer } from './rosterCheck.js'

export const ONEROSTER_MAX_STUDENTS = 3000
export const ONEROSTER_MAX_BYTES = 20 * 1024 * 1024 // unzipped, all files together
export const ONEROSTER_FILES = ['users', 'enrollments', 'classes', 'orgs', 'roles']
const LIST_MAX = 500 // rows per list sent back for the preview

export class OneRosterError extends Error {}

/** RFC 4180 CSV → array of objects keyed by lower-cased header. Handles a BOM, quotes and CRLF. */
export function parseCsv(text) {
  const s = String(text || '').replace(/^\uFEFF/, '')
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i]
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') { field += '"'; i += 1 } else quoted = false
      } else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i += 1
      row.push(field); field = ''
      if (row.some((v) => v !== '')) rows.push(row)
      row = []
    } else field += c
  }
  row.push(field)
  if (row.some((v) => v !== '')) rows.push(row)
  if (rows.length === 0) return []
  const header = rows[0].map((h) => h.trim().toLowerCase())
  return rows.slice(1).map((r) => {
    const o = {}
    header.forEach((h, i) => { if (h) o[h] = (r[i] ?? '').trim() })
    return o
  })
}

/** Which OneRoster file a name is ('dir/Users.csv' → 'users'), or null. */
export function oneRosterFileKind(name) {
  const base = String(name || '').split(/[\\/]/).pop().toLowerCase()
  const m = base.match(/^([a-z]+)\.csv$/)
  return m && ONEROSTER_FILES.includes(m[1]) ? m[1] : null
}

/**
 * The CSV texts from an upload: { zip: base64 } and/or { files: { 'users.csv': text, … } }.
 * Returns { users, enrollments?, classes?, orgs?, roles? }. Throws OneRosterError.
 */
export function readOneRosterUpload({ zip, files } = {}) {
  const out = {}
  let total = 0
  const add = (name, text) => {
    const kind = oneRosterFileKind(name)
    if (!kind || typeof text !== 'string') return
    total += text.length
    if (total > ONEROSTER_MAX_BYTES) throw new OneRosterError('Those files are too big.')
    out[kind] = text
  }
  if (typeof zip === 'string' && zip) {
    let bytes
    try { bytes = Buffer.from(zip, 'base64') } catch { throw new OneRosterError('That zip file could not be read.') }
    let entries
    try {
      let declared = 0
      entries = unzipSync(new Uint8Array(bytes), {
        // Only the five OneRoster files, and refuse a zip that would unpack huge.
        filter: (f) => {
          if (!oneRosterFileKind(f.name)) return false
          declared += f.originalSize
          if (declared > ONEROSTER_MAX_BYTES) throw new OneRosterError('Those files are too big.')
          return true
        },
      })
    } catch (error) {
      if (error instanceof OneRosterError) throw error
      throw new OneRosterError('That zip file could not be read.')
    }
    for (const [name, data] of Object.entries(entries)) add(name, Buffer.from(data).toString('utf8'))
  }
  if (files && typeof files === 'object' && !Array.isArray(files)) {
    for (const [name, text] of Object.entries(files)) add(name, text)
  }
  if (!out.users) throw new OneRosterError('Add users.csv from your OneRoster export (or the whole zip).')
  return out
}

const isActive = (r) => String(r.status || 'active').toLowerCase() !== 'tobedeleted' && String(r.enableduser || 'true').toLowerCase() !== 'false'
const split = (v) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean)

/**
 * Students from the CSV texts. A student is role 'student' in users.csv (1.1),
 * or in roles.csv (1.2), or in an enrollment. `orgId` keeps only one school of
 * a district file. Returns { students, orgs, skipped, version }.
 */
export function parseOneRoster(texts, { orgId = null } = {}) {
  const users = parseCsv(texts.users)
  if (users.length && !('sourcedid' in users[0])) throw new OneRosterError('users.csv has no sourcedId column. Is it a OneRoster file?')
  const enrollments = texts.enrollments ? parseCsv(texts.enrollments) : []
  const classes = texts.classes ? parseCsv(texts.classes) : []
  const orgsCsv = texts.orgs ? parseCsv(texts.orgs) : []
  const roles = texts.roles ? parseCsv(texts.roles) : []
  const hasRoleColumn = users.length > 0 && 'role' in users[0]
  const version = hasRoleColumn ? '1.1' : '1.2'

  const studentIds = new Set()
  const orgsOf = new Map()
  const addOrg = (id, org) => { if (!org) return; if (!orgsOf.has(id)) orgsOf.set(id, new Set()); orgsOf.get(id).add(org) }
  for (const r of roles) {
    if (!isActive(r) || String(r.role).toLowerCase() !== 'student') continue
    studentIds.add(r.usersourcedid)
    addOrg(r.usersourcedid, r.orgsourcedid)
  }
  const classTitle = new Map(classes.filter(isActive).map((c) => [c.sourcedid, c.title || c.sourcedid]))
  const classesOf = new Map()
  for (const e of enrollments) {
    if (!isActive(e) || String(e.role).toLowerCase() !== 'student') continue
    studentIds.add(e.usersourcedid)
    addOrg(e.usersourcedid, e.schoolsourcedid)
    const title = classTitle.get(e.classsourcedid)
    if (title) {
      if (!classesOf.has(e.usersourcedid)) classesOf.set(e.usersourcedid, [])
      classesOf.get(e.usersourcedid).push(title)
    }
  }
  if (!hasRoleColumn && roles.length === 0 && enrollments.length === 0) {
    throw new OneRosterError('This users.csv has no role column. Add roles.csv or enrollments.csv so we can tell who is a student.')
  }

  const skipped = { notStudent: 0, inactive: 0, noEmail: 0, otherSchool: 0, overLimit: 0 }
  const orgCounts = new Map()
  const all = []
  for (const u of users) {
    const id = u.sourcedid
    if (!id) continue
    const isStudent = hasRoleColumn ? String(u.role).toLowerCase() === 'student' : studentIds.has(id)
    if (!isStudent) { skipped.notStudent += 1; continue }
    if (!isActive(u)) { skipped.inactive += 1; continue }
    for (const o of split(u.orgsourcedids)) addOrg(id, o)
    const orgIds = [...(orgsOf.get(id) || [])]
    for (const o of orgIds) orgCounts.set(o, (orgCounts.get(o) || 0) + 1)
    const email = String(u.email || '').trim().toLowerCase()
    if (!email || !email.includes('@') || email.length > 254) { skipped.noEmail += 1; continue }
    const name = [u.preferredgivenname || u.givenname, u.familyname].filter(Boolean).join(' ').slice(0, 100)
    all.push({ sourcedId: String(id).slice(0, 255), email, name, grade: split(u.grades)[0] || '', orgIds, classes: (classesOf.get(id) || []).slice(0, 10) })
  }
  const orgName = new Map(orgsCsv.map((o) => [o.sourcedid, o.name || o.sourcedid]))
  const orgs = [...orgCounts.entries()].map(([id, count]) => ({ id, name: orgName.get(id) || id, count })).sort((a, b) => a.name.localeCompare(b.name))
  let students = all
  if (orgId) {
    students = all.filter((s) => s.orgIds.includes(orgId))
    skipped.otherSchool = all.length - students.length
  }
  if (students.length > ONEROSTER_MAX_STUDENTS) {
    skipped.overLimit = students.length - ONEROSTER_MAX_STUDENTS
    students = students.slice(0, ONEROSTER_MAX_STUDENTS)
  }
  return { students, orgs, skipped, version }
}

/**
 * What a sync would do. Pure.
 * students:  from parseOneRoster().
 * accounts:  [{ id, email, name, role, school_id }] whose email_key matches a roster email, plus linked users.
 * links:     [{ source_id, user_id }] this school's earlier sourcedId → account mapping.
 * schoolId:  the school.
 * seatsLeft: free club seats, or null for no limit.
 * Returns { lists: { new, account, here, changedName, leaving, sameInbox }, counts, toInvite, toLink, seatsLeft, overSeats }.
 * Only "has an account" is said about anyone outside this school.
 */
export function planRosterSync(students, accounts, links, schoolId, { seatsLeft = null } = {}) {
  const byId = new Map((accounts || []).map((a) => [a.id, a]))
  const byKey = new Map()
  for (const a of accounts || []) {
    const k = emailKey(a.email)
    if (!byKey.has(k) || (a.school_id === schoolId && a.role === 'student')) byKey.set(k, a)
  }
  const linkBySource = new Map((links || []).map((l) => [l.source_id, l.user_id]))
  const lists = { new: [], account: [], here: [], changedName: [], leaving: [], sameInbox: [] }
  const toInvite = []
  const toLink = []
  const seenKeys = new Map()
  const seenSources = new Set()
  const matchedHere = new Set()
  for (const st of students || []) {
    if (seenSources.has(st.sourcedId)) continue
    seenSources.add(st.sourcedId)
    const key = emailKey(st.email)
    if (seenKeys.has(key)) { lists.sameInbox.push({ email: st.email, sameAs: seenKeys.get(key) }); continue }
    seenKeys.set(key, st.email)
    const linked = byId.get(linkBySource.get(st.sourcedId))
    const linkedHere = linked && linked.school_id === schoolId && linked.role === 'student' ? linked : null
    const account = linkedHere || byKey.get(key)
    if (account && account.school_id === schoolId && account.role === 'student') {
      matchedHere.add(account.id)
      toLink.push({ sourceId: st.sourcedId, email: st.email, userId: account.id })
      const row = { userId: account.id, email: st.email, name: st.name, accountName: account.name || null }
      if (namesDiffer(st.name, account.name)) lists.changedName.push(row)
      else lists.here.push(row)
      continue
    }
    toLink.push({ sourceId: st.sourcedId, email: st.email, userId: null })
    const row = { email: st.email, name: st.name, grade: st.grade }
    if (account) lists.account.push(row)
    else lists.new.push(row)
    toInvite.push({ email: st.email, name: st.name, grade: st.grade })
  }
  // Leaving: linked by an earlier sync, still in this school, not in this file.
  for (const l of links || []) {
    if (seenSources.has(l.source_id)) continue
    const a = byId.get(l.user_id)
    if (!a || a.school_id !== schoolId || a.role !== 'student' || matchedHere.has(a.id)) continue
    matchedHere.add(a.id)
    lists.leaving.push({ userId: a.id, name: a.name || null, email: a.email, sourceId: l.source_id })
  }
  let overSeats = 0
  let invite = toInvite
  if (seatsLeft !== null && toInvite.length > seatsLeft) {
    overSeats = toInvite.length - Math.max(0, seatsLeft)
    invite = toInvite.slice(0, Math.max(0, seatsLeft))
  }
  const counts = Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, v.length]))
  const shown = Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, v.slice(0, LIST_MAX)]))
  return { lists: shown, counts, toInvite: invite, toLink, seatsLeft, overSeats }
}

/** The ticked leaving students that really are leaving (ids from the request are never trusted). */
export function unlinkable(plan, requestedIds) {
  const want = new Set((Array.isArray(requestedIds) ? requestedIds : []).map(String))
  return plan.lists.leaving.filter((l) => want.has(l.userId)).map((l) => l.userId)
}
