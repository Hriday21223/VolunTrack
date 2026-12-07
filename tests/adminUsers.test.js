import { test } from 'node:test'
import assert from 'node:assert/strict'
import { likePattern, accountCodeFrom } from '../server/routes/adminUsers.js'
import { areaForPath } from '../server/adminPermissions.js'
import { activityLabel } from '../server/adminActivity.js'

test('likePattern treats % and _ as plain letters', () => {
  assert.equal(likePattern('ann'), '%ann%')
  assert.equal(likePattern('a_b%c'), '%a\\_b\\%c%')
  assert.equal(likePattern('a\\b'), '%a\\\\b%')
})

test('Find a user needs the Users area', () => {
  assert.equal(areaForPath('/admin/users'), 'users')
  assert.equal(areaForPath('/admin/users/usr_1/reset-password'), 'users')
})

test('account help shows up in the activity log in words', () => {
  assert.equal(activityLabel('POST', '/api/admin/users/usr_1/two-step-off'), 'Turned off someone’s two-step sign-in')
  assert.equal(activityLabel('PUT', '/api/admin/users/usr_1/email'), 'Changed someone’s email address')
  assert.equal(activityLabel('GET', '/api/admin/users/usr_1'), 'Opened someone’s account')
})

test('pausing shows up in the activity log in words', () => {
  assert.equal(activityLabel('POST', '/api/admin/users/usr_1/pause'), 'Paused someone’s account')
  assert.equal(activityLabel('POST', '/api/admin/users/usr_1/unpause'), 'Un-paused someone’s account')
})

test('accountCodeFrom reads an account ID however it was typed', () => {
  assert.equal(accountCodeFrom('VT-USR-4F2K9A'), 'VT-USR-4F2K9A')
  assert.equal(accountCodeFrom('vt usr 4f2k9a'), 'VT-USR-4F2K9A')
  assert.equal(accountCodeFrom('USR-4F2K9A'), 'VT-USR-4F2K9A')
  assert.equal(accountCodeFrom('4f2k9a'), 'VT-USR-4F2K9A')
  assert.equal(accountCodeFrom('ann'), '')
  assert.equal(accountCodeFrom('someone@example.com'), '')
})

test('notes and pauses have plain activity labels', () => {
  assert.equal(activityLabel('POST', '/api/admin/users/usr_1/notes'), 'Added a note about someone')
  assert.equal(activityLabel('DELETE', '/api/help-desk/admin/chats/hc_1/person/notes/aun_1'), 'Deleted a note about someone')
})

test('events have their own admin area, apart from invites (#1187)', () => {
  assert.equal(areaForPath('/events/admin/evt_1/checkin/scan'), 'events')
  assert.equal(areaForPath('/registration-codes/admin/event'), 'events')
  assert.equal(areaForPath('/registration-codes/admin/event/ec_1'), 'events')
  assert.equal(areaForPath('/registration-codes/admin'), 'invites')
  assert.equal(areaForPath('/registration-codes/admin/upgrade'), 'invites')
})

test('the audit trail needs the Users area (#1223)', async () => {
  assert.equal(areaForPath('/audit'), 'users')
  assert.equal(areaForPath('/audit/internal/prune'), 'users')
  assert.equal(areaForPath('/auditx'), null)
  const { AUDIT } = await import('../server/audit.js')
  const { AUDIT_LABELS } = await import('../src/lib/auditLabels.js')
  for (const action of Object.values(AUDIT)) assert.ok(AUDIT_LABELS[action], `no label for ${action}`)
})

test('walk-in check-ins need the Events area and a known window (#1225)', async () => {
  assert.equal(areaForPath('/admin/walk-ins'), 'events')
  const { windowDays } = await import('../server/routes/adminWalkIns.js')
  assert.equal(windowDays('7'), 7)
  assert.equal(windowDays('90'), 90)
  assert.equal(windowDays('1000'), 30)
  assert.equal(windowDays(undefined), 30)
  assert.equal(activityLabel('GET', '/api/admin/walk-ins'), 'Opened walk-in check-ins')
})

test('the admin search only looks where the admin may (#1227)', async () => {
  const { kindsFor } = await import('../server/routes/adminSearch.js')
  assert.deepEqual(kindsFor(['users']), ['people'])
  assert.deepEqual(kindsFor(['schools', 'events']), ['schools', 'organizations', 'events'])
  assert.deepEqual(kindsFor([]), [])
  assert.equal(activityLabel('GET', '/api/admin/search'), 'Searched the admin panel')
})

test('which accounts can be merged (#1229)', async () => {
  const { mergeProblem, MOVES } = await import('../server/accountMerge.js')
  const s = (id, extra = {}) => ({ id, role: 'student', school_id: null, ...extra })
  assert.equal(mergeProblem(s('a'), s('b')), null)
  assert.equal(mergeProblem(s('a', { school_id: 'x' }), s('b')), null)
  assert.equal(mergeProblem(s('a', { school_id: 'x' }), s('b', { school_id: 'x' })), null)
  assert.match(mergeProblem(s('a', { school_id: 'x' }), s('b', { school_id: 'y' })), /different schools/)
  assert.match(mergeProblem(s('a'), s('a')), /same account/)
  assert.match(mergeProblem(null, s('b')), /No account/)
  assert.match(mergeProblem(s('a', { role: 'parent' }), s('b', { role: 'parent' })), /Only student/)
  assert.match(mergeProblem(s('a'), s('b', { role: 'volunteer' })), /same kind/)
  assert.match(mergeProblem(s('a', { role: 'admin' }), s('b')), /Admin/)
  assert.match(mergeProblem(s('a', { paused_at: new Date(), paused_reason: 'Merged into B.' }), s('b')), /already merged/)
  for (const [table, col, keys] of MOVES) assert.ok(/^[a-z_]+$/.test(table + col + keys.join('')))
  assert.equal(activityLabel('POST', '/api/admin/users/usr_1/merge'), 'Merged two accounts')
  assert.equal(activityLabel('POST', '/api/admin/users/merges/mrg_1/undo'), 'Undid an account merge')
})
