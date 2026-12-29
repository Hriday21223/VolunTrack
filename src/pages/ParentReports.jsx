import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Printer, Download, FileSpreadsheet, ArrowLeft, AlertTriangle, RefreshCw } from 'lucide-react'
import { format, parseISO } from 'date-fns'
import AppLayout from '@/components/AppLayout.jsx'
import Card from '@/components/Card.jsx'
import VerificationBadge from '@/components/VerificationBadge.jsx'
import ReportPdfConfirm from '@/components/ReportPdfConfirm.jsx'
import { fmtDate, fmtHours } from '@/utils/date.js'
import { exportLogsCSV } from '@/lib/export.js'
import { filterChildLogs, summarizeLogs, logStatus } from '@/lib/parentReports.js'
import { useFamilyData } from '@/lib/useFamilyData.js'
import { useQueryParam, useSetQuery } from '@/lib/useQueryParam.js'
import { tr } from '@/lib/i18n.js'

const ymd = (d) => format(d, 'yyyy-MM-dd')

// Quick date ranges. The school year starts Aug 1, like the past-hours rule.
function quickRanges(now = new Date()) {
  const y = now.getFullYear()
  const schoolStart = now.getMonth() >= 7 ? y : y - 1
  return [
    { key: 'month', label: tr('This month'), from: ymd(new Date(y, now.getMonth(), 1)), to: ymd(now) },
    { key: 'school', label: tr('This school year'), from: `${schoolStart}-08-01`, to: `${schoolStart + 1}-07-31` },
    { key: 'year', label: tr('This calendar year'), from: `${y}-01-01`, to: `${y}-12-31` },
  ]
}

