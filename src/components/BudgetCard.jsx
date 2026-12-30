import { useCallback, useEffect, useState } from 'react'
import { Receipt, Trash2, Download, Paperclip, ImageIcon } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { useFeature } from '@/lib/useFeature.js'
import { extrasApi, extrasBlob } from '@/lib/extrasApi.js'
import { todayLocal } from '@/utils/date.js'
import { tr } from '@/lib/i18n.js'

const RECEIPT_TYPES = ['image/jpeg', 'image/png', 'image/webp']

// My Tasks → Budget, receipts and mileage (#1837, switch `task_budget`, Task
// Makers): event costs and miles, a receipt picture per cost, CSV export.
export default function BudgetCard() {
  const on = useFeature('task_budget')
  const [data, setData] = useState(null)
  const [form, setForm] = useState({ kind: 'cost', spentOn: todayLocal(), description: '', amount: '', miles: '', taskId: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const r = await extrasApi('/budget')
    if (r.ok) setData(r.data)
  }, [])
  useEffect(() => { if (on) load() }, [on, load])
  if (!on || !data) return null

  const add = async (e) => {
    e.preventDefault()
    setBusy(true); setError('')
    const r = await extrasApi('/budget', { method: 'POST', body: { ...form, taskId: form.taskId || null } })
    setBusy(false)
    if (!r.ok) { setError(r.data.error || tr('Could not save that.')); return }
    setForm((f) => ({ ...f, description: '', amount: '', miles: '' }))
    load()
  }
  const remove = async (id) => { await extrasApi(`/budget/${encodeURIComponent(id)}`, { method: 'DELETE' }); load() }
  const attach = async (id, file) => {
    setError('')
    if (!file) return
    if (!RECEIPT_TYPES.includes(file.type)) { setError(tr('The receipt must be a JPEG, PNG or WebP picture.')); return }
    if (file.size > 3 * 1024 * 1024) { setError(tr('That picture is too large. Use one under 3 MB.')); return }
    const r = await extrasApi(`/budget/${encodeURIComponent(id)}/receipt`, { method: 'PUT', raw: file, type: file.type })
    if (!r.ok) setError(r.data.error || tr('Could not save the receipt.'))
    load()
  }
  const openBlob = async (path, name) => {
    try {
      const url = URL.createObjectURL(await extrasBlob(path))
      const a = document.createElement('a')
      a.href = url
      if (name) a.download = name; else a.target = '_blank'
      a.rel = 'noopener'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 30_000)
    } catch { setError(tr('Could not download that.')) }
  }

  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display font-semibold flex items-center gap-2"><Receipt className="w-4 h-4 text-brand-600" />{' '}{tr('Budget, receipts and mileage')}</h3>
          <p className="text-sm text-earth-500 dark:text-earth-400 mt-0.5">{tr('Spent: ${amount} · Driven: {miles} miles', { amount: data.totals.amount.toFixed(2), miles: data.totals.miles })}</p>
        </div>
        <button type="button" className="btn-secondary btn-sm shrink-0" onClick={() => openBlob('/budget/export.csv', 'voluntrack-budget.csv')} disabled={data.items.length === 0}>
          <Download className="w-4 h-4" />{' '}{tr('Export CSV')}
        </button>
      </div>
      <form onSubmit={add} className="grid grid-cols-2 gap-2 mt-3">
        <select className="input" aria-label={tr('Type')} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
          <option value="cost">{tr('Cost')}</option>
          <option value="mileage">{tr('Miles driven')}</option>
        </select>
        <input className="input" type="date" aria-label={tr('Date')} value={form.spentOn} max={todayLocal()} onChange={(e) => setForm({ ...form, spentOn: e.target.value })} required />
        <input className="input col-span-2" maxLength={200} placeholder={tr('What it was for')} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} required />
        {form.kind === 'cost'
          ? <input className="input" type="number" min="0.01" step="0.01" placeholder={tr('Amount ($)')} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required />
          : <input className="input" type="number" min="0.1" step="0.1" placeholder={tr('Miles')} value={form.miles} onChange={(e) => setForm({ ...form, miles: e.target.value })} required />}
        <select className="input" aria-label={tr('Event (optional)')} value={form.taskId} onChange={(e) => setForm({ ...form, taskId: e.target.value })}>
          <option value="">{tr('No event')}</option>
          {data.tasks.map((t) => <option key={t.id} value={t.id}>{t.title} · {t.date}</option>)}
        </select>
        <button className="btn-primary col-span-2" disabled={busy}>{busy ? tr('Saving…') : tr('Add')}</button>
      </form>
      {error && <p role="alert" className="text-sm text-red-500 mt-2">{error}</p>}
      {data.items.length > 0 && (
        <ul className="mt-3 divide-y divide-earth-200 dark:divide-earth-700">
          {data.items.map((it) => (
            <li key={it.id} className="py-2 flex items-center justify-between gap-2 text-sm">
              <span className="min-w-0">
                <span className="block truncate">{it.description}</span>
                <span className="block text-xs text-earth-500">{it.spentOn}{it.taskTitle ? ` · ${it.taskTitle}` : ''} · {it.kind === 'cost' ? `$${it.amount.toFixed(2)}` : tr('{n} miles', { n: it.miles })}</span>
              </span>
              <span className="flex items-center gap-1 shrink-0">
                {it.kind === 'cost' && (it.hasReceipt
                  ? <button type="button" className="btn-ghost btn-sm" aria-label={tr('View receipt')} onClick={() => openBlob(`/budget/${encodeURIComponent(it.id)}/receipt`)}><ImageIcon className="w-4 h-4" /></button>
                  : (
                    <label className="btn-ghost btn-sm cursor-pointer" aria-label={tr('Add a receipt picture')}>
                      <Paperclip className="w-4 h-4" />
                      <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => attach(it.id, e.target.files?.[0])} />
                    </label>
                  ))}
                <button type="button" className="btn-ghost btn-sm" aria-label={tr('Delete')} onClick={() => remove(it.id)}><Trash2 className="w-4 h-4" /></button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
