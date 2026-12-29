import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { fmtClock, fmtDate, fmtDateTime, fmtHours, hoursBetween } from '@/utils/date.js'
import { csvCell } from '@/lib/csv.js'
import { countedLogs } from '@/lib/achievements.js'
import { hourTotals } from '@/lib/hourTotals.js'
import { guestSheetRows } from '@/lib/guests.js'
import { statusLabel, countsAsApproved, HOURS_HEADINGS } from '@/lib/hoursStatus.js'

// The VolunTrack logo is fetched once and cached as a data URL so every PDF
// (service log, invoice) can stamp it in the header — keep this on every
// export, never drop it even when reworking the header layout.
let logoDataUrlPromise = null
function getLogoDataUrl() {
  if (!logoDataUrlPromise) {
    logoDataUrlPromise = fetch(`${import.meta.env.BASE_URL}logo.png`)
      .then((res) => res.blob())
      .then((blob) => new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result)
        reader.onerror = reject
        reader.readAsDataURL(blob)
      }))
      .catch(() => null)
  }
  return logoDataUrlPromise
}

const LOGO_W = 34
const LOGO_H = 30 // matches logo.png's 384x338 aspect ratio

/** Generate a printable PDF report for the user's logs. When `returnBlob` is true, returns the PDF blob instead of downloading. */
// Customers usually hand over a number that already starts with "PO", and
// prefixing that printed "PO PO-2026-0042".
export function poLabel(poNumber) {
  const value = String(poNumber || '').trim()
  return /^p\.?o\b/i.test(value) ? value : `PO ${value}`
}

// `copy`: 'student' (a download or the in-app preview) has the "schools can
// check every student's hours" footer; 'school' (sent to the school through
// the app, or the school's own packet) has a plain footer. `watermark`
// defaults to on for 'student' and off for 'school'; PdfPreview passes
// { watermark: false } to show it and { watermark: true } for its Download.
export async function exportLogsPDF({ user, logs, returnBlob, copy = 'student', watermark = copy !== 'school' }) {
  const doc = new jsPDF({ unit: 'pt', orientation: 'landscape' })
  // Rejected entries stay in the table with their status, but not in the total.
  const total = countedLogs(logs).reduce((s, l) => s + (Number(l.hours) || 0), 0)
  const logo = await getLogoDataUrl()

  // Header
  if (logo) {
    try { doc.addImage(logo, 'PNG', 40, 20, LOGO_W, LOGO_H) } catch { /* malformed data URL — skip logo, keep header text */ }
  }
  doc.setFont('helvetica', 'bold').setFontSize(20)
  doc.text('Volunteer Service Log', logo ? 40 + LOGO_W + 10 : 40, 50)
  doc.setFont('helvetica', 'normal').setFontSize(11)
  doc.setTextColor(90)
  doc.text(user?.name || 'Volunteer', 40, 70)
  const idLine = [user?.school, user?.studentIdNumber ? `ID: ${user.studentIdNumber}` : null].filter(Boolean).join('  •  ')
  if (idLine) doc.text(idLine, 40, 86)
  doc.text(`Generated ${new Date().toLocaleDateString()}`, 40, 102)
  doc.setTextColor(0)
  // Approved and waiting side by side, in boxes (#1795), so a reader sees at
  // once which hours someone confirmed.
  const totals = hourTotals(logs)
  const boxes = [
    ['Total', total, [63, 131, 68]],
    ['Approved', totals.approved, [63, 131, 68]],
    ['Waiting for approval', totals.pending, [180, 120, 20]],
    ['Not sent for approval', totals.notSent, [110, 110, 110]],
  ]
  const boxW = 108
  boxes.forEach(([label, value, color], i) => {
    const x = doc.internal.pageSize.getWidth() - 40 - boxes.length * (boxW + 8) + 8 + i * (boxW + 8)
    doc.setDrawColor(...color).setLineWidth(1)
    doc.roundedRect(x, 34, boxW, 52, 6, 6, 'S')
    doc.setFont('helvetica', 'bold').setFontSize(16).setTextColor(...color)
    doc.text(fmtHours(value), x + 10, 58)
    doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(70)
    doc.text(label, x + 10, 76)
  })
  doc.setTextColor(0).setDrawColor(0)

  // The drawn signatures are kept only on the device where they were made;
  // the server keeps just that the entry was signed. So a signed entry with
  // no drawing here says "Signed" instead of looking unsigned, and the
  // Student Signature column only appears when some entry has one.
  const SIG_COLUMN_STYLE = { cellWidth: 65 }
  const studentSigned = (l) => Boolean(l.studentSignature || l.studentSigned)
  const showStudentSig = logs.some(studentSigned)
  const head = ['Date', 'Activity', 'Category', 'Time', 'Hours', 'Status', 'Location', 'Organization', 'Org Phone', 'Org Address', 'Supervisor', 'Supervisor Email', 'Notes', 'Supervisor Signature']
  if (showStudentSig) head.push('Student Signature')
  const SUP_COL = 13
  const STU_COL = 14
  const signedText = (image, signed) => (!image && signed ? 'Signed' : '')

  autoTable(doc, {
    startY: 120,
    head: [head],
    body: logs.map((l) => {
      const row = [
        fmtDate(l.date),
        l.activity || '',
        l.category || '',
        l.startTime && l.endTime ? `${l.startTime}–${l.endTime}` : '',
        fmtHours(Number(l.hours) || 0),
        STATUS_TEXT[logStatus(l)],
        l.location || '',
        l.orgName || '',
        l.orgPhone || '',
        l.orgAddress || '',
        l.supervisorName || '',
        l.supervisorEmail || '',
        l.notes || '',
        // A drawing is added by didDrawCell below (autoTable can't take an
        // image as cell content); text only when there's no drawing here.
        signedText(l.supervisorSignature, l.supervisorSignedInPerson),
      ]
      if (showStudentSig) row.push(signedText(l.studentSignature, studentSigned(l)))
      return row
    }),
    // Larger than before (#1795): readable when printed.
    headStyles: { fillColor: [63, 131, 68], fontSize: 9.5 },
    styles: { fontSize: 9, cellPadding: 4, minCellHeight: 28, overflow: 'linebreak' },
    alternateRowStyles: { fillColor: [241, 248, 241] },
    columnStyles: showStudentSig ? { [SUP_COL]: SIG_COLUMN_STYLE, [STU_COL]: SIG_COLUMN_STYLE } : { [SUP_COL]: SIG_COLUMN_STYLE },
    // Leave room at the bottom of every page for the footer note.
    margin: { bottom: 56 },
    didDrawCell: (data) => {
      if (data.section !== 'body' || (data.column.index !== SUP_COL && data.column.index !== STU_COL)) return
      const log = logs[data.row.index]
      const sig = data.column.index === SUP_COL ? log?.supervisorSignature : log?.studentSignature
      if (!sig) return
      try {
        const h = data.cell.height - 8
        const w = h * (400 / 150) // matches SignaturePad's fixed export aspect ratio
        doc.addImage(sig, 'PNG', data.cell.x + 4, data.cell.y + 4, Math.min(w, data.cell.width - 8), h)
      } catch {
        // best-effort — a malformed data URL just leaves the cell blank
      }
    },
  })

  // On every page: who made this report and what "Approved" means, so an
  // adviser handed one knows which hours someone else confirmed.
  const pages = doc.getNumberOfPages()
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()
  const footer = copy === 'school' ? SCHOOL_COPY_FOOTER : REPORT_FOOTER
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i)
    if (watermark) drawWatermark(doc)
    doc.setFont('helvetica', 'normal').setFontSize(9)
    doc.setTextColor(110)
    // Leave room on the right for the page number.
    doc.text(doc.splitTextToSize(footer, pageW - 80 - 90), 40, pageH - 40)
    doc.text(`Page ${i} of ${pages}`, pageW - 40, pageH - 36, { align: 'right' })
  }
  doc.setTextColor(0)

  if (returnBlob) {
    return doc.output('blob')
  }
  doc.save('volunteer-log.pdf')
}

