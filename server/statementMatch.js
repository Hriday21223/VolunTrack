// Match a bank statement to open invoices (#1327). Pure: parse the CSV the
// admin uploads, then pair each money-in line with the open invoice it most
// likely pays, by the confirmation number the customer sent ("I've paid
// this"), the invoice number or the account ID written on the transfer, and
// the amount. Nothing here marks anything paid: the admin presses
// "Yes, it's paid" on each match.

export const MAX_CSV_CHARS = 500_000
export const MAX_ROWS = 3000

// RFC 4180-ish: quoted cells, doubled quotes, commas or semicolons or tabs.
export function parseCsv(text) {
  const src = String(text || '').replace(/^﻿/, '')
  const firstLine = src.split(/\r?\n/, 1)[0] || ''
  const counts = { ',': 0, ';': 0, '\t': 0 }
  let q = false
  for (const ch of firstLine) {
    if (ch === '"') q = !q
    else if (!q && ch in counts) counts[ch] += 1
  }
  const sep = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][1] > 0
    ? Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0]
    : ','
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i += 1 }
      else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === sep) { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1
      row.push(cell); cell = ''
      if (row.some((c) => c.trim() !== '')) rows.push(row)
      row = []
    } else cell += ch
  }
  row.push(cell)
  if (row.some((c) => c.trim() !== '')) rows.push(row)
  return rows
}

// "$1,234.50", "(20.00)", "-20", "1.234,50" → number, or null.
export function parseAmount(raw) {
  let s = String(raw ?? '').trim()
  if (!s) return null
  let neg = false
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1) }
  if (/-\s*$/.test(s) || /^-/.test(s.replace(/^[^\d-]+/, ''))) neg = true
  s = s.replace(/[^\d.,]/g, '')
  if (!s) return null
  // A comma followed by exactly two digits at the end is a decimal comma.
  if (/,\d{2}$/.test(s) && !/\.\d{2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.')
  else s = s.replace(/,/g, '')
  const n = Number(s)
  if (!Number.isFinite(n)) return null
  return neg ? -n : n
}

const H = {
  date: /^(date|posted|posting date|transaction date|value date|booking date|trans\.? date)$/i,
  amount: /^(amount|amt|transaction amount|value)$/i,
  credit: /^(credit|credits|deposit|deposits|money in|paid in|credit amount)$/i,
  debit: /^(debit|debits|withdrawal|withdrawals|money out|paid out|debit amount)$/i,
  text: /(description|memo|details|reference|narrative|payee|name|particulars|remarks|note)/i,
}

function findHeader(rows) {
  for (let i = 0; i < Math.min(rows.length, 15); i += 1) {
    const cells = rows[i].map((c) => c.trim())
    const date = cells.findIndex((c) => H.date.test(c) || /date/i.test(c))
    const amount = cells.findIndex((c) => H.amount.test(c))
    const credit = cells.findIndex((c) => H.credit.test(c))
    const debit = cells.findIndex((c) => H.debit.test(c))
    if (date >= 0 && (amount >= 0 || credit >= 0)) {
      const text = cells.map((c, j) => (H.text.test(c) ? j : -1)).filter((j) => j >= 0)
      return { at: i, date, amount, credit, debit, text }
    }
  }
  return null
}

/**
 * The money-in lines of a statement.
 * @returns {{ ok: true, lines: Array<{ line, date, amount, text }>, total }
 *          | { ok: false, error }}
 */
export function readStatement(csv) {
  const text = String(csv || '')
  if (!text.trim()) return { ok: false, error: 'The file is empty.' }
  if (text.length > MAX_CSV_CHARS) return { ok: false, error: 'That file is too big. Export a shorter date range.' }
  const rows = parseCsv(text)
  if (rows.length > MAX_ROWS + 15) return { ok: false, error: `That file has more than ${MAX_ROWS} lines. Export a shorter date range.` }
  const head = findHeader(rows)
  if (!head) return { ok: false, error: 'Couldn’t find the date and amount columns. The first rows should name them (Date, Amount or Credit, Description).' }
  const lines = []
  for (let i = head.at + 1; i < rows.length; i += 1) {
    const r = rows[i]
    let amount = null
    if (head.credit >= 0) amount = parseAmount(r[head.credit])
    if ((amount == null || amount === 0) && head.amount >= 0) amount = parseAmount(r[head.amount])
    if (amount == null || amount <= 0) continue
    const used = new Set([head.date, head.amount, head.credit, head.debit])
    const textCols = head.text.length ? head.text : r.map((_, j) => j).filter((j) => !used.has(j))
    const words = textCols.map((j) => String(r[j] || '').trim()).filter(Boolean).join(' · ')
    lines.push({ line: i + 1, date: String(r[head.date] || '').trim(), amount: Math.round(amount * 100) / 100, text: words.slice(0, 300) })
  }
  return { ok: true, lines, total: rows.length - head.at - 1 }
}

// Upper-case letters and digits only, so "inv-000017", "INV 000017" and
// "INV000017" all read the same.
export const squash = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '')

