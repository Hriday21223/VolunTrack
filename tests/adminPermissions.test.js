import test from 'node:test'
import assert from 'node:assert/strict'

test('admin role labels for Team chat', async () => {
  const { adminRoleLabel } = await import('../server/adminPermissions.js')
  assert.equal(adminRoleLabel({ isMain: true, permissions: ['inbox'] }), 'Owner')
  assert.equal(adminRoleLabel({ isMain: false, permissions: null }), 'Co-admin · Full access')
  assert.equal(adminRoleLabel({ isMain: false, permissions: ['users', 'inbox', 'reports', 'reviews', 'student_data'] }), 'Co-admin · Support')
  assert.equal(adminRoleLabel({ isMain: false, permissions: ['inbox', 'users'] }), 'Co-admin · Support agent')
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
  assert.deepEqual(CHECKIN_FREE_TABS, ['today', 'pay', 'chat', 'access'])
})

test('the test owner counts as main admin only when ADMIN_EMAIL is set (#1702)', async () => {
  const { isMainAdminEmail, isRealMainEmail } = await import('../server/mainAdmin.js')
  const before = process.env.ADMIN_EMAIL
  try {
    process.env.ADMIN_EMAIL = 'Owner@Example.com'
    assert.equal(isMainAdminEmail('owner@example.com'), true)
    assert.equal(isMainAdminEmail('live-owner@test.com'), true)
    assert.equal(isRealMainEmail('live-owner@test.com'), false)
    assert.equal(isMainAdminEmail('live-coadmin@test.com'), false)
    delete process.env.ADMIN_EMAIL
    assert.equal(isMainAdminEmail('live-owner@test.com'), false)
  } finally {
    if (before === undefined) delete process.env.ADMIN_EMAIL; else process.env.ADMIN_EMAIL = before
  }
})
