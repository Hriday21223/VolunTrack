// How students share proof links (#1354): the school's log rule is cleaned the
// same way for the editor and the API, and old policies keep today's advice.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizePolicy, DEFAULT_LOG_RULES } from '../server/requirements.js'

test('proof link sharing defaults to anyone with the link', () => {
  assert.equal(DEFAULT_LOG_RULES.proofLinkSharing, 'anyone')
  const p = normalizePolicy({ logRules: { proofRequired: true } })
  assert.equal(p.logRules.proofLinkSharing, 'anyone')
  assert.equal(p.logRules.proofLinkGroup, '')
  assert.equal(p.logRules.proofLinkDomain, null)
  assert.equal(p.logRules.proofLinkNote, '')
})

test('a school-only rule keeps its name, domain and note', () => {
  const p = normalizePolicy({ logRules: {
    proofLinkSharing: 'school',
    proofLinkGroup: '  Lincoln School District  ',
    proofLinkDomain: '@LincolnSD.org',
    proofLinkNote: 'Keep proof in your school Drive.',
  } })
  assert.equal(p.logRules.proofLinkSharing, 'school')
  assert.equal(p.logRules.proofLinkGroup, 'Lincoln School District')
  assert.equal(p.logRules.proofLinkDomain, 'lincolnsd.org')
  assert.equal(p.logRules.proofLinkNote, 'Keep proof in your school Drive.')
})

test('junk is dropped or cut to size', () => {
  const p = normalizePolicy({ logRules: {
    proofLinkSharing: 'everyone',
    proofLinkGroup: 'x'.repeat(200),
    proofLinkDomain: 'not a domain',
    proofLinkNote: 'y'.repeat(500),
  } })
  assert.equal(p.logRules.proofLinkSharing, 'anyone')
  assert.equal(p.logRules.proofLinkGroup.length, 80)
  assert.equal(p.logRules.proofLinkDomain, null)
  assert.equal(p.logRules.proofLinkNote.length, 300)
})
