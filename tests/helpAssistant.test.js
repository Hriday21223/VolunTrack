// Help assistant search (#1122, #1123): who an answer is for, and a student's
// question getting the student answer before an adviser's or a parent's.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { audienceOf, buildIndex, ask } from '../src/lib/helpAssistant.js'

// The real FAQ, in English: faqItems.js imports tr() through the @ alias,
// which Node can't resolve, so it is read as text with tr() as identity.
const src = readFileSync(new URL('../src/lib/faqItems.js', import.meta.url), 'utf8')
  .replace(/^import .*$/m, '').replace(/^export /gm, '')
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

// Questions a newcomer asks in their own words (#1182): each gets the answer
// written for it.
test('help assistant: newcomer questions find their answers (#1182)', () => {
  const cases = {
    'what is voluntrack': 'What is VolunTrack?',
    'is this app free': 'Is VolunTrack free?',
    'how do i sign up': 'How do I sign up as a student?',
    'im 12 can i use it': null,
    'does babysitting count': 'What counts as volunteer hours?',
    'how many hours do i need': 'How many volunteer hours do I need?',
    'how do i log hours': 'How do I log my volunteer hours?',
    'how do i get my hours approved': 'How do I get my hours approved?',
    'can i edit my hours after submitting': 'Can I edit my hours after I log them?',
    'why were my hours rejected': 'Why were my hours rejected?',
    'how do i cancel my spot': 'How do I cancel my spot at an event?',
    'what is a waitlist': 'What is a waitlist?',
    'check in at an event': 'How do I check in at an event?',
    'i forgot my password': 'I forgot my password.',
    'how do i change my email': 'How do I change my email?',
    'how do i delete my account': 'How do I delete my account?',
    'how do i stop getting emails': 'How do I turn off emails?',
    'how do i change the language': 'How do I change the language?',
    'i switched schools': 'I moved to a new school. What do I do?',
    'my school isnt on here': 'My school isn\'t on VolunTrack. Can I still use it?',
    'how do i message my school': 'How do I message my school?',
    'what is a streak': 'What is a weekly streak?',
    'how do i get a certificate': 'How do I get a certificate of my hours?',
    'what is pvsa': 'What is the President\'s Volunteer Service Award?',
    'how do i contact support': 'How do I contact VolunTrack?',
    'why is the app so slow': 'Why is VolunTrack slow sometimes?',
    'does it work offline': 'Can I use VolunTrack without internet?',
    'my account is inactive': 'My account says it\'s inactive. What do I do?',
    'what is a passkey': 'How do I use a passkey?',
    'how do i add students': 'As a school, how do I add students?',
    'how do i post an event': 'How do I post a volunteer event?',
    'can people sign up without an account': 'Can people sign up for my event without an account?',
    'take attendance at my event': 'How do I take attendance at my event?',
    'add a co-adviser': 'Can more than one person manage a school account?',
  }
  for (const [q, want] of Object.entries(cases)) {
    const got = top(q, 'student')
    if (want) assert.equal(got, want, q)
    else assert.match(got, /under 13/i, q)
  }
})

test('every FAQ answer has its own id for "Was this helpful?"', () => {
  const ids = FAQ.map((f) => f.id)
  assert.ok(ids.every((id) => /^faq_[a-f0-9]{8}$/.test(id)))
  assert.equal(new Set(ids).size, ids.length)
})

test('the old word "organizer" still finds Task Maker answers (#1772)', () => {
  assert.equal(top('can an organizer approve many volunteers hours at once', 'volunteer'), ORGANIZER.q)
})