const cents = (n) => Math.round(Number(n) * 100)

/**
 * Pair statement lines with open invoices. Each invoice is used once (the
 * best-scoring line wins it); a line names at most one invoice, or a whole
 * claim batch paid together.
 * @param lines from readStatement
 * @param invoices [{ id, invoice_number, amount, claim_ref, claim_batch, batch_total,
 *                    account_code, entity_type, entity_id, entity_name, claimed }]
 */
export function matchStatement(lines, invoices) {
  const open = invoices.map((inv) => ({
    ...inv,
    num: squash(inv.invoice_number),
    ref: squash(inv.claim_ref),
    acct: squash(inv.account_code),
  }))
  const byAmount = new Map()
  for (const inv of open) {
    const k = cents(inv.amount)
    byAmount.set(k, (byAmount.get(k) || 0) + 1)
  }
  const candidates = []
  for (const line of lines) {
    const t = squash(line.text)
    const amt = cents(line.amount)
    for (const inv of open) {
      const reasons = []
      let score = 0
      if (inv.ref.length >= 4 && t.includes(inv.ref)) { reasons.push('confirmation number'); score += 6 }
      if (inv.num && t.includes(inv.num)) { reasons.push('invoice number'); score += 5 }
      if (inv.acct && t.includes(inv.acct)) { reasons.push('account ID'); score += 3 }
      const sameAmount = amt === cents(inv.amount)
      const batchAmount = inv.batch_total != null && amt === cents(inv.batch_total) && !sameAmount
      if (sameAmount || batchAmount) { reasons.push(batchAmount ? 'amount (paid together)' : 'amount'); score += 2 }
      // An amount alone counts only when exactly one open invoice has it.
      if (reasons.length === 1 && sameAmount && byAmount.get(amt) !== 1) continue
      if (!reasons.length) continue
      const textMatch = score > 2
      candidates.push({
        line,
        inv,
        score,
        reasons,
        strength: textMatch && (sameAmount || batchAmount) ? 'strong' : textMatch ? 'check-amount' : 'amount-only',
      })
    }
  }
  candidates.sort((a, b) => b.score - a.score || a.line.line - b.line.line)
  const usedLines = new Set()
  const usedInvoices = new Set()
  const matches = []
  for (const c of candidates) {
    if (usedLines.has(c.line.line) || usedInvoices.has(c.inv.id)) continue
    usedLines.add(c.line.line)
    usedInvoices.add(c.inv.id)
    // A batch paid together is claimed by its one line.
    if (c.inv.claim_batch) for (const o of open) if (o.claim_batch === c.inv.claim_batch) usedInvoices.add(o.id)
    matches.push({
      line: c.line,
      invoiceId: c.inv.id,
      invoiceNumber: c.inv.invoice_number,
      invoiceAmount: Number(c.inv.amount),
      entityType: c.inv.entity_type,
      entityId: c.inv.entity_id,
      entityName: c.inv.entity_name,
      claimed: Boolean(c.inv.claimed),
      claimRef: c.inv.claim_ref || null,
      reasons: c.reasons,
      strength: c.strength,
    })
  }
  matches.sort((a, b) => a.line.line - b.line.line)
  const unmatched = lines.filter((l) => !usedLines.has(l.line))
  return { matches, unmatched }
}
