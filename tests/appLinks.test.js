import { test } from 'node:test'
import assert from 'node:assert/strict'
import { appPathFromUrl } from '../src/lib/platform.js'

const SITE = 'https://volunteer-track-two.vercel.app'

test('app links: a website link opens that page in the app', () => {
  assert.equal(appPathFromUrl(`${SITE}/calendar?day=2026-12-18`, SITE), '/calendar?day=2026-12-18')
  assert.equal(appPathFromUrl(`${SITE}/verify-hours?token=ab12#top`, SITE), '/verify-hours?token=ab12#top')
  assert.equal(appPathFromUrl(`${SITE}/`, SITE), '/')
})

test('app links: the widget and shortcut links still work', () => {
  assert.equal(appPathFromUrl('voluntrack://app/log', SITE), '/log')
  assert.equal(appPathFromUrl('voluntrack://app/attendance?scan=1', SITE), '/attendance?scan=1')
  assert.equal(appPathFromUrl('voluntrack://app', SITE), '/')
})

test('app links: server pages, other sites and plain http are not opened in the app', () => {
  assert.equal(appPathFromUrl(`${SITE}/api/unsubscribe?t=x`, SITE), null)
  assert.equal(appPathFromUrl(`${SITE}/api`, SITE), null)
  assert.equal(appPathFromUrl(`${SITE}/.well-known/assetlinks.json`, SITE), null)
  assert.equal(appPathFromUrl('https://evil.example/calendar', SITE), null)
  assert.equal(appPathFromUrl('http://volunteer-track-two.vercel.app/calendar', SITE), null)
  assert.equal(appPathFromUrl('javascript:alert(1)', SITE), null)
  assert.equal(appPathFromUrl(`${SITE}/log`, undefined), null)
})
