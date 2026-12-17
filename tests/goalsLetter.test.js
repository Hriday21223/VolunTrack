import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readLetter, MAX_LETTER } from '../server/routes/goals.js'

// Letter to future you (#1532).
test('readLetter: absent keeps what is stored, empty removes it', () => {
  assert.equal(typeof readLetter({ id: 'g1' }), 'symbol')
  assert.deepEqual(readLetter({ letter: '   ' }), { letter: null, at: null, openedAt: null })
  assert.deepEqual(readLetter({ letter: null }), { letter: null, at: null, openedAt: null })
})

test('readLetter trims, caps and keeps valid times', () => {
  const r = readLetter({ letter: '  Dear me  ', letterAt: '2026-12-16T10:00:00.000Z', letterOpenedAt: 'nope' })
  assert.equal(r.letter, 'Dear me')
  assert.equal(r.at, '2026-12-16T10:00:00.000Z')
  assert.equal(r.openedAt, null)
  assert.equal(readLetter({ letter: 'x'.repeat(2000) }).letter.length, MAX_LETTER)
  assert.ok(!Number.isNaN(Date.parse(readLetter({ letter: 'hi' }).at)))
})
