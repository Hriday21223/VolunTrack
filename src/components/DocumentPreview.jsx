import { useEffect, useState } from 'react'
import { Loader2, FileText } from 'lucide-react'
import { tr } from '@/lib/i18n.js'
import { documentKind } from '@/lib/documentTypes.js'
import { PdfPages } from '@/components/PdfPreview.jsx'

// A look inside a document before it's sent or when it's opened (#1233):
// pictures, PDF pages, spreadsheets (Numbers, Excel, CSV), Word and plain
// text. Spreadsheets and Word files are read in the browser (SheetJS,
// mammoth, loaded only when needed) and shown as plain text in a table or a
// page: never as HTML, so nothing in a file can run.
const MAX_ROWS = 200
const MAX_COLS = 26
const MAX_TEXT = 100_000

// A spreadsheet date (SheetJS gives it at local midnight) as the reader's
// short date, with the time only when there is one.
const dayText = (d) => (d.getHours() || d.getMinutes()
  ? d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
  : d.toLocaleDateString([], { dateStyle: 'medium' }))

function Frame({ children, height }) {
  return (
    <div className="relative rounded-xl border border-earth-200 dark:border-[#243529] bg-white text-earth-900 overflow-hidden" style={{ height }}>
      {children}
    </div>
  )
}

function Centered({ children }) {
  return <div className="absolute inset-0 grid place-items-center p-4 text-sm text-earth-600 text-center">{children}</div>
}

function ImagePreview({ blob, name }) {
  const [url, setUrl] = useState(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  if (failed) return <Centered>{tr('A preview isn’t available for this file.')}</Centered>
  return url ? <img src={url} alt={name || ''} onError={() => setFailed(true)} className="absolute inset-0 w-full h-full object-contain bg-earth-100" /> : null
}

function SheetPreview({ blob }) {
  const [book, setBook] = useState(null)
  const [sheet, setSheet] = useState(0)
  const [error, setError] = useState('')
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const XLSX = await import('xlsx')
      // cellDates: dates come back as the day the file says (read as serial
      // numbers, Numbers files land a few years off).
      const wb = XLSX.read(new Uint8Array(await blob.arrayBuffer()), { type: 'array', dense: true, cellHTML: false, cellDates: true, sheetRows: MAX_ROWS + 1 })
      const sheets = wb.SheetNames.map((n) => {
        const opts = { header: 1, defval: '', blankrows: false }
        const shown = XLSX.utils.sheet_to_json(wb.Sheets[n], { ...opts, raw: false })
        const raw = XLSX.utils.sheet_to_json(wb.Sheets[n], { ...opts, raw: true })
        return { name: n, rows: shown.map((r, i) => r.map((v, j) => (raw[i]?.[j] instanceof Date ? dayText(raw[i][j]) : v))) }
      })
      if (!cancelled) setBook(sheets)
    })().catch(() => { if (!cancelled) setError(tr('A preview isn’t available for this file.')) })
    return () => { cancelled = true }
  }, [blob])
  if (error) return <Centered>{error}</Centered>
  if (!book) return <Centered><Loader2 className="w-5 h-5 animate-spin" aria-label={tr('Loading…')} /></Centered>
  const cur = book[sheet] || { rows: [] }
  const rows = cur.rows.slice(0, MAX_ROWS)
  // Up to the last column with something in it (Numbers tables come with
  // empty columns on the right).
  const used = (r) => { for (let j = r.length - 1; j >= 0; j -= 1) if (String(r[j] ?? '').trim()) return j + 1; return 0 }
  const cols = Math.min(MAX_COLS, rows.reduce((n, r) => Math.max(n, used(r)), 0))
  return (
    <div className="absolute inset-0 flex flex-col">
      {book.length > 1 && (
        <div className="flex gap-1 p-2 border-b border-earth-200 overflow-x-auto shrink-0" role="tablist">
          {book.map((s, i) => (
            <button key={s.name + i} type="button" role="tab" aria-selected={i === sheet} onClick={() => setSheet(i)} className={`px-2 py-1 rounded-lg text-xs whitespace-nowrap ${i === sheet ? 'bg-brand-600 text-white' : 'bg-earth-100 text-earth-700'}`}>
              {s.name}
            </button>
          ))}
        </div>
      )}
      <div className="overflow-auto flex-1">
        {rows.length === 0 ? (
          <p className="p-4 text-sm text-earth-600">{tr('This sheet is empty.')}</p>
        ) : (
          <table className="text-xs border-collapse min-w-full" data-testid="sheet-preview">
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className={i === 0 ? 'bg-earth-100 font-semibold' : ''}>
                  {Array.from({ length: cols }, (_, j) => (
                    <td key={j} className="border border-earth-200 px-2 py-1 whitespace-nowrap max-w-[16rem] truncate">{String(r[j] ?? '')}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {cur.rows.length > MAX_ROWS && <p className="p-2 text-xs text-earth-500">{tr('Showing the first {n} rows.', { n: MAX_ROWS })}</p>}
      </div>
    </div>
  )
}

function TextPreview({ blob, word }) {
  const [text, setText] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      let t
      if (word) {
        const mammoth = await import('mammoth/mammoth.browser.js')
        t = (await (mammoth.default || mammoth).extractRawText({ arrayBuffer: await blob.arrayBuffer() })).value
      } else {
        t = await blob.slice(0, MAX_TEXT).text()
      }
      if (!cancelled) setText(t.slice(0, MAX_TEXT))
    })().catch(() => { if (!cancelled) setError(tr('A preview isn’t available for this file.')) })
    return () => { cancelled = true }
  }, [blob, word])
  if (error) return <Centered>{error}</Centered>
  if (text == null) return <Centered><Loader2 className="w-5 h-5 animate-spin" aria-label={tr('Loading…')} /></Centered>
  return (
    <div className="absolute inset-0 overflow-auto p-4 bg-earth-50">
      <div className="mx-auto max-w-2xl bg-white shadow p-6 text-sm whitespace-pre-wrap break-words" data-testid="text-preview">
        {text.trim() ? text : tr('This document is empty.')}
      </div>
    </div>
  )
}

function PdfBox({ blob, name }) {
  const [error, setError] = useState('')
  const [more, setMore] = useState(0)
  if (error) return <Centered>{tr('A preview isn’t available for this file.')}</Centered>
  return (
    <>
      <PdfPages blob={blob} title={name} onError={setError} onMore={setMore} />
      {more > 0 && <p className="absolute bottom-0 inset-x-0 bg-white/90 text-xs text-earth-600 p-1 text-center">{tr('Showing the first {n} of {total} pages. Download the file for all of them.', { n: 40, total: more })}</p>}
    </>
  )
}

/** `blob` + its allowed `type` (src/lib/documentTypes.js) → a preview. */
export default function DocumentPreview({ blob, type, name, height = '24rem' }) {
  const kind = documentKind(type)
  return (
    <Frame height={height}>
      {!blob ? (
        <Centered><Loader2 className="w-5 h-5 animate-spin" aria-label={tr('Loading…')} /></Centered>
      ) : kind === 'image' ? (
        <ImagePreview blob={blob} name={name} />
      ) : kind === 'pdf' ? (
        <PdfBox blob={blob} name={name} />
      ) : kind === 'sheet' ? (
        <SheetPreview blob={blob} />
      ) : kind === 'word' || kind === 'text' ? (
        <TextPreview blob={blob} word={kind === 'word'} />
      ) : (
        <Centered><span><FileText className="w-6 h-6 mx-auto mb-2" aria-hidden="true" />{tr('A preview isn’t available for this file.')}</span></Centered>
      )}
    </Frame>
  )
}
