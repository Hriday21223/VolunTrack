import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseJunit } from '../scripts/app-check-junit.mjs'

test('parseJunit reads passing and failing Maestro flows (#1581)', () => {
  const xml = `<?xml version="1.0"?><testsuites><testsuite name="Test Suite" tests="2" failures="1">
    <testcase id="App opens" name="App opens" classname="App opens" time="12"/>
    <testcase id="x" name="App signs in and opens the main screens" time="40"><failure message="Assertion is false: &quot;Log Hours&quot; is visible">trace</failure></testcase>
  </testsuite></testsuites>`
  const r = parseJunit(xml)
  assert.equal(r.length, 2)
  assert.deepEqual(r[0], { name: 'App opens', ok: true, detail: null })
  assert.equal(r[1].ok, false)
  assert.equal(r[1].detail, 'Assertion is false: "Log Hours" is visible')
})