// The faint diagonal "VolunTrack" across the middle of the current page.
// On every PDF we hand out (student hours downloads, school hours and
// graduation reports, invoices, sign-in sheets), but not on résumés,
// certificates or the clean copy a student sends to their school.
function drawWatermark(doc) {
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()
  const angle = 30
  const rad = (angle * Math.PI) / 180
  doc.saveGraphicsState()
  doc.setGState(new doc.GState({ opacity: 0.14 }))
  // As big as fits: the slanted word spans 80% of the page width, at most 110pt.
  doc.setFont('helvetica', 'bold').setFontSize(100)
  const widthAt100 = doc.getTextWidth('VolunTrack')
  const size = Math.min(110, Math.floor((100 * pageW * 0.8) / (widthAt100 * Math.cos(rad))))
  doc.setFontSize(size)
  doc.setTextColor(63, 131, 68)
  // jsPDF rotates around the text's start point, so work out where the
  // start goes for the middle of the word to land on the page's centre.
  const w = doc.getTextWidth('VolunTrack')
  const c = size * 0.35 // about half the letters' height, to centre it across too
  doc.text('VolunTrack', pageW / 2 - (w / 2) * Math.cos(rad) + c * Math.sin(rad), pageH / 2 + (w / 2) * Math.sin(rad) + c * Math.cos(rad), { angle })
  doc.restoreGraphicsState()
  doc.setTextColor(0)
}

// Every page, for the PDFs that don't already loop over their pages.
function watermarkAllPages(doc) {
  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i)
    drawWatermark(doc)
  }
}

const logStatus = (l) => {
  const s = l.verificationStatus || l.verification_status
  if (s === 'approved' || s === 'rejected' || s === 'pending') return s
  return 'none'
}
const STATUS_TEXT = { approved: 'Approved', rejected: 'Rejected', pending: 'Waiting', none: 'Self-reported' }
const SCHOOL_COPY_FOOTER = 'Sent to the school through VolunTrack. Hours marked Approved were confirmed by a supervisor or organizer; the rest are self-reported.'
const REPORT_FOOTER = 'Prepared by the student. Hours marked Approved were confirmed by a supervisor or organizer; the rest are self-reported. '
  + 'Schools can see and check every student’s hours in one place with VolunTrack for schools.'

const BILLING_PERIOD_LABELS = { monthly: '/ month', yearly: '/ year', one_time: 'one-time' }

// Draws one invoice on the current page of `doc`. `stamp` is an optional
// coloured word beside INVOICE: { text, color: [r, g, b] }.
function drawInvoice(doc, logo, { stamp, invoiceNumber, poNumber, entityName, accountCode, amount, subtotal, discountLabel, billingPeriod, description, dueDate, createdAt, charges }) {
  if (logo) {
    try { doc.addImage(logo, 'PNG', 40, 20, LOGO_W, LOGO_H) } catch { /* malformed data URL — skip logo, keep header text */ }
  }
  doc.setFont('helvetica', 'bold').setFontSize(20)
  doc.text('VolunTrack', logo ? 40 + LOGO_W + 10 : 40, 50)
  doc.setFont('helvetica', 'normal').setFontSize(11)
  doc.setTextColor(90)
  doc.text('INVOICE', 40, 70)
  if (stamp) {
    // The invoice's status as of the moment it's drawn (#970): NOT PAID YET,
    // PAID on <date>, VOID, or PREVIEW - NOT SENT.
    doc.setFont('helvetica', 'bold').setFontSize(13).setTextColor(...stamp.color)
    doc.text(stamp.text, 100, 70)
    if (stamp.detail) {
      const x = 100 + doc.getTextWidth(stamp.text) + 6
      doc.setFont('helvetica', 'normal').setFontSize(10)
      doc.text(stamp.detail, x, 70)
    }
    doc.setFont('helvetica', 'normal').setFontSize(11)
  }
  doc.setTextColor(0)

  doc.setFont('helvetica', 'bold').setFontSize(13)
  doc.text(invoiceNumber, 400, 50, { align: 'left' })
  doc.setFont('helvetica', 'normal').setFontSize(10)
  doc.setTextColor(90)
  doc.text(`Issued ${createdAt ? new Date(createdAt).toLocaleDateString() : new Date().toLocaleDateString()}`, 400, 66)
  if (dueDate) doc.text(`Due ${fmtDate(String(dueDate).slice(0, 10))}`, 400, 80)
  if (poNumber) doc.text(poLabel(poNumber), 400, dueDate ? 94 : 80)
  doc.setTextColor(0)

  doc.setFont('helvetica', 'bold').setFontSize(12)
  doc.text('Bill to', 40, 110)
  doc.setFont('helvetica', 'normal').setFontSize(11)
  doc.text(entityName || '', 40, 126)
  if (accountCode) {
    doc.setFontSize(10).setTextColor(90)
    doc.text(`Account ID: ${accountCode}`, 40, 140)
    doc.setFontSize(11).setTextColor(0)
  }

  const periodLabel = BILLING_PERIOD_LABELS[billingPeriod] || ''
  // A discounted invoice has to show its own arithmetic: list price, what came
  // off, and what is owed. Without a discount the table stays the single line
  // it has always been.
  // Fee lines and tax (#968) come after the price; the discount is on the
  // price alone, so it's measured against priceTotal, not the total owed.
  const priceTotal = charges ? Number(charges.priceTotal) : Number(amount)
  const discounted = Boolean(discountLabel) && Number(subtotal) > priceTotal
  const listPrice = discounted ? Number(subtotal) : priceTotal
  const body = [[description || 'VolunTrack subscription', `$${listPrice.toFixed(2)}${periodLabel ? ' ' + periodLabel : ''}`]]
  if (discounted) {
    body.push([discountLabel, `-$${(Number(subtotal) - priceTotal).toFixed(2)}`])
  }
  for (const f of charges?.fees || []) body.push([f.label, `$${Number(f.amount).toFixed(2)}`])
  if (charges?.taxPercent) body.push([`Tax (${Number(charges.taxPercent)}%)`, `$${Number(charges.taxAmount).toFixed(2)}`])
  autoTable(doc, {
    startY: accountCode ? 164 : 150,
    head: [['Description', 'Amount']],
    body,
    headStyles: { fillColor: [63, 131, 68] },
    styles: { fontSize: 10, cellPadding: 8 },
    columnStyles: { 1: { halign: 'right' } },
  })

  const finalY = doc.lastAutoTable.finalY + 24
  doc.setFont('helvetica', 'bold').setFontSize(12)
  doc.text(`Total: $${Number(amount).toFixed(2)}${periodLabel ? ' ' + periodLabel : ''}`, 400, finalY, { align: 'left' })
}

