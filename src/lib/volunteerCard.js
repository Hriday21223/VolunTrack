// Printable volunteer card (#1840, part of #1805; switch `volunteer_card`):
// a wallet-sized card on a letter page, with the student's name, approved
// hours and (if they chose to show it) school exactly as their public
// portfolio shows them, and a QR code that opens that verified portfolio.
// Built on the device; nothing new is sent or stored. A real Apple/Google
// Wallet pass needs signing keys (server/wallet.js), so this is the stand-in.
import QRCode from 'qrcode'
import { getPublicPortfolio, portfolioUrl } from '@/lib/portfolio.js'
import { tr } from '@/lib/i18n.js'

export async function downloadVolunteerCard({ slug, path }) {
  const url = portfolioUrl(path)
  const p = await getPublicPortfolio(slug)
  const [{ default: jsPDF }, qr] = await Promise.all([
    import('jspdf'),
    QRCode.toDataURL(url, { margin: 1, width: 400, errorCorrectionLevel: 'M' }),
  ])
  const doc = new jsPDF({ unit: 'mm', format: 'letter' })
  // Two copies of an 85.6 × 54 mm card (ID-1, a credit card's size), with a cut line.
  const draw = (x, y) => {
    doc.setDrawColor(160)
    doc.setLineDashPattern([1, 1], 0)
    doc.roundedRect(x, y, 85.6, 54, 3, 3)
    doc.setLineDashPattern([], 0)
    doc.setFillColor(22, 101, 52)
    doc.rect(x + 0.5, y + 0.5, 84.6, 10, 'F')
    doc.setTextColor(255)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10)
    doc.text('VolunTrack', x + 4, y + 7)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7)
    doc.text(tr('Volunteer card'), x + 81, y + 7, { align: 'right' })
    doc.setTextColor(20)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(12)
    doc.text(doc.splitTextToSize(String(p?.name || ''), 46).slice(0, 2), x + 4, y + 19)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    let ty = y + 30
    if (p?.school) { doc.text(doc.splitTextToSize(String(p.school), 46).slice(0, 2), x + 4, ty); ty += 8 }
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(14)
    doc.text(tr('{n} hours', { n: p?.totalHours ?? 0 }), x + 4, ty + 4)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(6.5)
    doc.setTextColor(90)
    doc.text(tr('Verified hours only. Scan to see the record.'), x + 4, y + 50)
    doc.addImage(qr, 'PNG', x + 52, y + 15, 30, 30)
  }
  draw(20, 20)
  draw(110, 20)
  doc.setFontSize(9)
  doc.setTextColor(90)
  doc.text(tr('Cut along the dotted line. The QR code opens your portfolio, so “Get a new link” stops old cards working.'), 20, 84, { maxWidth: 175 })
  doc.save('volunteer-card.pdf')
}
