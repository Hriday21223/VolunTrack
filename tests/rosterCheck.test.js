import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyRoster, namesDiffer } from '../server/rosterCheck.js'

const accounts = [
  { id: 'u1', email: 'mayar@gmail.com', name: 'Maya Rivera', role: 'student', school_id: 'sch1' },
  { id: 'u2', email: 'jordan@school.edu', name: 'Jordan Lee', role: 'student', school_id: 'other' },
  { id: 'u3', email: 'sam@school.edu', name: 'Sam Park', role: 'student', school_id: 'sch1' },
  { id: 'u4', email: 'teacher@school.edu', name: 'Ms T', role: 'school_staff', school_id: 'sch1' },
]

test('roster check: matches existing accounts by email key, flags same inbox twice and name mismatches', () => {
  const { rows, counts } = classifyRoster([
    { email: 'maya.r+club@gmail.com', name: 'Maya Rivera' },
    { email: 'mayar@gmail.com', name: 'Maya R' },
    { email: 'jordan@school.edu', name: 'Jordan Lee' },
    { email: 'sam@school.edu', name: 'Alex Kim' },
    { email: 'teacher@school.edu', name: '' },
    { email: 'new@school.edu', name: 'New Kid' },
    { email: 'emailed@school.edu', name: '' },
  ], accounts, 'sch1', ['emailed@school.edu'])
  assert.deepEqual(rows.map((r) => r.status), ['here', 'same_inbox', 'account', 'here', 'account', 'new', 'recent'])
  assert.equal(rows[0].accountName, 'Maya Rivera')
  assert.equal(rows[0].nameDiffers, false)
  assert.equal(rows[1].sameAs, 'maya.r+club@gmail.com')
  assert.equal(rows[3].nameDiffers, true)
  // Nothing about the other school or the kind of account.
  assert.deepEqual(Object.keys(rows[2]).sort(), ['email', 'status'])
  assert.deepEqual(counts, { here: 2, account: 2, recent: 1, new: 1, sameInbox: 1 })
})

test('roster check: names that agree loosely are not flagged', () => {
  assert.equal(namesDiffer('Rivera, Maya', 'Maya Rivera'), false)
  assert.equal(namesDiffer('Maya', 'Maya Rivera'), false)
  assert.equal(namesDiffer('', 'Maya Rivera'), false)
  assert.equal(namesDiffer('José Núñez', 'Jose Nunez'), false)
  assert.equal(namesDiffer('Alex Kim', 'Sam Park'), true)
})