/** Generate a PDF for a single invoice. When `returnBlob` is true, returns the PDF blob instead of downloading. */
export async function generateInvoicePDF({ preview = false, returnBlob = false, watermark = true, ...invoice }) {
  const doc = new jsPDF({ unit: 'pt', orientation: 'portrait' })
  const logo = await getLogoDataUrl()
  // The admin's look before sending (#942): it must not pass for a real invoice.
  drawInvoice(doc, logo, { ...invoice, stamp: preview ? { text: 'PREVIEW - NOT SENT', color: [190, 40, 40] } : statusStamp(invoice) })
  if (watermark) watermarkAllPages(doc)
  if (returnBlob) return doc.output('blob')
  doc.save(`${invoice.invoiceNumber}.pdf`)
}

const INVOICE_STATUS_STAMPS = {
  paid: { text: 'PAID', color: [46, 125, 50] },
  void: { text: 'VOID', color: [190, 40, 40] },
  sent: { text: 'NOT PAID YET', color: [180, 110, 0] },
}

// The status line for an invoice row (#970). The PDF is drawn when it's opened,
// so it always shows the status VolunTrack has now: after the payment is
// recorded, the same invoice opens as PAID. Null when there's no status.
function statusStamp({ status, paidAt, dueDate }) {
  const base = INVOICE_STATUS_STAMPS[status]
  if (!base) return null
  const day = (d) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  if (status === 'paid' && paidAt) return { ...base, detail: `on ${day(paidAt)}` }
  if (status === 'sent' && dueDate) return { ...base, detail: `· due ${fmtDate(String(dueDate).slice(0, 10))}` }
  return base
}

/** Every invoice in one PDF, one per page, each marked with its status (#944). Returns a blob. */
export async function generateInvoicesPDFBlob(invoices, { watermark = true } = {}) {
  const doc = new jsPDF({ unit: 'pt', orientation: 'portrait' })
  const logo = await getLogoDataUrl()
  invoices.forEach((invoice, i) => {
    if (i > 0) doc.addPage()
    drawInvoice(doc, logo, { ...invoice, stamp: statusStamp(invoice) })
  })
  if (watermark) watermarkAllPages(doc)
  return doc.output('blob')
}

/** Build a CSV string from the user's logs. */
export function exportLogsCSV(logs) {
  const rows = [
    ['Date', 'Activity', 'Category', 'Hours', 'Start', 'End', 'Location', 'Organization', 'Org Address', 'Org Phone', 'Supervisor', 'Signed', 'Verified', 'Notes', 'Reflection'],
    ...logs.map((l) => [
      l.date || '',
      l.activity || '',
      l.category || '',
      l.hours ?? '',
      l.startTime || '',
      l.endTime || '',
      l.location || '',
      l.orgName || '',
      l.orgAddress || '',
      l.orgPhone || '',
      l.supervisorName || '',
      l.supervisorSignature ? 'yes' : 'no',
      l.verified ? 'yes' : 'no',
      (l.notes || '').replaceAll(/\n/g, ' '),
      (l.reflection || '').replaceAll(/\n/g, ' '),
    ]),
  ]
  return rows.map((r) => r.map(csvCell).join(',')).join('\n')
}

/** Printable certificate — opens the browser print dialog. */
// `certificate` is the school's certificates settings (server/requirements.js):
// a student whose school named a signer gets that signature, not VolunTrack's.
export function printCertificate({ user, totalHours, goalReached, certificate, award = null }) {
  const w = window.open('', '_blank', 'width=820,height=1000')
  if (!w) return
  const name = user?.name || 'Volunteer'
  const school = user?.school || ''
  const style = certificate?.signStyle || 'typed'
  const signer = certificate?.signerName?.trim()
  const ownSigner = Boolean(signer) || style !== 'typed'
  const signerName = signer || (ownSigner ? school : VOLUNTRACK_SIGNER)
  const signerTitle = ownSigner ? (certificate.signerTitle?.trim() || 'Adviser') : 'VolunTrack'
  // VolunTrack signs every student certificate (the owner's choice, Nov 27):
  // beside the school's signer when it has one, or on its own.
  const voluntrackSig = ownSigner ? signatureBlock({ name: VOLUNTRACK_SIGNER, title: 'VolunTrack', style: 'typed' }) : ''
  const issuedDate = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
  w.document.write(`
    <html><head><title>Certificate of Service</title>
    <style>
      body { font-family: 'Plus Jakarta Sans', Inter, sans-serif; background:#f1f8f1;
             margin:0; padding:40px; display:flex; align-items:center; justify-content:center; min-height:100vh; }
      .frame { background:white; border:8px double #3f8344; padding:48px 64px; max-width:720px; text-align:center; }
      h1 { color:#27542d; font-size:36px; margin:0 0 8px; letter-spacing:1px; }
      .sub { color:#6c502d; font-size:14px; letter-spacing:2px; text-transform:uppercase; }
      .name { font-size:42px; color:#214327; margin:24px 0 8px; font-weight:700; }
      .body { color:#3a3024; font-size:15px; line-height:1.6; margin-top:16px; }
      .hours { font-size:28px; color:#3f8344; margin:24px 0; font-weight:700; }
      .sig { margin-top:48px; display:flex; justify-content:space-between; align-items:flex-end; color:#6c502d; font-size:13px; }
      .sig div { text-align:center; }
      .sig-value { margin-bottom:6px; white-space:nowrap; }
      .sig-line { border-top:1px solid #6c502d; padding-top:6px; width:200px; }
      .sig.three { gap:16px; }
      .sig.three .sig-line { width:170px; }
      .signature { font-family:'Brush Script MT','Segoe Script',cursive; font-size:20px; color:#214327; }
      .sig-img { display:block; height:48px; width:auto; margin:0 auto 2px; }
      .sig-blank { height:42px; }
    </style></head>
    <body>
      <div class="frame">
        <img src="${window.location.origin}${import.meta.env.BASE_URL}logo.png" alt="VolunTrack" style="width:64px;height:auto;margin:0 auto 12px;display:block;" />
        <div class="sub">Certificate of Service</div>
        <h1>VolunTrack</h1>
        <div class="body">This certifies that</div>
        <div class="name">${escapeHtml(name)}</div>
        ${school ? `<div class="body">${escapeHtml(school)}</div>` : ''}
        <div class="body">has generously contributed</div>
        <div class="hours">${hoursWords(totalHours)} of volunteer service</div>
        <div class="body">
          ${award ? `and has reached the <strong>${escapeHtml(award)}</strong> award level.` : goalReached
            ? 'and has reached their service goal — a true community hero.'
            : 'in service of their community.'}
        </div>
        <div class="sig${voluntrackSig ? ' three' : ''}">
          <div>
            <div class="sig-value">${escapeHtml(issuedDate)}</div>
            <div class="sig-line">Date</div>
          </div>
          ${signatureBlock({ name: signerName, title: signerTitle, style, image: certificate?.signatureImage })}
          ${voluntrackSig}
        </div>
      </div>
      <script>window.onload=()=>window.print();</script>
    </body></html>
  `)
  w.document.close()
}

