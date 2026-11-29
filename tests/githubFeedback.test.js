import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createFeedbackIssue, feedbackMarker, parseFeedbackMarker, parseIncidentMarker, setFeedbackIssueState } from '../server/github.js'

// Bug reports and feature requests (#1065): what reaches the public GitHub
// repo is only the admin's title and summary, under a non-incident label.

test('feedback marker round-trips and is not an incident marker', () => {
  const body = `Summary\n\n${feedbackMarker('fb_abc123')}`
  assert.equal(parseFeedbackMarker(body), 'fb_abc123')
  assert.equal(parseIncidentMarker(body), null)
  assert.equal(parseFeedbackMarker('no marker'), null)
})

test('filing is off without GITHUB_ISSUE_TOKEN / GITHUB_ISSUE_REPO', async () => {
  delete process.env.GITHUB_ISSUE_TOKEN
  delete process.env.GITHUB_ISSUE_REPO
  assert.equal(await createFeedbackIssue({ kind: 'bug', title: 'T', summary: 'S', itemId: 'fb_1' }), null)
})

test('files an issue with only the approved text and the right label', async () => {
  process.env.GITHUB_ISSUE_TOKEN = 'test-token'
  process.env.GITHUB_ISSUE_REPO = 'owner/repo'
  const calls = []
  const realFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init, body: init.body ? JSON.parse(init.body) : null })
    if (url.endsWith('/labels')) return new Response('{"message":"exists"}', { status: 422 })
    if (url.endsWith('/issues')) return new Response(JSON.stringify({ html_url: 'https://github.com/owner/repo/issues/7' }), { status: 201 })
    return new Response(JSON.stringify({}), { status: 200 })
  }
  try {
    const url = await createFeedbackIssue({ kind: 'feature', title: 'Dark flyer', summary: 'A dark version.', itemId: 'fb_9' })
    assert.equal(url, 'https://github.com/owner/repo/issues/7')
    const issue = calls.find((c) => c.url.endsWith('/issues')).body
    assert.deepEqual(issue.labels, ['feature-request'])
    assert.equal(issue.title, 'Dark flyer')
    assert.match(issue.body, /A dark version\./)
    assert.equal(parseFeedbackMarker(issue.body), 'fb_9')

    assert.equal(await setFeedbackIssueState('https://github.com/owner/repo/issues/7', 'closed'), true)
    assert.deepEqual(calls.at(-1).body, { state: 'closed' })
    // Never touches an issue on another repo.
    assert.equal(await setFeedbackIssueState('https://github.com/other/repo/issues/7', 'closed'), false)
  } finally {
    globalThis.fetch = realFetch
    delete process.env.GITHUB_ISSUE_TOKEN
    delete process.env.GITHUB_ISSUE_REPO
  }
})
