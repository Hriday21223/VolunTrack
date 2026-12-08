import { test } from 'node:test'
import assert from 'node:assert/strict'
import { documentType, documentKind, DOCUMENT_ACCEPT, DOCUMENT_MIME_TYPES } from '../src/lib/documentTypes.js'

test('picks the allowed type from the type or the file name (#1233)', () => {
  assert.equal(documentType('application/pdf', 'a.pdf'), 'application/pdf')
  assert.equal(documentType('', 'Hours.NUMBERS'), 'application/vnd.apple.numbers')
  assert.equal(documentType('application/zip', 'hours.numbers'), 'application/vnd.apple.numbers')
  assert.equal(documentType('', 'hours.csv'), 'text/csv')
  assert.equal(documentType('application/vnd.ms-excel', 'hours.csv'), 'application/vnd.ms-excel')
  assert.equal(documentType('image/jpg', 'x.jpg'), 'image/jpeg')
  assert.equal(documentType('text/html', 'page.html'), '')
  assert.equal(documentType('text/html', 'sneaky.pdf'), '')
  assert.equal(documentType('image/svg+xml', 'x.svg'), '')
  assert.equal(documentType('', 'run.exe'), '')
})

test('each type has a preview kind, and nothing active is allowed', () => {
  assert.equal(documentKind('application/vnd.apple.numbers'), 'sheet')
  assert.equal(documentKind('application/vnd.openxmlformats-officedocument.wordprocessingml.document'), 'word')
  assert.equal(documentKind('text/plain'), 'text')
  assert.equal(documentKind('text/html'), '')
  for (const t of DOCUMENT_MIME_TYPES) assert.ok(!/html|svg|javascript|\/xml$|\+xml$/.test(t), t)
  assert.ok(DOCUMENT_ACCEPT.includes('.numbers') && DOCUMENT_ACCEPT.includes('.docx'))
})
