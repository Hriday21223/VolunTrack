import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ADMIN_EMAIL_SOURCE, ADMIN_EMAIL_STRINGS, ADMIN_LANGS } from '../server/emailStringsAdmin.js'
import { et, EMAIL_LANGUAGES } from '../server/emailStrings.js'
import { meetingEmail, whenText } from '../server/meetingEmails.js'
import { weeklySummaryEmail } from '../server/weeklySummary.js'
import { rangeLabel } from '../server/adminLeave.js'

const placeholders = (s) => (s.match(/\{\w+\}/g) || []).sort().join(',')

test('admin email strings cover every email language', () => {
  assert.deepEqual([...ADMIN_LANGS].sort(), EMAIL_LANGUAGES.filter((l) => l !== 'en').sort())
  for (const [key, list] of Object.entries(ADMIN_EMAIL_SOURCE)) {
    assert.equal(list.length, ADMIN_LANGS.length, `"${key}" needs all ${ADMIN_LANGS.length} languages`)
    for (const [i, text] of list.entries()) {
      assert.ok(typeof text === 'string' && text.trim(), `"${key}" is empty in ${ADMIN_LANGS[i]}`)
      assert.equal(placeholders(text), placeholders(key), `"${key}" in ${ADMIN_LANGS[i]} keeps its placeholders`)
    }
  }
  for (const lang of ADMIN_LANGS) assert.equal(Object.keys(ADMIN_EMAIL_STRINGS[lang]).length, Object.keys(ADMIN_EMAIL_SOURCE).length)
})

test('admin strings are merged into et()', () => {
  assert.equal(et('es', 'Your VolunTrack check-in code'), 'Tu código de entrada de VolunTrack')
  assert.equal(et('ja', 'Join the call'), '通話に参加')
  assert.equal(et('en', 'Join the call'), 'Join the call')
})

const m = {
  id: 'mtg_1', title: 'Lincoln onboarding', withName: 'Lincoln High', link: 'https://meet.example.com/x',
  startsAt: '2026-12-15T16:00:00Z', endsAt: '2026-12-15T17:00:00Z', attendees: [{ id: 'a', name: 'Admin' }],
}

test('meeting emails follow the reader’s language, English unchanged', () => {
  assert.match(meetingEmail('invite', m, 'Admin').subject, /^Meeting: Lincoln onboarding, Tue, Dec 15/)
  const es = meetingEmail('invite', m, 'Ana', 'es')
  assert.match(es.subject, /^Reunión: Lincoln onboarding, /)
  assert.match(es.html, /Ana te agregó a una reunión/)
  assert.match(es.html, /Unirse a la llamada/)
  assert.match(meetingEmail('soon', m, '', 'fr').subject, /^Dans 15 minutes : /)
  assert.notEqual(whenText(m.startsAt, m.endsAt, 'es'), whenText(m.startsAt, m.endsAt))
})

test('time-off dates and the weekly summary are translated', () => {
  assert.equal(rangeLabel('2026-12-21', '2026-12-21'), 'Mon, Dec 21')
  assert.notEqual(rangeLabel('2026-12-21', '2026-12-21', 'es'), 'Mon, Dec 21')
  const base = { signups: { total: 2, byRole: [{ role: 'student', n: 2 }] }, hours: { hours: 3, entries: 1, people: 1 }, chats: { started: 0, still_open: 0, waiting: 0 }, errors: { groups: 0, newGroups: 0 }, unpaid: { count: 0, total: 0, overdue: 0 } }
  const es = weeklySummaryEmail(base, 'https://x.test', 'es')
  assert.equal(es.subject, 'VolunTrack esta semana: 2 registros, 3 horas registradas')
  assert.match(es.html, /2 \(2 estudiantes\)/)
  assert.match(es.html, /Gracias,/)
})
