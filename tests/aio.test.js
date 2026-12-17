import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GUIDES } from '../src/lib/guides.js'
import { llmsFullText } from '../scripts/llms-full.mjs'

test('every guide opens with a short answer (#1543)', () => {
  for (const g of GUIDES) {
    assert.ok(g.answer && g.answer.length >= 60, `${g.slug} needs an answer`)
    assert.ok(g.answer.length <= 320, `${g.slug}'s answer should stay short`)
  }
})

test('llms-full.txt carries every guide in full', () => {
  const text = llmsFullText('https://example.test')
  for (const g of GUIDES) {
    assert.ok(text.includes(`## ${g.title}`))
    assert.ok(text.includes(g.answer))
    assert.ok(text.includes(`https://example.test/guides/${g.slug}`))
  }
  assert.ok(!text.includes('[object Object]'))
})
