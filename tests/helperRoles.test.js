// Helper account types from #1801: guest supervisors, check-in helpers,
// verified partners and the API's per-student hours report (server/helperRoles.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  supervisorEmail, supervisorCodeHash, newOpaqueToken, tokenHash, looksLikeToken, sameHash, supervisorRequestOut,
  helperLinkExpiry, helperLabel, helperLinkProblem, helperName, helperScreen,
  partnerState, readPartnerDecision, partnerNote, hoursReport, HOURS_REPORT_COLUMNS,
} from '../server/helperRoles.js'
import { verifiedKind } from '../server/organizerProfileRules.js'

test('supervisorEmail lower-cases and refuses junk and non-ASCII', () => {
  assert.equal(supervisorEmail('  Jordan@Example.ORG '), 'jordan@example.org')
  assert.equal(supervisorEmail('nope'), null)
  assert.equal(supervisorEmail(''), null)
  assert.equal(supervisorEmail('\u212Aelvin@example.org'), null)
  assert.equal(supervisorEmail(`${'a'.repeat(250)}@x.io`), null)
})

test('supervisor codes are keyed per address', () => {
  assert.equal(supervisorCodeHash('a@x.org', '123456'), supervisorCodeHash('a@x.org', '123456'))
  assert.notEqual(supervisorCodeHash('a@x.org', '123456'), supervisorCodeHash('b@x.org', '123456'))
  assert.notEqual(supervisorCodeHash('a@x.org', '123456'), supervisorCodeHash('a@x.org', '123457'))
})

test('opaque tokens: only the hash is kept, and it matches', () => {
  const { token, hash } = newOpaqueToken()
  assert.ok(looksLikeToken(token))
  assert.equal(tokenHash(token), hash)
  assert.notEqual(hash, token)
  assert.ok(sameHash(hash, tokenHash(token)))
  assert.ok(!sameHash(hash, tokenHash(`${token}x`)))
  assert.ok(!sameHash('', ''))
  assert.ok(!looksLikeToken('short'))
  assert.ok(!looksLikeToken(`${token}!`))
})

test('a supervisor sees only what the emailed link shows', () => {
  const out = supervisorRequestOut({
    id: 'v1', student_name: 'Maya L', activity: 'Food bank', hours: '3.5', created_at: 't', status: 'pending',
    student_email: 'maya@school.org', notes: 'private', supervisor_signature: 'data:', token: 'secret',
  })
  assert.deepEqual(Object.keys(out).sort(), ['activity', 'createdAt', 'hours', 'id', 'respondedAt', 'status', 'studentName'])
  assert.equal(out.hours, 3.5)
})

test('helper links end when the event day ends everywhere in the US', () => {
  const now = new Date('2027-03-10T15:00:00Z')
  const end = helperLinkExpiry('2027-03-10', now)
  assert.equal(end.toISOString(), '2027-03-11T12:00:00.000Z')
  // A shorter time when asked, capped at the event's end.
  assert.equal(helperLinkExpiry('2027-03-10', now, 2).toISOString(), '2027-03-10T17:00:00.000Z')
  assert.equal(helperLinkExpiry('2027-03-10', now, 500).toISOString(), '2027-03-11T12:00:00.000Z')
  // Days ahead are fine; an event that is over gets none.
  assert.equal(helperLinkExpiry('2027-03-20', now).toISOString(), '2027-03-21T12:00:00.000Z')
  assert.equal(helperLinkExpiry('2027-03-09', now), null)
  assert.equal(helperLinkExpiry('not a date', now), null)
  assert.equal(helperLinkExpiry(new Date('2027-03-10T00:00:00Z'), now).toISOString(), '2027-03-11T12:00:00.000Z')
})

test('helperLabel cleans the name and keeps it short', () => {
  assert.equal(helperLabel('  Sam\n Door  '), 'Sam Door')
  assert.equal(helperLabel(''), null)
  assert.equal(helperLabel('x'.repeat(100)).length, 60)
})