// One certificate per page for every student who met the school's requirement
// (#541), signed by the school, for an awards night. Same look as
// printCertificate; opens the print dialog (save as PDF from there).
// `certificate` is the school's certificates settings (server/requirements.js);
// each blank field keeps the original wording.
export function printSchoolCertificates({ schoolName, students, certificate }) {
  const w = window.open('', '_blank', 'width=820,height=1000')
  if (!w) return false
  const issuedDate = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
  const logo = `${window.location.origin}${import.meta.env.BASE_URL}logo.png`
  const heading = certificate?.title?.trim() || schoolName || 'VolunTrack'
  const signerName = certificate?.signerName?.trim() || schoolName || ''
  const signerTitle = certificate?.signerTitle?.trim() || 'Adviser'
  const note = certificate?.note?.trim() || 'Thank you for serving your community.'
  const pages = students.map((s) => `
      <section class="page"><div class="frame">
        <img src="${logo}" alt="" style="width:64px;height:auto;margin:0 auto 12px;display:block;" />
        <div class="sub">Certificate of Service</div>
        <h1>${escapeHtml(heading)}</h1>
        <div class="body">This certifies that</div>
        <div class="name">${escapeHtml(s.name || 'Student')}</div>
        <div class="body">has completed</div>
        <div class="hours">${hoursWords(s.hours)} of volunteer service</div>
        <div class="body">meeting the ${escapeHtml(String(s.target))}-hour service requirement${s.award ? ` and reaching the <strong>${escapeHtml(s.award)}</strong> award level` : ''}. ${escapeHtml(note)}</div>
        <div class="sig">
          <div><div class="sig-value">${escapeHtml(issuedDate)}</div><div class="sig-line">Date</div></div>
          ${signatureBlock({ name: signerName, title: signerTitle, style: certificate?.signStyle || 'typed', image: certificate?.signatureImage })}
        </div>
      </div></section>`).join('')
  w.document.write(`
    <html><head><title>Certificates of Service</title>
    <style>
      @page { size: letter landscape; margin: 0.4in; }
      body { font-family: 'Plus Jakarta Sans', Inter, sans-serif; margin:0; }
      .page { display:flex; align-items:center; justify-content:center; min-height:calc(100vh - 0.1in); page-break-after: always; break-after: page; }
      .page:last-child { page-break-after: auto; break-after: auto; }
      .frame { background:white; border:8px double #3f8344; padding:40px 64px; max-width:760px; width:100%; text-align:center; }
      h1 { color:#27542d; font-size:30px; margin:0 0 8px; letter-spacing:1px; }
      .sub { color:#6c502d; font-size:14px; letter-spacing:2px; text-transform:uppercase; }
      .name { font-size:40px; color:#214327; margin:20px 0 8px; font-weight:700; }
      .body { color:#3a3024; font-size:15px; line-height:1.6; margin-top:12px; }
      .hours { font-size:26px; color:#3f8344; margin:18px 0; font-weight:700; }
      .sig { margin-top:40px; display:flex; justify-content:space-between; align-items:flex-end; color:#6c502d; font-size:13px; }
      .sig div { text-align:center; }
      .sig-value { margin-bottom:6px; white-space:nowrap; }
      .sig-line { border-top:1px solid #6c502d; padding-top:6px; width:220px; }
      .signature { font-family:'Brush Script MT','Segoe Script',cursive; font-size:20px; color:#214327; }
      .sig-img { display:block; height:48px; width:auto; margin:0 auto 2px; }
      .sig-blank { height:42px; }
    </style></head>
    <body>${pages}<script>window.onload=()=>window.print();</script></body></html>
  `)
  w.document.close()
  return true
}

// "42.5 hours" / "1 hour" — for certificates, where "42.50h" reads oddly.
function hoursWords(h) {
  const n = Math.round((Number(h) || 0) * 100) / 100
  return `${n.toLocaleString('en-US')} hour${n === 1 ? '' : 's'}`
}

// The signer's half of a certificate's signature row, per the school's
// certificates settings: a typed name, a drawn signature, or a blank line to
// sign by hand. Drawn and blank print the name and title under the line.
const VOLUNTRACK_SIGNER = 'VolunTrack Org'

function signatureBlock({ name, title, style, image }) {
  const caption = escapeHtml([style === 'typed' ? '' : name, title].filter(Boolean).join(', '))
  if (style === 'drawn' && /^data:image\/png;base64,/.test(image || '')) {
    return `<div><img class="sig-img" src="${image}" alt="" /><div class="sig-line">${caption}</div></div>`
  }
  if (style === 'blank') return `<div><div class="sig-value sig-blank">&nbsp;</div><div class="sig-line">${caption}</div></div>`
  return `<div><div class="sig-value signature">${escapeHtml(name)}</div><div class="sig-line">${escapeHtml(title)}</div></div>`
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]))
}

/* ---------- Bulk school/organization hour reports (#142) ---------- */

// signedHow codes from the school hours report (server/routes/school.js).
const SIGNED_HOW_LABELS = {
  organizer: 'Signed by task organizer in VolunTrack',
  in_person: 'Signed in person',
  student_link: 'Link sent by student',
  emailed: 'Emailed by VolunTrack',
}

// Sign-off checks (#1780, server/signoffChecks.js FLAG_TEXT).
const SIGNOFF_FLAG_LABELS = {
  same_network: 'Signed from the student’s network',
  signed_fast: 'Signed within 2 minutes',
  student_name: 'Signed with the student’s name',
}

/**
 * Detail CSV — one row per log, for spreadsheets. Uses the same csvCell
 * escaping as exportLogsCSV so a comma in an activity name can't shift
 * columns.
 */
export function schoolHoursCSV(logs) {
  const rows = [
    ['School', 'Student', 'Email', 'Grade', 'Date', 'Activity', 'Category', 'Hours', 'Status', 'Counts as approved', 'Signed how', 'Sign-off checks', 'Organization', 'Supervisor', 'Location', 'Notes'],
    ...logs.map((l) => [
      l.schoolName || '',
      l.studentName || '',
      l.studentEmail || '',
      l.grade || '',
      l.date || '',
      l.activity || '',
      l.category || '',
      l.hours ?? '',
      // Anything not decided yet reads "Not yet approved", never just "Pending" (#1797).
      statusLabel(l.verificationStatus),
      countsAsApproved(l.verificationStatus),
      SIGNED_HOW_LABELS[l.signedHow] || '',
      (l.signoffFlags || []).map((f) => SIGNOFF_FLAG_LABELS[f]).filter(Boolean).join('; '),
      l.orgName || '',
      l.supervisorName || '',
      l.location || '',
      String(l.notes || '').replaceAll('\n', ' '),
    ]),
  ]
  return rows.map((r) => r.map(csvCell).join(',')).join('\n')
}

/** Summary CSV — one row per student. */
export function schoolSummaryCSV(students) {
  const rows = [
    ['School', 'Student', 'Email', 'Grade', 'Logs', HOURS_HEADINGS.approved, HOURS_HEADINGS.pending, HOURS_HEADINGS.rejected, HOURS_HEADINGS.all],
    ...students.map((s) => [
      s.schoolName || '', s.name || '', s.email || '', s.grade || '',
      s.logCount ?? 0, s.approvedHours ?? 0, s.pendingHours ?? 0, s.rejectedHours ?? 0, s.totalHours ?? 0,
    ]),
  ]
  return rows.map((r) => r.map(csvCell).join(',')).join('\n')
}

