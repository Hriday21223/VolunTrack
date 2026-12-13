import { test } from 'node:test'
import assert from 'node:assert/strict'
import { linkedinAddUrl } from '../src/lib/linkedin.js'

test('builds LinkedIn add-to-profile links', () => {
  const u = new URL(linkedinAddUrl({ name: 'Verified volunteer hours', certUrl: 'https://site.app/p/abc', issued: new Date(2026, 11, 13) }))
  assert.equal(u.origin + u.pathname, 'https://www.linkedin.com/profile/add')
  assert.equal(u.searchParams.get('startTask'), 'CERTIFICATION_NAME')
  assert.equal(u.searchParams.get('name'), 'Verified volunteer hours')
  assert.equal(u.searchParams.get('organizationName'), 'VolunTrack')
  assert.equal(u.searchParams.get('issueYear'), '2026')
  assert.equal(u.searchParams.get('issueMonth'), '12')
  assert.equal(u.searchParams.get('certUrl'), 'https://site.app/p/abc')
  // A local or app address is never sent as the link.
  assert.equal(new URL(linkedinAddUrl({ name: 'x', certUrl: 'http://localhost:5173/p/abc' })).searchParams.get('certUrl'), null)
})