test('helperLinkProblem: revoked, expired, other event and cancelled stop it', () => {
  const now = new Date('2027-03-10T15:00:00Z')
  const link = { task_id: 't1', expires_at: '2027-03-11T12:00:00Z', revoked_at: null, task_status: 'open' }
  assert.deepEqual(helperLinkProblem(link, 't1', now), { ok: true })
  assert.deepEqual(helperLinkProblem(link, null, now), { ok: true })
  assert.equal(helperLinkProblem(null, 't1', now).status, 401)
  assert.equal(helperLinkProblem({ ...link, revoked_at: '2027-03-10T14:00:00Z' }, 't1', now).status, 401)
  assert.equal(helperLinkProblem({ ...link, expires_at: '2027-03-10T14:59:59Z' }, 't1', now).status, 401)
  assert.equal(helperLinkProblem(link, 't2', now).status, 403)
  assert.equal(helperLinkProblem({ ...link, task_status: 'cancelled' }, 't1', now).status, 400)
})

test('the helper screen has counts and live codes, never contact details', () => {
  assert.equal(helperName('Maya Lopez Garcia'), 'Maya G.')
  assert.equal(helperName('Cher'), 'Cher')
  assert.equal(helperName(''), 'Volunteer')
  const screen = helperScreen([
    { name: 'Maya Lopez', email: 'm@x.org', phone: '555', checked_in_at: 't', checked_out_at: null, screen_code: '0042' },
    { name: 'Sam Park', checked_in_at: null, checked_out_at: null, screen_code: '1234' },
    { name: 'Ana Ruiz', checked_in_at: 't', checked_out_at: 't', screen_code: null },
  ])
  assert.deepEqual(screen, {
    expected: 3, checkedIn: 2, checkedOut: 1,
    waiting: [{ name: 'Maya L.', code: '0042', leaving: true }, { name: 'Sam P.', code: '1234', leaving: false }],
  })
  assert.ok(!JSON.stringify(screen).includes('m@x.org'))
  assert.deepEqual(helperScreen(null), { expected: 0, checkedIn: 0, checkedOut: 0, waiting: [] })
})

test('partner verification states and decisions', () => {
  assert.equal(partnerState(null), 'none')
  assert.equal(partnerState({}), 'none')
  assert.equal(partnerState({ verified_partner_requested_at: 't' }), 'requested')
  assert.equal(partnerState({ verified_partner_requested_at: 't', verified_partner_at: 't' }), 'verified')
  assert.deepEqual(readPartnerDecision({ decision: 'approve' }), { ok: true, verify: true })
  assert.deepEqual(readPartnerDecision({ decision: 'remove' }), { ok: true, verify: false })
  assert.deepEqual(readPartnerDecision({ decision: 'decline' }), { ok: true, verify: false })
  assert.equal(readPartnerDecision({ decision: 'yes' }).ok, false)
  assert.equal(readPartnerDecision(null).ok, false)
  assert.equal(partnerNote('  We run a food bank. '), 'We run a food bank.')
  assert.equal(partnerNote(''), null)
  assert.equal(partnerNote('x'.repeat(900)).length, 500)
})

test('the verified badge: a Task Maker only after an admin verified them', () => {
  assert.equal(verifiedKind({ role: 'volunteer' }), null)
  assert.equal(verifiedKind({ role: 'volunteer', verifiedPartner: true }), 'partner')
  assert.equal(verifiedKind({ role: 'student', verifiedPartner: true }), null)
  assert.equal(verifiedKind({ role: 'org', orgPaid: true, verifiedPartner: true }), 'organization')
})

test('hoursReport: CSV-like rows by student id with totals', () => {
  const r = hoursReport([
    { student_id: 'u1', school_id: 's1', student_id_number: 'S1', grade: '11', hours: 10.123, entries: 3 },
    { student_id: 'u2', school_id: 's1', student_id_number: null, grade: null, hours: 0, entries: 0 },
  ])
  assert.deepEqual(r.columns, HOURS_REPORT_COLUMNS)
  assert.deepEqual(r.rows, [['u1', 's1', 'S1', '11', 10.12, 3], ['u2', 's1', null, null, 0, 0]])
  assert.deepEqual(r.totals, { students: 2, studentsWithHours: 1, approvedHours: 10.12, approvedEntries: 3 })
  assert.deepEqual(hoursReport(null).totals, { students: 0, studentsWithHours: 0, approvedHours: 0, approvedEntries: 0 })
})