/**
 * Per-student summary PDF — the version handed to an administrator, so it
 * leads with the totals and keeps approved and pending in separate columns
 * rather than presenting one blended number.
 */
export async function schoolHoursPDF({ title, range, students, totals, returnBlob, watermark = true, sample = false }) {
  const doc = new jsPDF({ unit: 'pt', orientation: 'landscape' })
  const logo = await getLogoDataUrl()
  if (logo) {
    try { doc.addImage(logo, 'PNG', 40, 28, LOGO_W, LOGO_H) } catch { /* logo optional */ }
  }

  doc.setFontSize(16)
  doc.text(title || 'Volunteer hours report', logo ? 84 : 40, 48)
  doc.setFontSize(10)
  doc.setTextColor(90)
  doc.text(
    `${fmtDate(range.from)} — ${fmtDate(range.to)}${range.approvedOnly ? '  ·  approved hours only' : ''}`,
    logo ? 84 : 40, 64,
  )
  doc.text(
    `${totals.students} ${totals.students === 1 ? 'student' : 'students'}  ·  ${totals.logs} ${totals.logs === 1 ? 'entry' : 'entries'}  ·  ${fmtHours(totals.approvedHours)} approved  ·  ${fmtHours(totals.pendingHours)} not yet approved (not final)${totals.rejectedHours ? `  ·  ${fmtHours(totals.rejectedHours)} rejected (not counted)` : ''}`,
    logo ? 84 : 40, 78,
  )
  // The sample on /for-schools (#1792): made-up students, said on the page.
  if (sample) {
    doc.setTextColor(185, 28, 28)
    doc.setFontSize(11)
    doc.text('SAMPLE REPORT - made-up students and hours, not real data', doc.internal.pageSize.getWidth() - 40, 48, { align: 'right' })
  }
  doc.setTextColor(0)

  autoTable(doc, {
    startY: 96,
    head: [['School', 'Student', 'Grade', 'Entries', 'Approved', 'Not yet approved', 'All logged', 'Rejected']],
    body: students.map((s) => [
      s.schoolName || '',
      s.name || '',
      s.grade || '',
      String(s.logCount ?? 0),
      fmtHours(s.approvedHours),
      fmtHours(s.pendingHours),
      fmtHours(s.totalHours),
      fmtHours(s.rejectedHours),
    ]),
    styles: { fontSize: 9, cellPadding: 4 },
    headStyles: { fillColor: [63, 131, 68] },
    foot: [[
      'Total', '', '', String(totals.logs),
      fmtHours(totals.approvedHours), fmtHours(totals.pendingHours),
      fmtHours(totals.totalHours), fmtHours(totals.rejectedHours),
    ]],
    footStyles: { fillColor: [240, 240, 240], textColor: 20, fontStyle: 'bold' },
  })

  const filename = sample ? 'voluntrack-sample-hours-report.pdf' : `voluntrack-hours-${range.from}-to-${range.to}.pdf`
  if (watermark) watermarkAllPages(doc)
  if (returnBlob) return doc.output('blob')
  doc.save(filename)
  return null
}

function graduationTitle(report) {
  const grade = report.gradeLabel || (report.grade ? `Grade ${report.grade}` : 'All grades')
  return `${report.schoolName || 'School'} — ${grade} volunteer hours report`
}

function graduationRequirementLine(report) {
  if (report.target == null) return 'No hour requirement is set for this grade.'
  const counting = report.hoursMode === 'counted' ? 'approved + not yet approved hours (your school counts both)' : 'approved hours only'
  return `Requirement: ${fmtHours(report.target)}${report.deadline ? ` by ${fmtDate(report.deadline)}` : ''}  ·  counting ${counting}`
}

/** One row per student in the grade, Missed first — the same order as the screen. */
export function graduationReportCSV(report) {
  const rows = [
    ['School', 'Student', 'Email', 'Grade', HOURS_HEADINGS.approved, HOURS_HEADINGS.pending, 'Total Counted Hours', 'Required Hours', 'Status', 'Shortfall'],
    ...report.students.map((s) => [
      report.schoolName || '', s.name || '', s.email || '', s.grade || '',
      s.approvedHours, s.pendingHours, s.countedHours,
      report.target ?? '', report.target == null ? 'No requirement' : s.met ? 'Met' : 'Missed',
      s.shortfall ?? '',
    ]),
  ]
  return rows.map((r) => r.map(csvCell).join(',')).join('\n')
}

/**
 * Graduation report PDF: who in one grade met or missed the school's hour
 * requirement, for a counselor to print or file.
 */
export async function graduationReportPDF({ report, returnBlob, watermark = true }) {
  const doc = new jsPDF({ unit: 'pt', orientation: 'portrait' })
  const logo = await getLogoDataUrl()
  if (logo) {
    try { doc.addImage(logo, 'PNG', 40, 28, LOGO_W, LOGO_H) } catch { /* logo optional */ }
  }
  const x = logo ? 84 : 40
  const pageWidth = doc.internal.pageSize.getWidth()

  doc.setFont('helvetica', 'bold').setFontSize(15)
  const titleLines = doc.splitTextToSize(graduationTitle(report), pageWidth - x - 40)
  doc.text(titleLines, x, 46)
  let y = 46 + titleLines.length * 18 + 4
  doc.setFont('helvetica', 'normal').setFontSize(10)
  doc.setTextColor(90)
  doc.text(`Generated ${fmtDateTime(report.generatedAt || new Date().toISOString())}`, x, y)
  y += 14
  doc.text(graduationRequirementLine(report), x, y)
  const { students, met, missed } = report.summary
  if (report.target != null) {
    y += 14
    doc.text(`${met} of ${students} met the ${report.target}-hour requirement  ·  ${missed} missed`, x, y)
  }
  doc.setTextColor(0)

  autoTable(doc, {
    startY: Math.max(y + 16, 100),
    head: [['Student', 'Email', 'Approved', 'Not yet approved', 'Counted', 'Required', 'Status', 'Short by']],
    body: report.students.map((s) => [
      s.name || '',
      s.email || '',
      fmtHours(s.approvedHours),
      fmtHours(s.pendingHours),
      fmtHours(s.countedHours),
      report.target != null ? fmtHours(report.target) : '—',
      report.target == null ? '—' : s.met ? 'Met' : 'Missed',
      s.shortfall ? fmtHours(s.shortfall) : '',
    ]),
    styles: { fontSize: 8.5, cellPadding: 4, overflow: 'linebreak' },
    headStyles: { fillColor: [63, 131, 68] },
    alternateRowStyles: { fillColor: [241, 248, 241] },
    didParseCell: (data) => {
      if (data.section !== 'body' || data.column.index !== 6) return
      if (data.cell.raw === 'Met') data.cell.styles.textColor = [34, 120, 60]
      if (data.cell.raw === 'Missed') data.cell.styles.textColor = [185, 40, 40]
      data.cell.styles.fontStyle = 'bold'
    },
  })

  if (watermark) watermarkAllPages(doc)
  if (returnBlob) return doc.output('blob')
  doc.save(`voluntrack-graduation-report-grade-${graduationSlug(report)}.pdf`)
  return null
}

/** Filename-safe grade, shared by the PDF and the CSV download. */
export function graduationSlug(report) {
  return String(report.grade || 'all').toLowerCase().replace(/[^a-z0-9]+/g, '-')
}

