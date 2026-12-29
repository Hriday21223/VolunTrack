// When a select becomes a row of choice buttons (#1822).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fitsChoiceButtons, CHOICE_BUTTONS_MAX } from '../src/lib/choiceButtons.js'

test('five options or fewer are buttons', () => {
  assert.equal(CHOICE_BUTTONS_MAX, 5)
  assert.equal(fitsChoiceButtons(['a']), true)
  assert.equal(fitsChoiceButtons(['a', 'b', 'c', 'd', 'e']), true)
})

test('more than five, none, or not a list stay a dropdown', () => {
  assert.equal(fitsChoiceButtons(['a', 'b', 'c', 'd', 'e', 'f']), false)
  assert.equal(fitsChoiceButtons([]), false)
  assert.equal(fitsChoiceButtons(undefined), false)
})
