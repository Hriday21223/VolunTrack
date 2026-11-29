import { test } from 'node:test'
import assert from 'node:assert/strict'
import { draftFeedbackText, scrubPublicText, setFeedbackDraftClient } from '../server/feedbackDraft.js'

// AI summary for Admin → Bugs & requests (#1065): only the message goes out,
// and nothing that looks like contact details comes back.

test('scrubs emails, links and phone numbers', () => {
  assert.equal(
    scrubPublicText('Email jo@x.com or call (214) 555-0199, see https://x.com/a', 200),
    'Email [email removed] or call [number removed], see [link removed]',
  )
})

test('sends only the message text and returns the cleaned draft', async () => {
  let sent
  setFeedbackDraftClient({
    messages: {
      create: async (req) => {
        sent = req
        return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ title: 'Map stays grey on Log Hours', summary: 'The map does not load. Reported by sam@x.com' }) }] }
      },
    },
  })
  const out = await draftFeedbackText({ kind: 'bug', message: 'Hi, the map is grey on Log Hours in Safari' })
  assert.equal(out.title, 'Map stays grey on Log Hours')
  assert.equal(out.summary, 'The map does not load. Reported by [email removed]')
  const prompt = sent.messages[0].content
  assert.match(prompt, /the map is grey on Log Hours in Safari/)
  assert.match(prompt, /bug report/)
  assert.equal(sent.output_config.format.type, 'json_schema')
})

test('a refusal or empty message is a clear error', async () => {
  setFeedbackDraftClient({ messages: { create: async () => ({ stop_reason: 'refusal', content: [] }) } })
  await assert.rejects(draftFeedbackText({ kind: 'feature', message: 'x' }), (e) => e.status === 422 && e.expose)
  await assert.rejects(draftFeedbackText({ kind: 'feature', message: '  ' }), (e) => e.status === 400)
})