/* ---------- Printable sign-in sheet for one task ---------- */

// jsPDF's built-in Helvetica only has the Windows-1252 (WinAnsi) characters:
// plain Latin plus accents like é, ñ, ü, and the curly quotes and dashes.
// Anything else (Ł, Ş, Cyrillic, Chinese, emoji…) is written out as garbage
// glyphs rather than an error, so a name like "Łukasz" would print wrong.
const WIN_ANSI_EXTRAS = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ')
function isWinAnsi(text) {
  for (const ch of String(text)) {
    const c = ch.codePointAt(0)
    if ((c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || WIN_ANSI_EXTRAS.has(ch)) continue
    return false
  }
  return true
}

// The best plain-text version of a string Helvetica can't draw: strip the
// accents it lacks (Ş → S), drop emoji and symbols, and mark any other letter
// it can't show with "?" so the row is never silently blank.
function winAnsiFallback(text) {
  let out = ''
  for (const ch of String(text).normalize('NFC')) {
    if (isWinAnsi(ch)) { out += ch; continue }
    for (const part of ch.normalize('NFKD')) {
      if (isWinAnsi(part)) out += part
      else if (/\p{M}/u.test(part)) continue
      else if (/\p{L}|\p{N}/u.test(part)) out += '?'
      else if (/\s/u.test(part)) out += ' '
    }
  }
  return out.replace(/\s+/g, ' ').trim()
}

// In the browser, text Helvetica can't draw is drawn by the browser instead —
// on a canvas with the system's fonts, which cover every script and emoji —
// and placed in the PDF as an image, so we don't have to ship a font file.
// Returns null where there's no canvas (or it fails), and the caller falls
// back to winAnsiFallback().
const TEXT_IMAGE_SCALE = 4 // canvas pixels per PDF point: sharp when printed
function textImage(text, { size, bold = false, color = '#000000' }) {
  if (typeof document === 'undefined') return null
  try {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    const font = `${bold ? 'bold ' : ''}${size * TEXT_IMAGE_SCALE}px Helvetica, Arial, "Noto Sans", sans-serif`
    ctx.font = font
    const width = Math.ceil(ctx.measureText(text).width) + 2
    const height = Math.ceil(size * 1.35 * TEXT_IMAGE_SCALE)
    canvas.width = width
    canvas.height = height
    ctx.font = font // resizing a canvas resets its state
    ctx.fillStyle = color
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 1, height / 2)
    return { dataUrl: canvas.toDataURL('image/png'), w: width / TEXT_IMAGE_SCALE, h: height / TEXT_IMAGE_SCALE }
  } catch {
    return null
  }
}

// doc.text() for text that may hold any character; `y` is the baseline.
// Text wider than maxWidth is shrunk (image) or cut to one line (text).
function drawAnyText(doc, text, x, y, { size, bold = false, gray = 0, maxWidth } = {}) {
  const value = String(text ?? '')
  doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(gray)
  if (!isWinAnsi(value)) {
    const hex = `#${gray.toString(16).padStart(2, '0').repeat(3)}`
    const img = textImage(value, { size, bold, color: hex })
    if (img) {
      const scale = maxWidth && img.w > maxWidth ? maxWidth / img.w : 1
      try {
        doc.addImage(img.dataUrl, 'PNG', x, y - img.h * scale * 0.72, img.w * scale, img.h * scale)
        return
      } catch { /* fall through to plain text */ }
    }
  }
  const safe = isWinAnsi(value) ? value : winAnsiFallback(value)
  doc.text(maxWidth ? doc.splitTextToSize(safe, maxWidth)[0] || '' : safe, x, y)
}

const SHEET_ROW_H = 26 // tall enough to handwrite a time and sign
const SHEET_MIN_BLANK_ROWS = 5 // walk-ins
const SHEET_MARGIN_X = 40
const SHEET_MARGIN_BOTTOM = 84 // the organizer signature line + page number
const SHEET_MARGIN_TOP_CONT = 60 // continuation pages carry a one-line header

/**
 * Printable sign-in sheet for one task, for events where volunteers don't
 * have phones (QR check-in needs one). Lists the task's APPROVED volunteers
 * by name only — no email, phone or anything else goes on a paper that sits
 * on a table for anyone to read — then blank rows for walk-ins, filling the
 * last page (never fewer than five).
 *
 * Portrait: the six columns fit across a portrait page with a wide signature
 * box, and portrait fits more handwriting-height rows per page and suits a
 * clipboard. US Letter, which is what organizers print on; it still prints
 * fine scaled onto A4.
 *
 * `task` is a row from GET /api/school/public-tasks/mine (title, date, time,
 * location, signups[{ name, status, guest_count, guest_names }]).
 */
