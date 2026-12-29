import test from 'node:test'
import assert from 'node:assert/strict'
import {
  readTable, guessMapping, parseImportDate, parseImportHours, checkImportRows, importCounts,
  MAX_IMPORT_ROWS, SAMPLE_IMPORT_CSV,
} from '../src/lib/importPastHours.js'
import { validateLogAgainstPolicy, normalizePolicy } from '../server/requirements.js'

// #1805: a student imports past hours from a CSV / Excel file on Log Hours.
const today = new Date(2026, 11, 23)
const policyWith = (logRules) => normalizePolicy({ logRules })
const check = (csv, opts = {}) => {
  const { header, body } = readTable(csv)
  return checkImportRows(body, guessMapping(header), { today, validate: validateLogAgainstPolicy, categories: ['Community Service', 'Environmental'], ...opts })
}

test('headers are found by name, each column used once', () => {
  const { header } = readTable('\uFEFFDate,Activity,Hours,Organization,Category,Notes\n2026-01-01,a,1,,,\n')
  assert.deepEqual(guessMapping(header), { date: 0, activity: 1, hours: 2, orgName: 3, category: 4, notes: 5 })
  const other = guessMapping(['Service Date', 'Description', 'Total Hours', 'Agency'])
  assert.deepEqual(other, { date: 0, activity: 1, hours: 2, orgName: 3, category: -1, notes: -1 })
})

test('sample file maps fully', () => {
  const { header } = readTable(SAMPLE_IMPORT_CSV)
  const m = guessMapping(header)
  assert.ok(Object.values(m).every((i) => i >= 0))
})

test('dates in common spreadsheet formats', () => {
  assert.equal(parseImportDate('2026-09-14'), '2026-09-14')
  assert.equal(parseImportDate('9/14/2026'), '2026-09-14')
  assert.equal(parseImportDate('9/14/26'), '2026-09-14')
  assert.equal(parseImportDate('Sep 14, 2026'), '2026-09-14')
  assert.equal(parseImportDate('14 September 2026'), '2026-09-14')
  assert.equal(parseImportDate('2/30/2026'), '')
  assert.equal(parseImportDate('soon'), '')
  assert.equal(parseImportDate(''), '')
})

test('hours as numbers, words or h:mm', () => {
  assert.equal(parseImportHours('2.5'), 2.5)
  assert.equal(parseImportHours('3 hrs'), 3)
  assert.equal(parseImportHours('1:30'), 1.5)
  assert.equal(parseImportHours('2,5'), 2.5)
  assert.ok(Number.isNaN(parseImportHours('lots')))
  assert.ok(Number.isNaN(parseImportHours('')))
})

test('good rows are ok, bad rows say why', () => {
  const rows = check([
    'Date,Activity,Hours,Organization',
    '2026-09-14,Food drive,2.5,City Food Bank',
    'nope,Park cleanup,2,',
    '2027-01-05,Future thing,1,',
    '2026-10-01,,1,',
    '2026-10-02,Too long,30,',
  ].join('\n'))
  assert.deepEqual(rows.map((r) => r.status), ['ok', 'error', 'error', 'error', 'error'])
  assert.deepEqual(rows.map((r) => r.row), [2, 3, 4, 5, 6])
  assert.deepEqual(rows.slice(1).map((r) => r.problems[0].code), ['date', 'future', 'activity', 'hours'])
  assert.equal(rows[0].entry.category, 'Community Service')
  assert.equal(rows[0].entry.orgName, 'City Food Bank')
})

test('earliest date from the school is respected', () => {
  const rows = check('Date,Activity,Hours\n2026-07-30,Camp,3\n2026-08-02,Camp,3\n', { policy: policyWith({ lockedBefore: '2026-08-01' }) })
  assert.equal(rows[0].status, 'error')
  assert.equal(rows[0].problems[0].code, 'tooEarly')
  assert.equal(rows[0].problems[0].date, '2026-08-01')
  assert.equal(rows[1].status, 'ok')
})

test("school rules come from the server's validator", () => {
  const policy = policyWith({ orgNameRequired: true, maxHoursPerDay: 4 })
  const rows = check('Date,Activity,Hours,Organization\n2026-09-14,Food drive,2,\n2026-09-15,Shelter,3,Shelter\n2026-09-15,Shelter again,3,Other\n', {
    policy,
  })
  assert.equal(rows[0].status, 'error')
  assert.equal(rows[0].problems[0].code, 'rule')
  assert.match(rows[0].problems[0].message, /organization/)
  assert.equal(rows[1].status, 'ok')
  // Same-day total counts the rows already accepted from this file.
  assert.equal(rows[2].status, 'error')
  assert.match(rows[2].problems[0].message, /on one day/)
})

test('allowed categories: the file value is matched, case ignored', () => {
  const policy = policyWith({ allowedCategories: ['Tutoring'] })
  const rows = check('Date,Activity,Hours,Category\n2026-09-14,Help,1,tutoring\n2026-09-15,Help,1,Sports\n', { policy })
  assert.equal(rows[0].status, 'ok')
  assert.equal(rows[0].entry.category, 'Tutoring')
  assert.equal(rows[1].status, 'error')
})

test('likely duplicates of logged entries or earlier rows are skipped', () => {
  const logs = [{ id: 'a', date: '2026-09-14', hours: 2.5, activity: 'Food drive' }]
  const rows = check('Date,Activity,Hours\n2026-09-14,Food Drive,2.5\n2026-09-20,Park,2\n2026-09-20,park,2\n', { logs })
  assert.deepEqual(rows.map((r) => r.status), ['duplicate', 'ok', 'duplicate'])
  assert.equal(rows[0].problems[0].code, 'duplicate')
  assert.equal(rows[2].problems[0].code, 'duplicateInFile')
  assert.deepEqual(importCounts(rows), { ok: 1, duplicate: 2, error: 0, leftOut: 0 })
})

test('blank rows are ignored and big files are capped', () => {
  const lines = ['Date,Activity,Hours', ',,']
  for (let i = 0; i < MAX_IMPORT_ROWS + 5; i++) lines.push(`2026-0${(i % 9) + 1}-01,Thing ${i},1`)
  const { header, body } = readTable(lines.join('\n'))
  const rows = checkImportRows(body, guessMapping(header), { today })
  assert.equal(rows.length, MAX_IMPORT_ROWS)
  assert.equal(importCounts(rows, body.length).leftOut, 5)
})
