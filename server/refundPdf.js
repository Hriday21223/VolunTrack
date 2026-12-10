import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { dirname, resolve } from 'path'
import { jsPDF } from 'jspdf'
import { lineText } from './refundPlan.js'

// The two PDFs sent when a customer confirms cancelling their plan (#1331):
// every invoice they've paid so far (one per page, stamped PAID) and the
// refund statement. English, like the app's other official PDFs.

const here = dirname(fileURLToPath(import.meta.url))
let logo = null
try { logo = `data:image/png;base64,${readFileSync(resolve(here, '../public/logo.png')).toString('base64')}` } catch { /* no logo */ }

const money = (n) => `$${Number(n || 0).toFixed(2)}`
const day = (d) => {
  if (!d) return ''
  const t = /^\d{4}-\d{2}-\d{2}$/.test(String(d)) ? new Date(`${d}T12:00:00Z`) : new Date(d)
  return Number.isNaN(t.getTime()) ? '' : t.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Chicago' })
}
const PERIOD = { monthly: 'Monthly', yearly: 'Yearly', one_time: 'One-time' }

function header(doc, title) {
  if (logo) { try { doc.addImage(logo, 'PNG', 40, 24, 36, 36) } catch { /* skip logo */ } }
  doc.setFont('helvetica', 'bold').setFontSize(20)
  doc.text('VolunTrack', logo ? 86 : 40, 50)
  doc.setFontSize(16)
  doc.text(title, 555, 50, { align: 'right' })
  doc.setDrawColor(200).line(40, 72, 555, 72)
}

function row(doc, y, label, value, bold = false) {
  doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(11)
  doc.text(label, 40, y)
  doc.text(String(value ?? ''), 555, y, { align: 'right' })
  return y + 20
}

function stamp(doc, text, color) {
  doc.setFont('helvetica', 'bold').setFontSize(18).setTextColor(...color)
  doc.text(text, 555, 100, { align: 'right' })
  doc.setTextColor(0)
}

/** Every paid invoice, one per page. → Buffer */
export function paidInvoicesPdf({ entityName, accountCode, invoices }) {
  const doc = new jsPDF({ unit: 'pt', format: 'letter' })
  invoices.forEach((inv, i) => {
    if (i > 0) doc.addPage()
    header(doc, `Invoice ${inv.invoice_number}`)
    stamp(doc, `PAID${inv.paid_at ? ` ${day(inv.paid_at)}` : ''}`, [20, 130, 70])
    doc.setFont('helvetica', 'normal').setFontSize(11)
    doc.text(`Billed to: ${entityName || ''}`, 40, 100)
    if (accountCode) doc.text(`Account ID: ${accountCode}`, 40, 116)
    let y = 150
    y = row(doc, y, 'Sent', day(inv.created_at))
    if (inv.description) y = row(doc, y, 'Description', String(inv.description).slice(0, 70))
    y = row(doc, y, 'Billing', PERIOD[inv.billing_period] || '')
    if (inv.period_start) y = row(doc, y, 'Period', `${day(inv.period_start)} – ${day(inv.period_end)}`)
    const c = inv.charges || null
    if (inv.subtotal != null && Number(inv.subtotal) !== Number(inv.amount)) y = row(doc, y, 'List price', money(inv.subtotal))
    if (inv.discount_label) y = row(doc, y, inv.discount_label.slice(0, 60), '')
    for (const f of c?.fees || []) y = row(doc, y, String(f.label || 'Fee').slice(0, 60), money(f.amount))
    if (c?.taxPercent) y = row(doc, y, `Tax (${c.taxPercent}%)`, money(c.taxAmount))
    doc.line(40, y - 8, 555, y - 8)
    y = row(doc, y + 6, 'Total paid', money(inv.amount), true)
  })
  doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(120)
  doc.text(`${invoices.length} paid invoice${invoices.length === 1 ? '' : 's'} for ${entityName || ''}`, 40, 760)
  return Buffer.from(doc.output('arraybuffer'))
}

/** The refund statement. → Buffer */
export function refundStatementPdf({ refundNumber, entityName, accountCode, cancelOn, confirmedAt, lines, total }) {
  const doc = new jsPDF({ unit: 'pt', format: 'letter' })
  header(doc, `Refund ${refundNumber}`)
  stamp(doc, 'REFUND', [30, 90, 170])
  doc.setFont('helvetica', 'normal').setFontSize(11)
  doc.text(`For: ${entityName || ''}`, 40, 100)
  if (accountCode) doc.text(`Account ID: ${accountCode}`, 40, 116)
  let y = 150
  y = row(doc, y, 'Cancellation asked for', day(cancelOn))
  if (confirmedAt) y = row(doc, y, 'Cancellation confirmed', day(confirmedAt))
  y += 10
  doc.setFont('helvetica', 'bold').setFontSize(12).text('How it was worked out', 40, y)
  y += 20
  doc.setFont('helvetica', 'normal').setFontSize(10)
  for (const l of lines) {
    for (const part of doc.splitTextToSize(lineText(l), 515)) { doc.text(part, 40, y); y += 15 }
    if (l.fees > 0) { doc.setTextColor(110).text(`   Sign-up and other fees, not refundable: ${money(l.fees)}`, 40, y); doc.setTextColor(0); y += 15 }
    y += 4
  }
  doc.line(40, y, 555, y)
  y = row(doc, y + 20, 'Refund total', money(total), true)
  y += 10
  doc.setFont('helvetica', 'normal').setFontSize(10)
  const note = 'The month in which the cancellation was asked for counts as used. A paid period that had not started comes back in full. The sign-up fee is not refundable. The refund goes back the same way you paid. Please allow 24–48 hours for it to be sent; your bank may take a few more days to show it.'
  for (const part of doc.splitTextToSize(note, 515)) { doc.text(part, 40, y); y += 14 }
  doc.setFontSize(9).setTextColor(120)
  doc.text('Refund policy: volunteer-track-two.vercel.app/refunds · Questions: volunteertrackinfo@gmail.com', 40, 760)
  return Buffer.from(doc.output('arraybuffer'))
}