export async function generateSignInSheetPDF(task, { organizerName, returnBlob } = {}) {
  const logo = await getLogoDataUrl()
  const signups = Array.isArray(task?.signups) ? task.signups : []
  // Each volunteer is followed by their guests (#439): a named guest, or a
  // line with who brought them for the name to be written in on the day.
  const names = signups
    .filter((s) => s.status === 'approved')
    .map((s) => ({ ...s, name: String(s.name || '').trim() || 'Volunteer' }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
    .flatMap((s) => [s.name, ...guestSheetRows(s)])
  const waitlisted = signups.filter((s) => s.status === 'waitlisted').length

  // Draw once with the minimum blank rows to see where the table ends, then
  // again with as many more as fit in the rest of that page.
  const sheet = { task, names, waitlisted, organizerName, logo }
  const probe = drawSignInSheet({ ...sheet, blankRows: SHEET_MIN_BLANK_ROWS })
  const pageBottom = probe.internal.pageSize.getHeight() - SHEET_MARGIN_BOTTOM
  const room = Math.floor((pageBottom - probe.lastAutoTable.finalY - 0.5) / SHEET_ROW_H)
  const doc = drawSignInSheet({ ...sheet, blankRows: SHEET_MIN_BLANK_ROWS + Math.max(0, room) })
  watermarkAllPages(doc)

  if (returnBlob) return doc.output('blob')
  const slug = String(task?.title || '').normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 40) || 'task'
  doc.save(`sign-in-sheet-${slug}${task?.date ? `-${String(task.date).slice(0, 10)}` : ''}.pdf`)
  return null
}

function drawSignInSheet({ task, names, waitlisted, organizerName, logo, blankRows }) {
  const doc = new jsPDF({ unit: 'pt', orientation: 'portrait', format: 'letter' })
  const W = doc.internal.pageSize.getWidth()
  const H = doc.internal.pageSize.getHeight()
  const contentW = W - SHEET_MARGIN_X * 2
  const title = String(task?.title || '').trim() || 'Volunteer task'
  const day = task?.date ? fmtDate(String(task.date).slice(0, 10)) : ''

  // Header (first page)
  if (logo) {
    try { doc.addImage(logo, 'PNG', SHEET_MARGIN_X, 28, LOGO_W, LOGO_H) } catch { /* logo optional */ }
  }
  const textX = logo ? SHEET_MARGIN_X + LOGO_W + 10 : SHEET_MARGIN_X
  drawAnyText(doc, 'SIGN-IN SHEET', textX, 38, { size: 9, bold: true, gray: 90 })
  drawAnyText(doc, title, textX, 57, { size: 17, bold: true, maxWidth: W - SHEET_MARGIN_X - textX })

  let y = 86
  const when = [day, task?.time ? fmtClock(task.time) : ''].filter(Boolean).join('  ·  ')
  const details = [
    ['Date', when],
    ['Location', task?.location],
    ['Organizer', organizerName],
  ].filter(([, v]) => v && String(v).trim())
  for (const [label, value] of details) {
    doc.setFont('helvetica', 'bold').setFontSize(10).setTextColor(90)
    doc.text(`${label}:`, SHEET_MARGIN_X, y)
    drawAnyText(doc, String(value).trim(), SHEET_MARGIN_X + 62, y, { size: 10, maxWidth: contentW - 62 })
    y += 15
  }

  y += 8
  drawAnyText(doc, 'Write the time you arrive and leave, and sign.', SHEET_MARGIN_X, y, { size: 11, bold: true })
  if (waitlisted > 0) {
    doc.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(120)
    doc.text(`${waitlisted} on the waitlist, not listed`, W - SHEET_MARGIN_X, y, { align: 'right' })
  }
  doc.setTextColor(0)

  const body = [
    ...names.map((n, i) => [String(i + 1), isWinAnsi(n) ? n : winAnsiFallback(n) || '?', '', '', '', '']),
    ...Array.from({ length: blankRows }, (_, i) => [String(names.length + i + 1), '', '', '', '', '']),
  ]
  // Names Helvetica can't draw go in as images, drawn by didDrawCell.
  const nameImages = names.map((n) => (isWinAnsi(n) ? null : textImage(n, { size: 10, color: '#141414' })))

  autoTable(doc, {
    startY: y + 12,
    head: [['#', 'Volunteer name', 'Time in', 'Time out', 'Hours', 'Signature']],
    body,
    theme: 'grid',
    margin: { left: SHEET_MARGIN_X, right: SHEET_MARGIN_X, top: SHEET_MARGIN_TOP_CONT, bottom: SHEET_MARGIN_BOTTOM },
    headStyles: { fillColor: [63, 131, 68], textColor: 255, fontSize: 9.5, lineColor: [63, 131, 68], minCellHeight: 0 },
    styles: { fontSize: 10, cellPadding: 5, minCellHeight: SHEET_ROW_H, valign: 'middle', lineColor: [150, 150, 150], lineWidth: 0.6, textColor: 20, overflow: 'linebreak' },
    columnStyles: {
      0: { cellWidth: 26, halign: 'center', textColor: 120, fontSize: 8.5 },
      1: { cellWidth: 178 },
      2: { cellWidth: 64 },
      3: { cellWidth: 64 },
      4: { cellWidth: 50 },
      5: { cellWidth: 'auto' },
    },
    willDrawCell: (data) => {
      if (data.section === 'body' && data.column.index === 1 && nameImages[data.row.index]) data.cell.text = []
    },
    didDrawCell: (data) => {
      if (data.section !== 'body' || data.column.index !== 1) return
      const img = nameImages[data.row.index]
      if (!img) return
      const scale = Math.min(1, (data.cell.width - 10) / img.w)
      try {
        doc.addImage(img.dataUrl, 'PNG', data.cell.x + 5, data.cell.y + (data.cell.height - img.h * scale) / 2, img.w * scale, img.h * scale)
      } catch { /* leave the cell blank rather than fail the sheet */ }
    },
    didDrawPage: (data) => {
      if (data.pageNumber > 1) {
        drawAnyText(doc, `Sign-in sheet — ${title}${day ? ` · ${day}` : ''} (continued)`, SHEET_MARGIN_X, 40, { size: 10, bold: true, gray: 90, maxWidth: contentW })
        doc.setTextColor(0)
      }
    },
  })

  // Footer on every page: the organizer signs each page, so a loose page
  // still stands on its own.
  const pages = doc.getNumberOfPages()
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p)
    const fy = H - 50
    doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(40)
    doc.text('Organizer signature', SHEET_MARGIN_X, fy)
    doc.setDrawColor(120).setLineWidth(0.6)
    doc.line(SHEET_MARGIN_X + 100, fy + 2, SHEET_MARGIN_X + 330, fy + 2)
    doc.text('Date', SHEET_MARGIN_X + 350, fy)
    doc.line(SHEET_MARGIN_X + 378, fy + 2, W - SHEET_MARGIN_X, fy + 2)
    doc.setFontSize(7.5).setTextColor(130)
    doc.text(`Generated by VolunTrack · page ${p} of ${pages}`, W / 2, H - 26, { align: 'center' })
  }
  doc.setTextColor(0)
  return doc
}

/* ---------- End-of-year packet (#640) ---------- */

/**
 * The certificates from printSchoolCertificates, as one PDF (a page per
 * student) so they can go in a ZIP. Same wording; drawn signatures included.
 */
export async function schoolCertificatesPDF({ schoolName, students, certificate }) {
  const doc = new jsPDF({ unit: 'pt', orientation: 'landscape', format: 'letter' })
  const logo = await getLogoDataUrl()
  const W = doc.internal.pageSize.getWidth()
  const H = doc.internal.pageSize.getHeight()
  const issuedDate = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
  const heading = certificate?.title?.trim() || schoolName || 'VolunTrack'
  const signerName = certificate?.signerName?.trim() || schoolName || ''
  const signerTitle = certificate?.signerTitle?.trim() || 'Adviser'
  const note = certificate?.note?.trim() || 'Thank you for serving your community.'
  const style = certificate?.signStyle || 'typed'
  const drawn = style === 'drawn' && /^data:image\/png;base64,/.test(certificate?.signatureImage || '') ? certificate.signatureImage : null
  students.forEach((s, i) => {
    if (i > 0) doc.addPage()
    doc.setDrawColor(63, 131, 68).setLineWidth(4).rect(30, 30, W - 60, H - 60)
    doc.setLineWidth(1).rect(40, 40, W - 80, H - 80)
    if (logo) { try { doc.addImage(logo, 'PNG', W / 2 - 24, 60, 48, 42) } catch { /* optional */ } }
    doc.setFont('helvetica', 'normal').setFontSize(12).setTextColor(108, 80, 45)
    doc.text('CERTIFICATE OF SERVICE', W / 2, 125, { align: 'center' })
    doc.setFont('helvetica', 'bold').setFontSize(26).setTextColor(39, 84, 45)
    doc.text(heading, W / 2, 160, { align: 'center', maxWidth: W - 140 })
    doc.setFont('helvetica', 'normal').setFontSize(13).setTextColor(58, 48, 36)
    doc.text('This certifies that', W / 2, 200, { align: 'center' })
    doc.setFont('helvetica', 'bold').setFontSize(32).setTextColor(33, 67, 39)
    doc.text(s.name || 'Student', W / 2, 242, { align: 'center', maxWidth: W - 140 })
    doc.setFont('helvetica', 'normal').setFontSize(13).setTextColor(58, 48, 36)
    doc.text('has completed', W / 2, 272, { align: 'center' })
    doc.setFont('helvetica', 'bold').setFontSize(22).setTextColor(63, 131, 68)
    doc.text(`${hoursWords(s.hours)} of volunteer service`, W / 2, 306, { align: 'center' })
    doc.setFont('helvetica', 'normal').setFontSize(12).setTextColor(58, 48, 36)
    const line = `meeting the ${s.target}-hour service requirement${s.award ? ` and reaching the ${s.award} award level` : ''}. ${note}`
    doc.text(line, W / 2, 336, { align: 'center', maxWidth: W - 180 })
    const y = H - 110
    doc.setFontSize(11).setTextColor(108, 80, 45)
    doc.text(issuedDate, 170, y - 8, { align: 'center' })
    doc.setDrawColor(108, 80, 45).setLineWidth(0.8).line(80, y, 260, y)
    doc.text('Date', 170, y + 16, { align: 'center' })
    const sx = W - 170
    if (drawn) { try { doc.addImage(drawn, 'PNG', sx - 64, y - 52, 128, 48) } catch { /* skip */ } }
    else if (style === 'typed') { doc.setFont('times', 'italic').setFontSize(18).setTextColor(33, 67, 39).text(signerName, sx, y - 8, { align: 'center' }) }
    doc.setFont('helvetica', 'normal').setFontSize(11).setTextColor(108, 80, 45)
    doc.line(sx - 90, y, sx + 90, y)
    doc.text([style === 'typed' ? '' : signerName, signerTitle].filter(Boolean).join(', '), sx, y + 16, { align: 'center' })
  })
  return doc.output('blob')
}

