import test from 'node:test'
import assert from 'node:assert/strict'
import { pageTitleParts, humanize } from '../src/lib/pageTitles.js'

test('plain pages get their name', () => {
  assert.deepEqual(pageTitleParts('/log'), ['Log hours'])
  assert.deepEqual(pageTitleParts('/settings/'), ['Settings'])
  assert.deepEqual(pageTitleParts('/'), ['Dashboard'])
})

test('dashboard tabs come first', () => {
  assert.deepEqual(pageTitleParts('/school/dashboard/students/review'), ['Review', 'Students', 'School'])
  assert.deepEqual(pageTitleParts('/admin/team-chat'), ['Team chat', 'Admin'])
})

test('sub-pages use their parent, unknown pages are left alone', () => {
  assert.deepEqual(pageTitleParts('/organizers/12'), ['Organizer'])
  assert.deepEqual(pageTitleParts('/for-schools'), [])
  assert.equal(humanize('year-in-review'), 'Year in review')
})
