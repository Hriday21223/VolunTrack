import { useEffect, useState } from 'react'
import { Download, Eye, X } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { exportLogsPDF } from '@/lib/export.js'
import { summarizeLogs } from '@/lib/parentReports.js'
import { fmtDate, fmtHours } from '@/utils/date.js'
import { tr } from '@/lib/i18n.js'

// The family PDF button asks first (#1794): it says whose hours, which dates
// and how many entries go in, can show the PDF itself, and only downloads on
// a second tap, so a parent knows what they're handing to a school or
// scholarship office before it's saved.
export default function ReportPdfConfirm({ child, logs, from = '', to = '', approvedOnly = false, onClose }) {
  const [busy, setBusy] = useState(false)
  const [previewUrl, setPreviewUrl] = useState('')
  const [error, setError] = useState('')
  const sum = summarizeLogs(logs)
  const user = { name: child.name, email: child.username ? '' : child.email }

  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl) }, [previewUrl])
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const preview = async () => {
    setBusy(true)
    setError('')
    try {
      const blob = await exportLogsPDF({ user, logs, returnBlob: true })
      setPreviewUrl(URL.createObjectURL(blob))
    } catch {
      setError(tr('Could not make the PDF. Try again.'))
    } finally { setBusy(false) }
  }

  const download = async () => {
    setBusy(true)
    setError('')
    try {
      await exportLogsPDF({ user, logs })
      onClose()
    } catch {
      setError(tr('Could not make the PDF. Try again.'))
    } finally { setBusy(false) }
  }

  const period = from && to
    ? tr('{from} to {to}', { from: fmtDate(from), to: fmtDate(to) })
    : from ? tr('From {date}', { date: fmtDate(from) })
      : to ? tr('Up to {date}', { date: fmtDate(to) })
        : tr('All dates')

  return (
    <div className="fixed inset-0 z-50 grid place-items-center px-4 bg-black/40 animate-fade-in" onClick={onClose}>
      <Card
        padded={false}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pdf-confirm-title"
        className={`w-full ${previewUrl ? 'max-w-3xl' : 'max-w-md'} p-5 max-h-[90vh] overflow-y-auto`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3">
          <h3 id="pdf-confirm-title" className="font-display text-lg font-semibold">{tr('Download this PDF?')}</h3>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-earth-100 dark:hover:bg-[#1b2a22]" aria-label={tr('Close')}><X className="w-4 h-4" /></button>
        </div>
        <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-1.5 text-sm" data-testid="pdf-confirm-summary">
          <dt className="text-earth-500 dark:text-earth-400">{tr('Child')}</dt>
          <dd className="font-medium">{child.name}</dd>
          <dt className="text-earth-500 dark:text-earth-400">{tr('Dates')}</dt>
          <dd>{period}</dd>
          <dt className="text-earth-500 dark:text-earth-400">{tr('Entries')}</dt>
          <dd>{sum.entries}{approvedOnly && <span className="text-earth-500 dark:text-earth-400">{' '}{tr('(approved only)')}</span>}</dd>
          <dt className="text-earth-500 dark:text-earth-400">{tr('Hours')}</dt>
          <dd className="font-medium">{fmtHours(sum.total)}</dd>
        </dl>
        {sum.rejected > 0 && (
          <p className="text-xs text-earth-500 dark:text-earth-400 mt-2">{tr('Sent-back entries are listed with their status but not counted in the total.')}</p>
        )}
        {previewUrl && (
          <iframe title={tr('PDF preview')} src={previewUrl} className="w-full h-[60vh] mt-4 rounded-xl border border-earth-100 dark:border-[#1f2e25] bg-white" />
        )}
        {error && <p role="alert" className="text-sm text-red-500 mt-3">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2 mt-4">
          <button type="button" onClick={onClose} className="btn-ghost btn-sm">{tr('Cancel')}</button>
          {!previewUrl && (
            <button type="button" onClick={preview} disabled={busy || sum.entries === 0} className="btn-ghost btn-sm inline-flex items-center gap-1 disabled:opacity-40" data-no-success>
              <Eye className="w-3.5 h-3.5" />{' '}{tr('Preview')}
            </button>
          )}
          <button type="button" onClick={download} disabled={busy || sum.entries === 0} className="btn-primary btn-sm inline-flex items-center gap-1 disabled:opacity-40">
            <Download className="w-3.5 h-3.5" />{' '}{busy ? tr('Preparing…') : tr('Download PDF')}
          </button>
        </div>
      </Card>
    </div>
  )
}
