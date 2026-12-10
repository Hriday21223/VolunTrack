import { test } from 'node:test'
import assert from 'node:assert/strict'
import { seenBy, nameList, receiptLine, receiptTitle } from '../src/lib/chatReceipts.js'

const sent = '2026-12-09T15:00:00Z'
const reads = [
  { userId: 'a', name: 'Ana', readAt: '2026-12-09T15:01:00Z' },
  { userId: 'b', name: 'Ben', readAt: '2026-12-09T14:59:00Z' },
  { userId: 'c', name: 'Cy', readAt: null },
]

test('seenBy splits who read at or after the message', () => {
  assert.deepEqual(seenBy(sent, reads), { seen: ['Ana'], notYet: ['Ben', 'Cy'], all: false })
  assert.equal(seenBy(sent, [{ name: 'Ana', readAt: sent }]).all, true)
  assert.deepEqual(seenBy(sent, []), { seen: [], notYet: [], all: false })
})

test('nameList joins names and folds the rest', () => {
  assert.equal(nameList(['A']), 'A')
  assert.equal(nameList(['A', 'B']), 'A and B')
  assert.equal(nameList(['A', 'B', 'C']), 'A, B and C')
  assert.equal(nameList(['A', 'B', 'C', 'D']), 'A, B, C and 1 other')
  assert.equal(nameList(['A', 'B', 'C', 'D', 'E']), 'A, B, C and 2 others')
})

test('receipt line and title', () => {
  assert.equal(receiptLine(sent, [reads[0]], 'dm'), 'Seen')
  assert.equal(receiptLine(sent, [reads[1]], 'dm'), 'Not seen yet')
  assert.equal(receiptLine(sent, reads, 'team'), 'Seen by Ana')
  assert.equal(receiptLine(sent, [reads[0], { name: 'Dee', readAt: sent }], 'group'), 'Seen by everyone')
  assert.equal(receiptLine(sent, [reads[2]], 'group'), 'Not seen yet')
  assert.equal(receiptTitle(sent, reads, 'team'), 'Seen by Ana · Not seen yet: Ben, Cy')
})

test('typing text', async () => {
  const { typingText } = await import('../src/lib/chatReceipts.js')
  assert.equal(typingText([]), '')
  assert.equal(typingText(['Casey']), 'Casey is typing…')
  assert.equal(typingText(['Casey', 'Robin']), 'Casey and Robin are typing…')
  assert.equal(typingText(['A', 'B', 'C', 'D']), 'Several people are typing…')
})
