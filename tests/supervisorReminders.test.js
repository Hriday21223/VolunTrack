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

test('a waiting link expires after LINK_DAYS; answered ones never do', async () => {
  const { linkExpired, LINK_DAYS } = await import('../server/supervisorReminders.js')
  const day = 24 * 60 * 60 * 1000
  const now = Date.parse('2027-03-01T12:00:00Z')
  assert.equal(linkExpired('pending', new Date(now - (LINK_DAYS - 1) * day), now), false)
  assert.equal(linkExpired('pending', new Date(now - (LINK_DAYS + 1) * day), now), true)
  assert.equal(linkExpired('approved', new Date(now - 400 * day), now), false)
  assert.equal(linkExpired('pending', null, now), false)
})

test('the expired-link email is translated and links to the day', async () => {
  const { expiredEmailHtml } = await import('../server/supervisorReminders.js')
  const html = expiredEmailHtml({ lang: 'es', supervisorName: 'Ms. Lee', hours: 2, activity: 'Food <bank>', url: 'https://x/calendar?day=2026-10-01' })
  assert.match(html, /Ms\. Lee no confirmó las 2 hora/)
  assert.match(html, /Food &lt;bank&gt;/)
  assert.match(html, /calendar\?day=2026-10-01/)
})

test('every reminder lets the wrong person say so; the student email is translated', async () => {
  const { wrongPersonEmailHtml, NOT_ME_LINE } = await import('../server/supervisorReminders.js')
  assert.ok(reminderHtml({ ...base, last: false, left: 2 }).includes(NOT_ME_LINE))
  const html = wrongPersonEmailHtml({ lang: 'fr', supervisorEmail: 'a@b.co', hours: 3, activity: 'Parc', url: 'https://x/calendar' })
  assert.match(html, /a@b\.co indique ne pas être la bonne personne/)
})
