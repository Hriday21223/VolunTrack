import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCsv, parseAmount, readStatement, matchStatement, squash } from '../server/statementMatch.js'

test('csv: quotes, doubled quotes, semicolons', () => {
  assert.deepEqual(parseCsv('a,"b, c","say ""hi"""\n1,2,3'), [['a', 'b, c', 'say "hi"'], ['1', '2', '3']])
  assert.deepEqual(parseCsv('Date;Amount\r\n2026-12-01;10,50\r\n'), [['Date', 'Amount'], ['2026-12-01', '10,50']])
})

test('amounts', () => {
  assert.equal(parseAmount('$1,234.50'), 1234.5)
  assert.equal(parseAmount('(20.00)'), -20)
  assert.equal(parseAmount('-$20'), -20)
  assert.equal(parseAmount('1.234,50'), 1234.5)
  assert.equal(parseAmount(''), null)
})

test('statement: money-in lines only, credit column preferred', () => {
  const s = readStatement('Bank export\nDate,Description,Debit,Credit,Balance\n12/01/2026,FEE,5.00,,100\n12/02/2026,"TRANSFER FROM LINCOLN HS REF 88412",,"541.25",641.25\n')
  assert.equal(s.ok, true)
  assert.equal(s.lines.length, 1)
  assert.equal(s.lines[0].amount, 541.25)
  assert.match(s.lines[0].text, /88412/)
  assert.equal(readStatement('just,some,words\n1,2,3').ok, false)
  assert.equal(readStatement('').ok, false)
})

const inv = (o) => ({ claim_ref: null, claim_batch: null, batch_total: null, account_code: null, claimed: false, entity_type: 'school', entity_id: 's1', entity_name: 'Lincoln', ...o })

test('matches by confirmation number, invoice number and account ID', () => {
  const invoices = [
    inv({ id: 'a', invoice_number: 'INV-000017', amount: 100, claim_ref: 'ABC-99881', claimed: true }),
    inv({ id: 'b', invoice_number: 'INV-000018', amount: 250 }),
    inv({ id: 'c', invoice_number: 'INV-000019', amount: 75, account_code: 'VT-SCH-NFJDSK', entity_id: 's2' }),
  ]
  const lines = [
    { line: 2, date: '', amount: 100, text: 'WIRE abc 99881' },
    { line: 3, date: '', amount: 250, text: 'payment inv 000018' },
    { line: 4, date: '', amount: 70, text: 'VTSCHNFJDSK school dues' },
    { line: 5, date: '', amount: 9, text: 'coffee' },
  ]
  const { matches, unmatched } = matchStatement(lines, invoices)
  assert.deepEqual(matches.map((m) => [m.line.line, m.invoiceId, m.strength]), [[2, 'a', 'strong'], [3, 'b', 'strong'], [4, 'c', 'check-amount']])
  assert.ok(matches[0].reasons.includes('confirmation number'))
  assert.deepEqual(unmatched.map((l) => l.line), [5])
})

test('amount alone only when exactly one open invoice has it', () => {
  const invoices = [inv({ id: 'a', invoice_number: 'INV-1', amount: 90 }), inv({ id: 'b', invoice_number: 'INV-2', amount: 90 }), inv({ id: 'c', invoice_number: 'INV-3', amount: 45 })]
  const { matches } = matchStatement([{ line: 2, amount: 90, text: 'x' }, { line: 3, amount: 45, text: 'y' }], invoices)
  assert.deepEqual(matches.map((m) => [m.invoiceId, m.strength]), [['c', 'amount-only']])
})

test('one line pays a batch paid together; each invoice is used once', () => {
  const invoices = [
    inv({ id: 'a', invoice_number: 'INV-20', amount: 90, claim_ref: 'ZZ12345', claim_batch: 'b1', batch_total: 180, claimed: true }),
    inv({ id: 'b', invoice_number: 'INV-21', amount: 90, claim_ref: 'ZZ12345', claim_batch: 'b1', batch_total: 180, claimed: true }),
  ]
  const { matches, unmatched } = matchStatement([{ line: 2, amount: 180, text: 'zz12345' }, { line: 3, amount: 180, text: 'zz12345' }], invoices)
  assert.equal(matches.length, 1)
  assert.equal(matches[0].strength, 'strong')
  assert.deepEqual(unmatched.map((l) => l.line), [3])
})

test('squash', () => { assert.equal(squash('inv-000017 '), 'INV000017') })
