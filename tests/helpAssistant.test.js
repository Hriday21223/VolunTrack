// Help assistant search (#1122, #1123): who an answer is for, and a student's
// question getting the student answer before an adviser's or a parent's.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { audienceOf, buildIndex, ask } from '../src/lib/helpAssistant.js'

// The real FAQ, in English: faqItems.js imports tr() through the @ alias,
// which Node can't resolve, so it is read as text with tr() as identity.
const src = readFileSync(new URL('../src/lib/faqItems.js', import.meta.url), 'utf8')
  .replace(/^import .*$/m, '').replace('export const FAQ_ITEMS', 'const FAQ_ITEMS')
const FAQ = new Function('tr', `${src}\nreturn FAQ_ITEMS`)((s) => s)
const find = (q) => { const item = FAQ.find((f) => f.q === q); assert.ok(item, `FAQ has no "${q}"`); return item }
const STUDENT = find('How does supervisor verification work?')
const ADVISER = find('How do advisers check hours no supervisor confirmed?')
const PARENT = find('How do I OK my child\'s volunteer task?')
const ORGANIZER = find('As a task maker, can I approve many volunteers\' hours at once?')
const index = buildIndex(FAQ)
const top = (q, role) => ask(index, q, { role }).answers[0]?.q

test('audienceOf reads who a question is for', () => {
  assert.equal(audienceOf('How do advisers check hours?'), 'school')
  assert.equal(audienceOf('As a task maker, can I approve hours?'), 'organizer')
  assert.equal(audienceOf('How do I OK my child\'s task?'), 'parent')
  assert.equal(audienceOf('approve my childs task'), 'parent')
  assert.equal(audienceOf('How do I join a school?'), null)
})

test('a student or visitor gets the student answer first', () => {
  assert.equal(top('how do i get my hours signed by my supervisor'), STUDENT.q)
  assert.equal(top('how do i get my hours signed by my supervisor', 'student'), STUDENT.q)
})

test('the viewer\'s own account type ranks its answers first', () => {
  assert.equal(top('approve hours', 'school'), ADVISER.q)
  assert.equal(top('approve hours', 'volunteer'), ORGANIZER.q)
})

test('a question about another account type still finds it', () => {
  assert.equal(top('approve my childs task'), PARENT.q)
  assert.equal(top('how do advisers check hours'), ADVISER.q)
})

test('greetings, thanks and nonsense', () => {
  assert.equal(ask(index, 'hi').kind, 'greeting')
  assert.equal(ask(index, 'thanks!').kind, 'thanks')
  assert.equal(ask(index, 'asdf qwerty').kind, 'none')
})

test('help assistant: one rare word deep in an answer is not an answer (#1180)', () => {
  assert.equal(ask(index, 'can my dog come with me to the zoo trip', { role: 'student' }).kind, 'none')
  assert.equal(ask(index, 'how do i upgrade my club', { role: 'school' }).kind, 'answers')
})
