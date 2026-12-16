import test from 'node:test'
import assert from 'node:assert/strict'
import { reminderHtml, MAX_REMINDERS, FIRST_AFTER_DAYS, GAP_DAYS, GIVE_UP_DAYS } from '../server/supervisorReminders.js'

const base = { supervisorName: 'Ms. Lee', studentName: 'Maya', hours: 2, activity: 'Food bank', loggedOn: 'Dec 1, 2026', verifyUrl: 'https://x/verify-hours?token=t' }

test('a reminder every 7 days, and the last one fits before giving up', () => {
  assert.equal(FIRST_AFTER_DAYS, 7)
  assert.equal(GAP_DAYS, 7)
  assert.ok(FIRST_AFTER_DAYS + GAP_DAYS * (MAX_REMINDERS - 1) < GIVE_UP_DAYS)
})

test('says how many more reminders, or that it is the last', () => {
  assert.match(reminderHtml({ ...base, last: false, left: 3 }), /once a week .*at most 3 more reminders/)
  assert.match(reminderHtml({ ...base, last: false, left: 1 }), /at most 1 more reminder\)/)
  assert.match(reminderHtml({ ...base, last: true }), /last reminder/)
})
