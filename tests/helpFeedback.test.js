import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readVote } from '../server/routes/helpFeedback.js'

test('a vote is an FAQ answer id and a yes or no, nothing else', () => {
  assert.deepEqual(readVote({ id: 'faq_494b4551', helpful: true }), { id: 'faq_494b4551', helpful: true })
  assert.deepEqual(readVote({ id: 'faq_494b4551', helpful: false, email: 'x@y.z' }), { id: 'faq_494b4551', helpful: false })
  assert.equal(readVote({ id: 'faq_494b4551', helpful: 'yes' }), null)
  assert.equal(readVote({ id: '<script>', helpful: true }), null)
  assert.equal(readVote({ id: 'faq_494b45511', helpful: true }), null)
  assert.equal(readVote(null), null)
})
