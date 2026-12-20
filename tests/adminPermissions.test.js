import test from 'node:test'
import assert from 'node:assert/strict'

test('admin role labels for Team chat', async () => {
  const { adminRoleLabel } = await import('../server/adminPermissions.js')
  assert.equal(adminRoleLabel({ isMain: true, permissions: ['inbox'] }), 'Owner')
  assert.equal(adminRoleLabel({ isMain: false, permissions: null }), 'Co-admin · Full access')
  assert.equal(adminRoleLabel({ isMain: false, permissions: ['users', 'inbox', 'reports', 'reviews'] }), 'Co-admin · Support')
  assert.equal(adminRoleLabel({ isMain: false, permissions: ['inbox'] }), 'Co-admin')
})

test('co-admins must be checked in for admin pages, not Today, Pay or chat (#1696)', async () => {
  const { needsCheckInPath, CHECKIN_FREE_TABS } = await import('../server/adminPermissions.js')
  for (const p of ['/contact/admin/threads', '/admin/users/x', '/admin/search', '/admin/meetings', '/admin/tasks/1', '/admin/roster', '/help-desk/admin/chats', '/admin/test-accounts/notify']) {
    assert.equal(needsCheckInPath(p), true, p)
  }
  for (const p of ['/admin/pay/checkin', '/admin/pay/me', '/admin/chat/unread', '/admin/today', '/admin/team/me', '/admin/desk/mine', '/help-desk/admin/attention', '/help-desk/admin/count', '/notifications', '/admin/searching']) {
    assert.equal(needsCheckInPath(p), false, p)
  }
  assert.deepEqual(CHECKIN_FREE_TABS, ['today', 'pay', 'chat'])
})
