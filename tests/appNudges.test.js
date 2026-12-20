import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decideNudge, pickTip, nudgeRole, sampleNotice, noticeFor, QUIET_DAYS } from '../server/appNudges.js'
import { TIPS, WELCOME, COME_BACK, NUDGE_LANGS } from '../server/appNudgeContent.js'

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.parse('2026-12-20T22:00:00Z')
const ago = (d) => new Date(NOW - d * DAY).toISOString()
const user = (o) => ({ role: 'student', created_at: ago(30), last_active_at: ago(1), nudge_welcome_step: 2, nudge_tip_at: null, nudge_tips_seen: [], nudge_comeback_at: null, ...o })

test('roles: schools share content, admins get nothing', () => {
  assert.equal(nudgeRole('school_staff'), 'school')
  assert.equal(nudgeRole('admin'), null)
  assert.equal(decideNudge(user({ role: 'admin' }), NOW), null)
})

test('welcome steps on day 1 and day 3, only while new', () => {
  assert.equal(decideNudge(user({ created_at: ago(0.5), last_active_at: ago(0.5), nudge_welcome_step: 0 }), NOW), null)
  const one = decideNudge(user({ created_at: ago(1.2), last_active_at: ago(1), nudge_welcome_step: 0 }), NOW)
  assert.equal(one.kind, 'welcome_step'); assert.equal(one.entry, WELCOME.student[0])
  assert.equal(decideNudge(user({ created_at: ago(2), last_active_at: ago(1), nudge_welcome_step: 1 }), NOW), null)
  assert.equal(decideNudge(user({ created_at: ago(3.1), last_active_at: ago(1), nudge_welcome_step: 1 }), NOW).entry, WELCOME.student[1])
  // An old account never gets welcome steps (it gets a tip instead).
  assert.equal(decideNudge(user({ created_at: ago(40), nudge_welcome_step: 0 }), NOW).kind, 'tip')
})

test('tips every 4 days, not twice', () => {
  assert.equal(decideNudge(user({ nudge_tip_at: ago(2) }), NOW), null)
  const t = decideNudge(user({ nudge_tip_at: ago(4.5), nudge_tips_seen: ['s-scan'] }), NOW, () => 0)
  assert.equal(t.kind, 'tip'); assert.notEqual(t.entry.id, 's-scan'); assert.deepEqual(t.seen, ['s-scan', t.entry.id])
})

test('pickTip starts over when every tip has been sent', () => {
  const all = TIPS.parent.map((t) => t.id)
  const p = pickTip('parent', all, () => 0)
  assert.deepEqual(p.seen, [p.entry.id])
  assert.equal(pickTip('admin', []), null)
})

test('come back once per quiet spell, never for students', () => {
  const quiet = { role: 'parent', last_active_at: ago(QUIET_DAYS + 1) }
  assert.equal(decideNudge(user(quiet), NOW).kind, 'come_back')
  assert.equal(decideNudge(user({ ...quiet, nudge_comeback_at: ago(2) }), NOW), null)
  // Came back after the last one, then went quiet again: once more.
  assert.equal(decideNudge(user({ ...quiet, nudge_comeback_at: ago(40) }), NOW).kind, 'come_back')
  // No tips while quiet, and students only get the weekly email.
  assert.equal(decideNudge(user({ last_active_at: ago(30) }), NOW), null)
})

test('every message has all languages and an app link', () => {
  const entries = [...Object.values(TIPS).flat(), ...Object.values(WELCOME).flat(), ...Object.values(COME_BACK)]
  for (const e of entries) {
    assert.match(e.link, /^\/($|[a-z])/, e.id)
    for (const l of NUDGE_LANGS) {
      assert.equal(e.t[l]?.length, 2, `${e.id} ${l}`)
      assert.ok(e.t[l][0] && e.t[l][1], `${e.id} ${l}`)
    }
  }
  assert.equal(new Set(entries.map((e) => e.id)).size, entries.length)
})

test('notices come in the person’s language, English otherwise', () => {
  assert.equal(noticeFor(TIPS.student[0], 'tip', 'es').title, TIPS.student[0].t.es[0])
  assert.equal(noticeFor(TIPS.student[0], 'tip', 'xx').title, TIPS.student[0].t.en[0])
  assert.equal(sampleNotice('student', 'come_back'), null)
  assert.equal(sampleNotice('org', 'come_back').kind, 'come_back')
})
