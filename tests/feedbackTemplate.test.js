import { test } from 'node:test'
import assert from 'node:assert/strict'
import { feedbackTemplate, scrubPublicText } from '../src/lib/feedbackTemplate.js'

// Template-written public text for Admin → Bugs & requests (#1065): no AI,
// and never anything that points to the sender.

const t = (kind, message) => feedbackTemplate({ kind, message })

test('bug: area, symptom and device', () => {
  assert.deepEqual(t('bug', 'Hi, the map on Log Hours stays grey on my iPhone in Safari. Thanks!').title, "The map doesn't load on iPhone and Safari")
  assert.equal(t('bug', 'My hours are wrong on the dashboard').title, 'The dashboard shows the wrong numbers')
  assert.equal(t('bug', 'I cant sign in, it says error 500').title, "People can't sign in")
  assert.equal(t('bug', 'Look for a bug on the home page, pls fixed').title, "The home page isn't working as expected")
  assert.equal(t('bug', 'asdf').title, 'A problem reported in the app')
})

test('feature: the idea, written for everyone', () => {
  assert.equal(t('feature', 'Hi! Could you please add a dark mode for the flyer? thanks').title, 'Add dark mode for the flyer')
  assert.equal(t('feature', 'It would be great if parents could see the calendar').title, 'Let parents see the calendar')
  assert.equal(t('feature', 'I wish I could export my hours to excel').title, 'Let people export their hours to excel')
  assert.equal(t('feature', 'Could you add a way to share my portfolio').title, 'Let people share their portfolio')
  assert.match(t('feature', 'more badges').summary, /badges/)
})

test('never keeps contact details or names', () => {
  const out = t('bug', 'hello my name is Sam Lee, I cant sign in. email me sam@x.com or call 214-555-0199 https://x.com')
  const all = `${out.title} ${out.summary}`
  assert.doesNotMatch(all, /Sam|@|555|https/)
  assert.equal(scrubPublicText('mail jo@x.com, call (214) 555-0199, see https://x.com/a'), 'mail, call, see')
})
