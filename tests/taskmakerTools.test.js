// #1796: Task Maker tools — People view, calendar, post-a-task drafts and the
// fuller profile's rules.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildPeople, showedUp } from '../src/lib/taskPeople.js'
import { monthGrid, tasksByDay, cleanMonth, shiftMonth } from '../src/lib/taskCalendar.js'
import { draftHasContent, readDraft, writeDraft, draftKey } from '../src/lib/taskDraft.js'
import { cleanMission, cleanContactPrefs, verifiedKind, MAX_MISSION } from '../server/organizerProfileRules.js'

const su = (id, name, extra = {}) => ({ id, name, status: 'approved', signed_up_at: '2026-12-01T00:00:00Z', ...extra })

test('showedUp matches the server rule', () => {
  assert.equal(showedUp(su('a', 'A', { attendance_status: 'present' })), true)
  assert.equal(showedUp(su('a', 'A', { checked_in_at: 'x' })), true)
  assert.equal(showedUp(su('a', 'A', { checked_in_at: 'x', attendance_status: 'absent' })), false)
  assert.equal(showedUp({ id: 'a', status: 'pending', attendance_status: 'present' }), false)
})

test('buildPeople finds repeat volunteers, no-shows and the waitlist', () => {
  const tasks = [
    { id: 't1', title: 'Park', date: '2026-12-01', signups: [su('a', 'Ann', { attendance_status: 'present' }), su('b', 'Ben', { attendance_status: 'absent' })] },
    { id: 't2', title: 'Food', date: '2026-12-20', signups: [su('a', 'Ann'), { id: 'c', name: 'Cy', status: 'waitlisted', signed_up_at: '2026-12-02' }] },
    { id: 't3', title: 'Old', date: '2026-11-01', signups: [{ id: 'd', name: 'Di', status: 'waitlisted' }] },
    { id: 't4', title: 'Gone', date: '2026-12-30', status: 'cancelled', signups: [su('b', 'Ben')] },
    { id: 't5', title: 'No', date: '2026-12-30', signups: [{ id: 'e', name: 'Ed', status: 'rejected' }] },
  ]
  const p = buildPeople(tasks, '2026-12-10')
  assert.deepEqual(p.repeat.map((x) => x.id), ['a'])
  assert.equal(p.repeat[0].attended, 1)
  assert.deepEqual(p.noShows.map((x) => x.id), ['b'])
  assert.deepEqual(p.waitlist.map((w) => w.id), ['t2'])
  assert.deepEqual(p.waitlist[0].people.map((x) => x.id), ['c'])
  assert.ok(!p.people.some((x) => x.id === 'e'), 'turned-away people are left out')
  assert.equal(p.people[0].id, 'a')
  // A waitlisted spot alone doesn't make someone a repeat volunteer.
  assert.ok(!p.repeat.some((x) => x.id === 'c'))
})

test('buildPeople copes with closed-out events and empty input', () => {
  assert.deepEqual(buildPeople(null, '2026-12-10'), { people: [], repeat: [], noShows: [], waitlist: [] })
  assert.equal(buildPeople([{ id: 't', date: '2026-12-01', closed_out: true, signups: [] }], '2026-12-10').people.length, 0)
})

test('monthGrid lays out whole weeks, Sunday first', () => {
  const weeks = monthGrid('2026-12') // Dec 1, 2026 is a Tuesday
  assert.equal(weeks[0][0], null)
  assert.equal(weeks[0][2], '2026-12-01')
  assert.ok(weeks.every((w) => w.length === 7))
  assert.equal(weeks.flat().filter(Boolean).length, 31)
  assert.equal(monthGrid('2027-02').flat().filter(Boolean).length, 28)
})

test('month helpers', () => {
  assert.equal(cleanMonth('2026-13', '2026-12-23'), '2026-12')
  assert.equal(cleanMonth('2027-01', '2026-12-23'), '2027-01')
  assert.equal(shiftMonth('2026-12', 1), '2027-01')
  assert.equal(shiftMonth('2026-01', -1), '2025-12')
  const by = tasksByDay([{ id: 1, date: '2026-12-05', time: '14:00' }, { id: 2, date: '2026-12-05', time: '09:00' }, { id: 3, date: '2027-01-01' }], '2026-12')
  assert.deepEqual(Object.keys(by), ['2026-12-05'])
  assert.deepEqual(by['2026-12-05'].map((t) => t.id), [2, 1])
})

test('task drafts keep only typed forms and known fields', () => {
  const empty = { title: '', description: '', slotsTotal: 1, shifts: null }
  assert.equal(draftHasContent(empty), false)
  assert.equal(draftHasContent({ ...empty, title: '  ' }), false)
  assert.equal(draftHasContent({ ...empty, title: 'Beach' }), true)
  const raw = writeDraft({ ...empty, title: 'Beach', evil: 'x' }, new Date('2026-12-23T10:00:00Z'))
  const back = readDraft(raw, empty)
  assert.equal(back.form.title, 'Beach')
  assert.equal(back.form.evil, undefined)
  assert.equal(back.savedAt, '2026-12-23T10:00:00.000Z')
  assert.equal(readDraft('not json', empty), null)
  assert.equal(readDraft(writeDraft(empty), empty), null)
  assert.equal(draftKey('u1'), 'voluntrack:task-draft:u1')
})

test('mission and contact preferences', () => {
  assert.equal(cleanMission('  Feed   our town  '), 'Feed our town')
  assert.equal(cleanMission(''), null)
  assert.equal(cleanMission(null), null)
  assert.equal(cleanMission(5), undefined)
  assert.equal(cleanMission('x'.repeat(MAX_MISSION + 1)), undefined)
  assert.deepEqual(cleanContactPrefs(['phone', 'questions']), ['questions', 'phone'])
  assert.deepEqual(cleanContactPrefs(undefined), [])
  assert.equal(cleanContactPrefs(['email']), undefined)
  assert.equal(cleanContactPrefs('phone'), undefined)
})

test('the verified badge needs a real check', () => {
  assert.equal(verifiedKind({ role: 'volunteer' }), null)
  assert.equal(verifiedKind({ role: 'student' }), null)
  assert.equal(verifiedKind({ role: 'org', orgPaid: true }), 'organization')
  assert.equal(verifiedKind({ role: 'org', orgPaid: false }), null)
  assert.equal(verifiedKind({ role: 'school', schoolPlan: 'club', schoolPaid: false }), null)
  assert.equal(verifiedKind({ role: 'school', schoolPlan: 'school', schoolPaid: true }), 'school')
  assert.equal(verifiedKind({ role: 'school_staff', schoolPlan: 'club', schoolOrgPaid: true }), 'school')
  assert.equal(verifiedKind({ role: 'school', schoolPlan: 'school', schoolPaid: false }), null)
  assert.equal(verifiedKind(), null)
})
