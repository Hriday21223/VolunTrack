import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_DRAFT, readMessage, readReply, fillDraft } from '../server/bookingMessages.js'
import { messageEmail } from '../server/bookingEmails.js'
import { needsCheckInPath } from '../server/adminPermissions.js'

test('an admin’s message needs a subject and text; a link must be https', () => {
  const m = { subject: ' Hi\nthere ', body: 'Line 1\r\nLine 2', link: 'https://meet.google.com/abc' }
  assert.deepEqual(readMessage(m), { subject: 'Hi there', body: 'Line 1\nLine 2', link: m.link })
  assert.equal(readMessage({ ...m, link: '' }).link, '')
  for (const bad of [{ subject: '' }, { body: ' ' }, { body: 'x'.repeat(2001) }, { link: 'javascript:alert(1)' }, { link: 'http://x.co' }]) assert.ok(readMessage({ ...m, ...bad }).error)
  assert.ok(readMessage(DEFAULT_DRAFT).subject)
  assert.ok(readReply({ body: '' }).error)
  assert.equal(readReply({ body: ' ok ' }).body, 'ok')
})

test('the draft’s blanks are filled, once, and nothing else is', () => {
  const v = { name: 'Ana {me}', when: 'Fri', me: 'Casey' }
  assert.equal(fillDraft('Hi {name}, {when}. {other} {me}', v), 'Hi Ana {me}, Fri. {other} Casey')
})

test('the email escapes what was typed and links to the signed page', () => {
  const b = { id: 'bkg_1', adminName: 'Casey <Co>', language: 'en', timeZone: 'America/Chicago', link: 'https://meet.google.com/abc', startsAt: '2027-01-06T16:00:00Z', endsAt: '2027-01-06T16:30:00Z' }
  const { html } = messageEmail(b, { subject: 's', body: 'a <b>\nc' })
  assert.match(html, /a &lt;b&gt;<br>c/)
  assert.match(html, /Casey &lt;Co&gt;/)
  assert.match(html, /\/book\/manage\?b=bkg_1/)
  assert.match(html, /meet\.google\.com/)
})

test('writing to a caller is admin work: check in first', () => {
  assert.ok(needsCheckInPath('/admin/meetings/mtg_1/messages'))
})
