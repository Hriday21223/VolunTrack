import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fillReply } from '../src/lib/inboxDraft.js'
import { activityLabel } from '../server/adminActivity.js'

test('saved replies fill in the first name (#1236)', () => {
  assert.equal(fillReply('Hi {name}, thanks! {name}', 'maria lopez'), 'Hi Maria, thanks! Maria')
  assert.equal(fillReply('Hi {name},', 'hi'), 'Hi there,')
  assert.equal(fillReply('No name here', 'Sam'), 'No name here')
})

test('co-admin tools show in the activity log in plain words (#1236)', () => {
  assert.equal(activityLabel('POST', '/api/contact/admin/saved-replies'), 'Added a saved reply')
  assert.equal(activityLabel('DELETE', '/api/contact/admin/saved-replies/srep_1'), 'Deleted a saved reply')
  assert.equal(activityLabel('PUT', '/api/admin/desk/away'), 'Went away or came back')
  assert.equal(activityLabel('PUT', '/api/admin/desk/note'), 'Changed the handover note')
})
