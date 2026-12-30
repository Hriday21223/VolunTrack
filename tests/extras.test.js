import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readExpense, expensesCsv, expenseTotals, readMicroMinutes, readProof, microHours, contactDetailProblem, readMentorMessage, shortName } from '../server/extras.js'
import { findScholarships } from '../src/lib/scholarships.js'
import { linkedinVolunteerEntries, linkedinEntryText } from '../src/lib/linkedin.js'
import { isFeatureOn } from '../server/featureSwitches.js'

const NOW = new Date('2026-12-30T12:00:00Z')

test('expenses: costs and miles are checked', () => {
  assert.deepEqual(readExpense({ kind: 'cost', spentOn: '2026-12-01', description: ' Snacks ', amount: '12.345' }, NOW).value,
    { kind: 'cost', spentOn: '2026-12-01', description: 'Snacks', taskId: null, amountCents: 1235, miles: null })
  assert.equal(readExpense({ kind: 'mileage', spentOn: '2026-12-01', description: 'Drive', miles: 12.34 }, NOW).value.miles, 12.3)
  assert.ok(readExpense({ kind: 'cost', spentOn: '2027-02-01', description: 'x', amount: 1 }, NOW).error)
  assert.ok(readExpense({ kind: 'cost', spentOn: '2026-02-30', description: 'x', amount: 1 }, NOW).error)
  assert.ok(readExpense({ kind: 'cost', spentOn: '2026-12-01', description: 'x', amount: -1 }, NOW).error)
  assert.ok(readExpense({ kind: 'other', spentOn: '2026-12-01', description: 'x', amount: 1 }, NOW).error)
  assert.ok(readExpense({ kind: 'cost', spentOn: '2026-12-01', description: 'x', amount: 1, taskId: 'bad id!' }, NOW).error)
})

test('expenses CSV has a total row and guards formulas', () => {
  const rows = [
    { spent_on: '2026-12-01', kind: 'cost', description: '=HYPERLINK("x")', amount_cents: 1250, miles: null, has_receipt: true },
    { spent_on: '2026-12-02', kind: 'mileage', description: 'Drive', amount_cents: 0, miles: 10.5, has_receipt: false },
  ]
  assert.deepEqual(expenseTotals(rows), { amount: 12.5, miles: 10.5 })
  const csv = expensesCsv(rows)
  assert.match(csv, /Total,,,,12\.50,10\.5/)
  assert.doesNotMatch(csv, /,=HYPERLINK/)
})

test('short tasks: minutes, proof and hours', () => {
  assert.equal(readMicroMinutes(null).value, null)
  assert.equal(readMicroMinutes('30').value, 30)
  assert.ok(readMicroMinutes(2).error)
  assert.ok(readMicroMinutes(999).error)
  assert.ok(readProof({ note: 'short' }).error)
  assert.ok(readProof({ note: 'I transcribed ten pages', link: 'http://x.com' }).error)
  assert.equal(readProof({ note: 'I transcribed ten pages', link: 'https://example.org/a' }).value.link, 'https://example.org/a')
  assert.equal(microHours(10), 0.25)
  assert.equal(microHours(45), 0.75)
  assert.equal(microHours(90), 1.5)
})

test('mentor messages refuse contact details', () => {
  for (const bad of ['mail me at kid@gmail.com', 'call 555-123-4567', 'text me 5551234567', 'see www.example.com', 'my snap is cool', 'add @coolkid99', 'kid (at) gmail (dot) com', 'example.com']) {
    assert.ok(contactDetailProblem(bad), bad)
  }
  for (const ok of ['Great job on the food drive!', 'Meet at the library on Tuesday at 3', 'I logged 12 hours']) {
    assert.equal(contactDetailProblem(ok), null, ok)
  }
  assert.ok(readMentorMessage({ body: '' }).error)
  assert.ok(readMentorMessage({ body: 'x'.repeat(1001) }).error)
  assert.equal(shortName('Ana Maria Lopez'), 'Ana L.')
  assert.equal(shortName(''), 'Someone')
})

test('scholarships filter by grade, state and hours', () => {
  const nine = findScholarships({ grade: 9, state: '', hours: 0 })
  assert.ok(nine.every((s) => s.grades[0] <= 9 && s.states === 'any'))
  const fl = findScholarships({ grade: 12, state: 'FL', hours: 80 })
  const bf = fl.find((s) => s.id === 'fl-bright-futures')
  assert.ok(bf && bf.enoughHours)
  assert.equal(fl[0].id, 'fl-bright-futures')
  assert.ok(!findScholarships({ grade: 12, state: 'TX' }).some((s) => s.id === 'fl-bright-futures'))
})

test('LinkedIn entries use approved hours only', () => {
  const logs = [
    { orgName: 'Food Bank', hours: 3, date: '2026-01-10', verificationStatus: 'approved', category: 'Hunger', activity: 'Sorting' },
    { orgName: 'Food Bank', hours: 2, date: '2026-03-10', verificationStatus: 'approved', category: 'Hunger' },
    { orgName: 'Food Bank', hours: 9, date: '2026-04-10', verificationStatus: 'pending' },
    { orgName: 'Library', hours: 1, date: '2026-02-01', verificationStatus: 'rejected' },
  ]
  const e = linkedinVolunteerEntries(logs)
  assert.equal(e.length, 1)
  assert.equal(e[0].hours, 5)
  const text = linkedinEntryText(e[0])
  assert.match(text, /Organization: Food Bank/)
  assert.match(text, /Cause: Hunger/)
})

test('new switches are off by default and mentor matching is school-only', () => {
  for (const k of ['linkedin_text', 'mentor_matching', 'micro_tasks', 'scholarship_finder', 'task_budget', 'travel_time']) {
    assert.equal(isFeatureOn(k, {}), false, k)
  }
  assert.equal(isFeatureOn('mentor_matching', { orgSwitches: { mentor_matching: true } }), false)
  assert.equal(isFeatureOn('mentor_matching', { schoolSwitches: { mentor_matching: true } }), true)
  assert.equal(isFeatureOn('task_budget', { organizerSwitches: { task_budget: true } }), true)
})
