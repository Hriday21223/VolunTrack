import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isObjectionable } from '../server/contentFilter.js'

test('blocks profanity, slurs and abuse, however it is written', () => {
  for (const t of ['fuuuck this', 'f u c k', 'F.U.C.K', 'sh1t', 'you are a b1tch', 'shitty day', 'kill yourself', 'kys'] ) assert.equal(isObjectionable(t), true, t)
})

test('lets ordinary volunteer words through', () => {
  for (const t of ['Bring water and gloves', 'Scunthorpe class cocktail', 'assassin', 'grape juice', 'therapist', 'Dickens book drive', 'cumulative hours', 'spicy food', 'cocker spaniel', 'assessment', 'skills', 'see you at 9!', '']) assert.equal(isObjectionable(t), false, t)
})
