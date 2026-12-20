import { test } from 'node:test'
import assert from 'node:assert/strict'
import { schoolInitials, schoolAppName } from '../src/lib/schoolInitials.js'

test('school initials skip small words', () => {
  assert.equal(schoolInitials('Demo High School'), 'DHS')
  assert.equal(schoolInitials("St. Mary's Academy of the Arts"), 'SMAA')
  assert.equal(schoolInitials('Lincoln'), 'Lincoln')
  assert.equal(schoolInitials('Northwesternacademy'), 'NOR')
  assert.equal(schoolInitials('Live Test School'), 'LTS')
  assert.equal(schoolInitials('Escuela de la Paz'), 'EP')
  assert.equal(schoolInitials(''), '')
})

test('app name reads "DHS · VolunTrack"', () => {
  assert.equal(schoolAppName('Demo High School'), 'DHS · VolunTrack')
  assert.equal(schoolAppName(''), 'VolunTrack')
})
