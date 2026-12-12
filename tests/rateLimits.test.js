import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addressKey } from '../server/addressKey.js'

test('IPv6 addresses count by their /64; IPv4 as they are', () => {
  assert.equal(addressKey('2001:db8:1:2:aaaa::1'), '2001:db8:1:2::/64')
  assert.equal(addressKey('2001:0db8:0001:0002:ffff:ffff:ffff:ffff'), '2001:db8:1:2::/64')
  assert.equal(addressKey('2001:db8::1'), '2001:db8:0:0::/64')
  assert.equal(addressKey('::ffff:203.0.113.9'), '203.0.113.9')
  assert.equal(addressKey('203.0.113.9'), '203.0.113.9')
  assert.equal(addressKey('::1'), '0:0:0:0::/64')
  assert.equal(addressKey(''), 'unknown')
})

test('sign-in tries count against the account they aim at', async () => {
  process.env.JWT_SECRET ||= 'test-secret-for-rate-keys'
  const { signInKey } = await import('../server/rateKey.js')
  const { signTempToken } = await import('../server/auth.js')
  const ip = '203.0.113.9'
  // The sync PIN: a made-up email gives no new allowance.
  const a = signInKey({ ip, originalUrl: '/api/auth/sync-login', body: { pin: '12345', email: 'a@x.com' } })
  const b = signInKey({ ip, originalUrl: '/api/auth/sync-login', body: { pin: '12345', email: 'b@x.com' } })
  assert.equal(a, b)
  // A child's username and its full sign-in address share one count.
  const u1 = signInKey({ ip, originalUrl: '/api/auth/login', body: { email: 'Bob' } })
  const u2 = signInKey({ ip, originalUrl: '/api/auth/login', body: { email: 'bob@child.voluntrack.invalid' } })
  assert.equal(u1, u2)
  // A second step counts against the account its token names, whatever email is added.
  if (typeof signTempToken === 'function') {
    const t = signTempToken({ id: 'usr_1', role: 'student', email: 's@x.com' })
    assert.equal(signInKey({ ip, originalUrl: '/api/auth/totp/challenge', body: { tempToken: t, email: 'z@x.com' } }), 'acct:usr_1')
  }
  assert.equal(signInKey({ ip, originalUrl: '/api/auth/totp/challenge', body: { tempToken: 'junk' } }), `ip:${ip}`)
})