// Family reports (#1794): one child's hours over a date range, approved-only
// if wanted, as totals by category and month plus every entry, with a print
// preview, a PDF (asked first) and CSV. Read-only.
// /parent/reports?child=<id>&from=&to=&approved=1&print=1
export default function ParentReports() {
  const { children, loading, error, reload } = useFamilyData()
  const [childParam] = useQueryParam('child')
  const [from] = useQueryParam('from')
  const [to] = useQueryParam('to')
  const [approvedParam] = useQueryParam('approved')
  const [printParam] = useQueryParam('print')
  const setQuery = useSetQuery()
  const approvedOnly = approvedParam === '1'
  const printing = printParam === '1'
  const [confirmPdf, setConfirmPdf] = useState(false)

  const child = children.find((c) => c.id === childParam) || children[0] || null
  const logs = useMemo(() => {
    const rows = filterChildLogs(child?.logs || [], { from, to, approvedOnly })
    return [...rows].sort((a, b) => String(a.date).localeCompare(String(b.date)))
  }, [child, from, to, approvedOnly])
  const sum = useMemo(() => summarizeLogs(logs), [logs])

  useEffect(() => {
    if (!printing) return undefined
    const old = document.title
    document.title = `${child?.name || ''} · ${tr('Volunteer hours report')}`
    return () => { document.title = old }
  }, [printing, child?.name])

  const period = from && to
    ? tr('{from} to {to}', { from: fmtDate(from), to: fmtDate(to) })
    : from ? tr('From {date}', { date: fmtDate(from) })
      : to ? tr('Up to {date}', { date: fmtDate(to) })
        : tr('All dates')

  if (printing && child) {
    return (
      <div className="min-h-screen bg-earth-100 text-earth-900 pb-10 print:pb-0 print:bg-white">
        <style>{'@page { size: letter portrait; margin: 0.6in; } @media print { html, body { background: #fff !important; } }'}</style>
        <div className="print:hidden max-w-[8.5in] mx-auto px-4 py-4 flex flex-wrap items-center gap-2">
          <button type="button" className="btn-ghost inline-flex items-center gap-1.5" onClick={() => setQuery({ print: '' })}>
            <ArrowLeft className="w-4 h-4" />{' '}{tr('Back to reports')}
          </button>
          <div className="flex-1" />
          <p className="text-sm text-earth-600">{tr('This is how the printed page will look.')}</p>
          <button type="button" className="btn-primary inline-flex items-center gap-1.5" onClick={() => window.print()} data-no-success>
            <Printer className="w-4 h-4" />{' '}{tr('Print')}
          </button>
        </div>
        <main className="mx-auto bg-white shadow-soft print:shadow-none w-full max-w-[8.5in] print:max-w-none px-8 py-10 print:p-0" data-testid="print-preview">
          <ReportBody child={child} logs={logs} sum={sum} period={period} approvedOnly={approvedOnly} print />
        </main>
      </div>
    )
  }

  return (
    <AppLayout title={tr('Reports')} subtitle={tr('Your children’s hours for any dates, ready to print or download.')}>
      {loading ? (
        <Card><p className="text-center text-earth-400 py-8">{tr('Loading…')}</p></Card>
      ) : error ? (
        <Card>
          <div className="text-center py-10">
            <AlertTriangle className="w-10 h-10 mx-auto mb-3 text-amber-500" />
            <p className="font-medium">{tr('Could not load your children\'s hours')}</p>
            <button onClick={() => reload()} className="btn-primary inline-flex items-center gap-2 mt-4"><RefreshCw className="w-4 h-4" />{' '}{tr('Try again')}</button>
          </div>
        </Card>
      ) : !child ? (
        <Card>
          <p className="text-sm text-earth-500 dark:text-earth-400 text-center py-8">
            {tr('Link a child first to see their reports.')}{' '}
            <Link to="/parent" className="text-brand-600 hover:underline">{tr('Family dashboard')}</Link>
          </p>
        </Card>
      ) : (
        <>
          <Card className="mb-4">
            <div className="flex flex-wrap items-end gap-3">
              {children.length > 1 && (
                <div>
                  <label htmlFor="report-child" className="block text-[0.6875rem] text-earth-400 mb-1">{tr('Child')}</label>
                  <select id="report-child" className="input w-[180px]" value={child.id} onChange={(e) => setQuery({ child: e.target.value })}>
                    {children.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
              )}
              <div>
                <label htmlFor="report-from" className="block text-[0.6875rem] text-earth-400 mb-1">{tr('From')}</label>
                <input id="report-from" type="date" className="input w-[150px]" value={from} max={to || undefined} onChange={(e) => setQuery({ from: e.target.value })} />
              </div>
              <div>
                <label htmlFor="report-to" className="block text-[0.6875rem] text-earth-400 mb-1">{tr('To')}</label>
                <input id="report-to" type="date" className="input w-[150px]" value={to} min={from || undefined} onChange={(e) => setQuery({ to: e.target.value })} />
              </div>
              <label className="flex items-center gap-2 text-sm pb-2 cursor-pointer">
                <input type="checkbox" checked={approvedOnly} onChange={(e) => setQuery({ approved: e.target.checked ? '1' : '' })} />
                {tr('Approved hours only')}
              </label>
            </div>
            <div className="flex flex-wrap gap-2 mt-3">
              {quickRanges().map((r) => (
                <button key={r.key} type="button" onClick={() => setQuery({ from: r.from, to: r.to })} aria-pressed={from === r.from && to === r.to} className={`btn-sm ${from === r.from && to === r.to ? 'btn-primary' : 'btn-ghost'}`} data-no-success>{r.label}</button>
              ))}
              {(from || to || approvedOnly) && (
                <button type="button" onClick={() => setQuery({ from: '', to: '', approved: '' })} className="btn-sm btn-ghost" data-no-success>{tr('Clear')}</button>
              )}
            </div>
            <div className="flex flex-wrap gap-2 mt-4 pt-4 border-t border-earth-100 dark:border-white/10">
              <button type="button" onClick={() => setQuery({ print: '1' })} disabled={logs.length === 0} className="btn-primary btn-sm inline-flex items-center gap-1.5 disabled:opacity-40" data-no-success>
                <Printer className="w-3.5 h-3.5" />{' '}{tr('Print preview')}
              </button>
              <button type="button" onClick={() => setConfirmPdf(true)} disabled={logs.length === 0} className="btn-ghost btn-sm inline-flex items-center gap-1.5 disabled:opacity-40" data-no-success>
                <Download className="w-3.5 h-3.5" /> PDF
              </button>
              <button type="button" onClick={() => exportLogsCSV(logs)} disabled={logs.length === 0} className="btn-ghost btn-sm inline-flex items-center gap-1.5 disabled:opacity-40" data-no-success>
                <FileSpreadsheet className="w-3.5 h-3.5" /> CSV
              </button>
            </div>
          </Card>
          {confirmPdf && <ReportPdfConfirm child={child} logs={logs} from={from} to={to} approvedOnly={approvedOnly} onClose={() => setConfirmPdf(false)} />}
          <Card>
            <ReportBody child={child} logs={logs} sum={sum} period={period} approvedOnly={approvedOnly} />
          </Card>
        </>
      )}
    </AppLayout>
  )
}

function ReportBody({ child, logs, sum, period, approvedOnly, print = false }) {
  const muted = print ? 'text-earth-600' : 'text-earth-500 dark:text-earth-400'
  const line = print ? 'border-earth-200' : 'border-earth-100 dark:border-[#1f2e25]'
  return (
    <div>
      <h2 className="font-display text-xl font-semibold">{child.name}</h2>
      <p className={`text-sm ${muted}`}>
        {tr('Volunteer hours report')} · {period}
        {approvedOnly && <> · {tr('approved hours only')}</>}
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 my-4">
        <Figure label={tr('Hours')} value={fmtHours(sum.total)} print={print} />
        <Figure label={tr('Approved')} value={fmtHours(sum.approved)} print={print} />
        <Figure label={tr('Awaiting review')} value={fmtHours(sum.pending)} print={print} />
        <Figure label={tr('Entries')} value={String(sum.entries)} print={print} />
      </div>
      {logs.length === 0 ? (
        <p className={`text-sm ${muted}`}>{tr('No hours in these dates.')}</p>
      ) : (
        <>
          <div className="grid sm:grid-cols-2 print:grid-cols-2 gap-4 mb-5">
            <MiniTable title={tr('By category')} rows={sum.byCategory.map((r) => [tr(r.category), fmtHours(r.hours)])} line={line} />
            <MiniTable title={tr('By month')} rows={sum.byMonth.map((r) => [format(parseISO(`${r.month}-01`), 'MMMM yyyy'), fmtHours(r.hours)])} line={line} />
          </div>
          <h3 className="text-sm font-medium mb-1">{tr('Every entry')}</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className={muted}>
                <tr>
                  <th className="text-left py-1.5">{tr('Date')}</th>
                  <th className="text-left py-1.5">{tr('Activity')}</th>
                  <th className="text-left py-1.5">{tr('Category')}</th>
                  <th className="text-left py-1.5">{tr('Status')}</th>
                  <th className="text-right py-1.5">{tr('Hours')}</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id} className={`border-t ${line} break-inside-avoid`}>
                    <td className="py-1.5 whitespace-nowrap">{fmtDate(l.date)}</td>
                    <td className="py-1.5">{l.activity || '—'}{l.location && <span className={`block text-xs ${muted}`}>{l.location}</span>}</td>
                    <td className="py-1.5">{l.category ? tr(l.category) : '—'}</td>
                    <td className="py-1.5">{print ? <StatusText log={l} /> : <VerificationBadge status={l.verification_status} bySchool={l.reviewedBySchool} />}</td>
                    <td className={`py-1.5 text-right font-medium ${logStatus(l) === 'rejected' ? 'line-through opacity-60' : ''}`}>{fmtHours(Number(l.hours) || 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {sum.rejected > 0 && <p className={`text-xs mt-2 ${muted}`}>{tr('Sent-back entries are listed with their status but not counted in the total.')}</p>}
        </>
      )}
      {print && <p className="text-xs text-earth-500 mt-6">{tr('Printed from VolunTrack on {date}.', { date: fmtDate(ymd(new Date())) })}</p>}
    </div>
  )
}

function StatusText({ log }) {
  const s = logStatus(log)
  return <span>{s === 'approved' ? tr('Approved') : s === 'rejected' ? tr('Sent back') : tr('Awaiting review')}</span>
}

function Figure({ label, value, print }) {
  return (
    <div className={`rounded-xl px-3 py-2 ${print ? 'border border-earth-200' : 'bg-earth-50 dark:bg-[#0f1a14]'}`}>
      <div className="text-[0.6875rem] text-earth-500 dark:text-earth-400">{label}</div>
      <div className="font-semibold mt-0.5">{value}</div>
    </div>
  )
}

function MiniTable({ title, rows, line }) {
  return (
    <div>
      <h3 className="text-sm font-medium mb-1">{title}</h3>
      <table className="w-full text-sm">
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k} className={`border-t ${line}`}>
              <td className="py-1">{k}</td>
              <td className="py-1 text-right font-medium">{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
