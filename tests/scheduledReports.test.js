// Scheduled report emails (#1870): what's due, the report data and the email.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readSchedule, activeSchedule, isDue, periodKey, scheduledDay, buildReport, renderReportEmail, MAX_NAMES } from '../server/scheduledReports.js'
import { REPORT_KEYS, REPORT_TRANSLATIONS } from '../server/emailStringsReports.js'

const at = (s) => new Date(`${s}T13:00:00Z`)
const day = (d) => d.toISOString().slice(0, 10)

test('readSchedule keeps known reports in order and checks the rest', () => {
  assert.deepEqual(readSchedule({ reports: ['seniors', 'pending', 'pending'], frequency: 'monthly', weekday: 3 }).schedule, { reports: ['pending', 'seniors'], frequency: 'monthly', weekday: 3 })
  assert.deepEqual(readSchedule({}).schedule, { reports: [], frequency: 'weekly', weekday: 1 })
  assert.ok(readSchedule({ reports: ['nope'] }).error)
  assert.ok(readSchedule({ reports: [], frequency: 'daily' }).error)
  assert.ok(readSchedule({ reports: [], weekday: 7 }).error)
  assert.ok(readSchedule({ reports: [], weekday: '1' }).error)
  assert.ok(readSchedule(null).error)
  assert.equal(activeSchedule({ reports: [] }), null)
  assert.equal(activeSchedule('garbage'), null)
})

test('weekly: due on the weekday and two days after, claimed per week', () => {
  const s = { reports: ['pending'], frequency: 'weekly', weekday: 3 } // Wednesday
  // Dec 28, 2026 is a Monday.
  assert.equal(day(scheduledDay(s, at('2026-12-28'))), '2026-12-30')
  assert.equal(isDue(s, at('2026-12-29')), false)
  assert.equal(isDue(s, at('2026-12-30')), true)
  assert.equal(isDue(s, at('2027-01-01')), true)
  assert.equal(isDue(s, at('2027-01-02')), false)
  assert.equal(periodKey(s, at('2026-12-30')), periodKey(s, at('2027-01-01')))
  assert.equal(periodKey(s, at('2026-12-30')), 'w:2026-12-30')
  // Sunday belongs to the week that started the Monday before.
  const sun = { ...s, weekday: 0 }
  assert.equal(day(scheduledDay(sun, at('2027-01-03'))), '2027-01-03')
  assert.equal(isDue(sun, at('2027-01-03')), true)
  assert.equal(isDue({ ...s, reports: [] }, at('2026-12-30')), false)
})

test('monthly: the first chosen weekday of the month', () => {
  const s = { reports: ['below'], frequency: 'monthly', weekday: 1 } // Monday
  assert.equal(day(scheduledDay(s, at('2027-01-20'))), '2027-01-04')
  assert.equal(isDue(s, at('2027-01-04')), true)
  assert.equal(isDue(s, at('2027-01-06')), true)
  assert.equal(isDue(s, at('2027-01-11')), false)
  assert.equal(periodKey(s, at('2027-01-05')), 'm:2027-01')
  // Feb 1, 2027 is a Monday.
  assert.equal(day(scheduledDay(s, at('2027-02-10'))), '2027-02-01')
})

const students = [
  { id: 's1', name: 'Ana', grade: '12', target: 40, remaining: 10 },
  { id: 's2', name: 'Ben', grade: '11th', target: 40, remaining: 25 },
  { id: 's3', name: 'Cy', grade: 'Senior', target: 40, remaining: 0 },
  { id: 's4', name: 'Di', grade: '9', target: null, remaining: 0 },
]
const pending = [{ studentId: 's1', name: 'Ana', entries: 2 }, { studentId: 's2', name: 'Ben', entries: 5 }]

test('buildReport counts and lists, limited to a co-admin scope', () => {
  const r = buildReport({ reports: ['seniors', 'pending', 'below'], students, pending })
  assert.deepEqual(r.reports, ['pending', 'below', 'seniors'])
  assert.equal(r.pending.entries, 7)
  assert.equal(r.pending.list[0].name, 'Ben')
  assert.equal(r.below.withGoal, 3)
  assert.equal(r.below.behind, 2)
  assert.deepEqual(r.below.list.map((x) => x.name), ['Ben', 'Ana'])
  assert.equal(r.seniors.atRisk, 1)
  assert.equal(r.seniors.seniors, 2)
  assert.equal(r.names, 5)

  const scoped = buildReport({ reports: ['pending', 'below', 'seniors'], students, pending, scope: new Set(['s2']) })
  assert.equal(scoped.pending.entries, 5)
  assert.equal(scoped.below.behind, 1)
  assert.equal(scoped.seniors.atRisk, 0)

  const only = buildReport({ reports: ['pending'], students, pending })
  assert.equal(only.below, undefined)
  assert.equal(only.names, 2)
})

test('buildReport lists at most MAX_NAMES and counts the rest', () => {
  const many = Array.from({ length: MAX_NAMES + 4 }, (_, i) => ({ id: `x${i}`, name: `S${i}`, grade: '10', target: 10, remaining: 1 }))
  const r = buildReport({ reports: ['below'], students: many })
  assert.equal(r.below.list.length, MAX_NAMES)
  assert.equal(r.below.more, 4)
})

test('the email escapes names, links each report to its tab and translates', () => {
  const report = buildReport({ reports: ['pending', 'below', 'seniors'], students: [...students, { id: 's9', name: '<b>x</b>', grade: '12', target: 5, remaining: 5 }], pending })
  const { subject, html } = renderReportEmail({ name: 'Ms <i>', schoolName: 'Lincoln & Co', report, site: 'https://x.test' })
  assert.equal(subject, 'Lincoln & Co: your scheduled report')
  assert.ok(html.includes('Lincoln &amp; Co'))
  assert.ok(html.includes('&lt;b&gt;x&lt;/b&gt;') && !html.includes('<b>x</b>'))
  assert.ok(html.includes('Ms &lt;i&gt;'))
  for (const tab of ['students/review', 'students/progress', 'students/graduation']) assert.ok(html.includes(`https://x.test/school/dashboard/${tab}`), tab)
  const es = renderReportEmail({ schoolName: 'L', report, site: '', lang: 'es', sample: true })
  assert.equal(es.subject, 'L: informe de muestra')
  assert.ok(es.html.includes('Revisar horas'))
})

const marks = (s) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort().join(' ')
test('every report email string is translated with the same placeholders', () => {
  for (const [lang, vals] of Object.entries(REPORT_TRANSLATIONS)) {
    assert.equal(vals.length, REPORT_KEYS.length, lang)
    REPORT_KEYS.forEach((k, i) => assert.equal(marks(vals[i]), marks(k), `${lang}: ${k}`))
  }
  assert.equal(Object.keys(REPORT_TRANSLATIONS).length, 10)
})
