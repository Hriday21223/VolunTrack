// The organizer's drawn signature on the certificate and service record of
// someone without an account (#1207).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { certificatePdf, serviceRecordPdf } from '../server/serviceRecordPdf.js'

// A 1×1 PNG stands in for a drawn signature.
const SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const base = { name: 'Sam Lee', title: 'Park cleanup', date: '2026-12-05', location: 'Zilker Park', organizer: 'Pat Organizer', timeIn: '09:00', timeOut: '10:30', hours: 1.5, recordId: 'esu_1' }

test('the PDFs embed the drawn signature, and still work without one', () => {
  for (const make of [certificatePdf, serviceRecordPdf]) {
    const plain = make(base)
    const signed = make({ ...base, signature: SIG })
    assert.ok(plain.subarray(0, 5).toString() === '%PDF-' && signed.subarray(0, 5).toString() === '%PDF-')
    // Images drawn on the page (the PDF "Do" operator): the signature is one more.
    const drawn = (b) => (b.toString('latin1').match(/ Do\b/g) || []).length
    assert.equal(drawn(signed), drawn(plain) + 1, 'the signature is drawn on the page')
    assert.doesNotThrow(() => make({ ...base, signature: 'not an image' }))
  }
})
