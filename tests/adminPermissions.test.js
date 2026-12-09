import test from 'node:test'
import assert from 'node:assert/strict'

test('admin role labels for Team chat', async () => {
  const { adminRoleLabel } = await import('../server/adminPermissions.js')
  assert.equal(adminRoleLabel({ isMain: true, permissions: ['inbox'] }), 'Owner')
  assert.equal(adminRoleLabel({ isMain: false, permissions: null }), 'Co-admin · Full access')
  assert.equal(adminRoleLabel({ isMain: false, permissions: ['users', 'inbox', 'reports', 'reviews'] }), 'Co-admin · Support')
  assert.equal(adminRoleLabel({ isMain: false, permissions: ['inbox'] }), 'Co-admin')
})
