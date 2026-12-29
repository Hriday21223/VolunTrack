// The check step of the guided roster import (#1797): before anything is
// sent, what will happen to each address on the adviser's list. Pure, so the
// route only reads rows (tests/rosterCheck.test.js).
//
// Matching uses emailKey() (Gmail dots and +tags, googlemail.com), the same
// rule as every "is this email taken?" check, so maya.r+club@gmail.com is
// found as the student who signed up as mayar@gmail.com.
//
// What it says about an address that isn't in this school is only "has a
// VolunTrack account" — never which school or kind of account — so the check
// tells the adviser no more than sending the invites would.
import { emailKey } from './requirements.js'

export const ROSTER_CHECK_MAX = 200

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim()

/** True when the roster's name and the account's name plainly disagree (neither contains the other's first word). */
export function namesDiffer(rosterName, accountName) {
  const a = norm(rosterName)
  const b = norm(accountName)
  if (!a || !b) return false
  if (a === b) return false
  const firstA = a.split(' ')[0]
  const firstB = b.split(' ')[0]
  return !(b.includes(firstA) || a.includes(firstB))
}

/**
 * students: [{ email, name }] from the adviser's list (already de-duplicated by address).
 * accounts: [{ id, email, name, role, school_id }] whose email_key matches one of them.
 * schoolId: the adviser's school.
 * recent:   addresses emailed a join link by this school in the last 7 days.
 * Returns { rows: [{ email, status, accountName?, nameDiffers? }], counts }.
 * status: 'here' (already in your school), 'account' (has an account; gets an
 * in-app invite or can move with your code), 'recent' (emailed in the last
 * week, won't be emailed again yet), 'new' (gets an email with your join link).
 */
export function classifyRoster(students, accounts, schoolId, recent = []) {
  const byKey = new Map()
  for (const a of accounts || []) {
    const k = emailKey(a.email)
    // Prefer the account already in this school when two share a key.
    if (!byKey.has(k) || a.school_id === schoolId) byKey.set(k, a)
  }
  const recentKeys = new Set((recent || []).map(emailKey))
  const rows = []
  const counts = { here: 0, account: 0, recent: 0, new: 0, sameInbox: 0 }
  const seenKeys = new Map()
  for (const st of (students || []).slice(0, ROSTER_CHECK_MAX)) {
    const email = String(st?.email || '').trim().toLowerCase()
    if (!email) continue
    const key = emailKey(email)
    // Two lines that are one inbox (maya.r@gmail.com and mayar@gmail.com).
    if (seenKeys.has(key)) {
      counts.sameInbox += 1
      rows.push({ email, status: 'same_inbox', sameAs: seenKeys.get(key) })
      continue
    }
    seenKeys.set(key, email)
    const account = byKey.get(key)
    let row
    if (account && account.school_id === schoolId && account.role === 'student') {
      row = { email, status: 'here', accountName: account.name || null, nameDiffers: namesDiffer(st.name, account.name) }
    } else if (account) {
      row = { email, status: 'account' }
    } else if (recentKeys.has(key)) {
      row = { email, status: 'recent' }
    } else {
      row = { email, status: 'new' }
    }
    counts[row.status] += 1
    rows.push(row)
  }
  return { rows, counts }
}