// Volunteer of the month certificate (#786), same look as printCertificate.
// `month` is YYYY-MM.
export function printSpotlightCertificate({ name, schoolName, month, note }) {
  const w = window.open('', '_blank', 'width=820,height=1000')
  if (!w) return false
  const monthText = new Date(`${month}-01T00:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
  w.document.write(`
    <html><head><title>Volunteer of the Month</title>
    <style>
      body { font-family: 'Plus Jakarta Sans', Inter, sans-serif; background:#f1f8f1;
             margin:0; padding:40px; display:flex; align-items:center; justify-content:center; min-height:100vh; }
      .frame { background:white; border:8px double #3f8344; padding:48px 64px; max-width:720px; text-align:center; }
      h1 { color:#27542d; font-size:36px; margin:0 0 8px; letter-spacing:1px; }
      .sub { color:#6c502d; font-size:14px; letter-spacing:2px; text-transform:uppercase; }
      .name { font-size:42px; color:#214327; margin:24px 0 8px; font-weight:700; }
      .body { color:#3a3024; font-size:15px; line-height:1.6; margin-top:16px; }
      .note { color:#3f8344; font-size:18px; font-style:italic; margin:20px 0; }
      .sig { margin-top:48px; color:#6c502d; font-size:13px; }
    </style></head>
    <body>
      <div class="frame">
        <img src="${window.location.origin}${import.meta.env.BASE_URL}logo.png" alt="VolunTrack" style="width:64px;height:auto;margin:0 auto 12px;display:block;" />
        <div class="sub">${escapeHtml(monthText)}</div>
        <h1>Volunteer of the Month</h1>
        <div class="body">This certificate is awarded to</div>
        <div class="name">${escapeHtml(name || 'Volunteer')}</div>
        <div class="body">for outstanding volunteer service${schoolName ? ` at <strong>${escapeHtml(schoolName)}</strong>` : ''}.</div>
        ${note ? `<div class="note">“${escapeHtml(note)}”</div>` : ''}
        <div class="sig">${escapeHtml(schoolName || 'VolunTrack')}</div>
      </div>
      <script>window.onload=()=>window.print();</script>
    </body></html>
  `)
  w.document.close()
  return true
}

/**
 * A blank paper hours log to print and fill in by hand, then add back with
 * Scan a paper log (ScanPaperLog). Laid out for that reader: one entry per
 * row, the date first, then hours written as "2.5 hrs" or a time range.
 * Name and school are filled in when we have them. No watermark: it's a
 * blank form, and a mark across it would get in the way of reading it.
 * `columns` follow the student's school (paperLogColumns in
 * src/lib/paperLogForm.js); `later` lists what can't go on paper.
 */
export async function blankPaperLogPDF({ name = '', school = '', columns = null, later = [], rows = 18, returnBlob = false } = {}) {
  const head = columns?.length ? columns : ['Date', 'Activity / Place', 'Hours', 'Supervisor', 'Supervisor signature']
  // More than six columns don't fit across a portrait page.
  const wide = head.length > 6
  const doc = new jsPDF({ unit: 'pt', orientation: wide ? 'landscape' : 'portrait', format: 'letter' })
  const logo = await getLogoDataUrl()
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()
  const left = 40
  const right = pageW - 40

  if (logo) {
    try { doc.addImage(logo, 'PNG', left, 32, LOGO_W, LOGO_H) } catch { /* skip the logo */ }
  }
  doc.setFont('helvetica', 'bold').setFontSize(20)
  doc.text('Volunteer Hours Log', logo ? left + LOGO_W + 10 : left, 56)

  // Name and school lines, pre-filled when known.
  doc.setFont('helvetica', 'normal').setFontSize(11)
  const line = (label, value, x, w, y) => {
    doc.setTextColor(60)
    doc.text(label, x, y)
    const lx = x + doc.getTextWidth(label) + 6
    doc.setDrawColor(150)
    doc.line(lx, y + 3, x + w, y + 3)
    if (value) {
      doc.setTextColor(0)
      drawAnyText(doc, value, lx + 4, y, { size: 11, maxWidth: x + w - lx - 8 })
    }
  }
  line('Name:', name, left, 270, 92)
  line('School:', school, left + 290, Math.min(right - left - 290, 300), 92)
  doc.setTextColor(0)

  // Fixed widths for the columns everyone has; the rest share what's left.
  const fixed = { 'Date': 72, 'Hours': 52, 'Supervisor signature': 100, 'Your signature': 90 }
  const columnStyles = {}
  head.forEach((h, i) => { if (fixed[h]) columnStyles[i] = { cellWidth: fixed[h] } })
  autoTable(doc, {
    startY: 112,
    head: [head],
    body: Array.from({ length: wide ? Math.min(rows, 12) : rows }, () => head.map(() => '')),
    theme: 'grid',
    headStyles: { fillColor: [63, 131, 68], fontSize: head.length > 9 ? 7.5 : 9 },
    styles: { fontSize: 10, minCellHeight: 28, lineColor: [150, 150, 150], lineWidth: 0.6 },
    columnStyles,
    margin: { left, right: 40, bottom: 90 },
  })

  const end = doc.lastAutoTable.finalY
  doc.setFont('helvetica', 'bold').setFontSize(11)
  doc.text('Total hours: ____________', right, end + 24, { align: 'right' })

  // How to fill it in so Scan a paper log can read it.
  doc.setFont('helvetica', 'normal').setFontSize(8.5)
  doc.setTextColor(100)
  const tips = [
    'One entry per row. Write the date first, like 10/04/2026.',
    'Write hours like "2.5 hrs", or the times you started and finished, like 9:00-11:30.',
    'Done? In VolunTrack, open Log Hours and press Scan a paper log, then take a photo of this page.',
  ]
  if (later.length) tips.push(`Your school also needs ${later.join(', ')}. You'll add that in VolunTrack after scanning.`)
  tips.forEach((t, i) => doc.text(t, left, pageH - 62 - (tips.length - 3) * 12 + i * 12))
  doc.text('VolunTrack', right, pageH - 38, { align: 'right' })
  doc.setTextColor(0)

  if (returnBlob) return doc.output('blob')
  doc.save('blank-volunteer-hours-log.pdf')
  return null
}
