import { useEffect, useState } from 'react'
import { ThumbsDown, ThumbsUp, X } from 'lucide-react'
import Card from '@/components/Card.jsx'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

// Admin → Help desk → Answer ratings: the "Was this helpful?" counts per FAQ
// answer, least helpful first, so the team knows which answers to rewrite.
// English only, like the rest of the admin panel.
export default function HelpFeedbackCard({ onClose }) {
  const [days, setDays] = useState(30)
  const [data, setData] = useState(null)
  const [questions, setQuestions] = useState({})
  const [error, setError] = useState('')

  useEffect(() => {
    import('@/lib/faqItems.js').then((m) => setQuestions(Object.fromEntries(m.FAQ_ITEMS.map((i) => [i.id, i.q])))).catch(() => {})
  }, [])
  useEffect(() => {
    let live = true
    fetch(`${apiUrl}/help-feedback/admin?days=${days}`, { headers: auth() })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Could not load the ratings.'); return d })
      .then((d) => { if (live) { setData(d.answers || []); setError('') } })
      .catch((e) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [days])

  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">Answer ratings</h3>
        <div className="flex items-center gap-1">
          {[30, 90, 365].map((d) => (
            <button key={d} type="button" onClick={() => setDays(d)} className={`btn-sm ${days === d ? 'btn-primary' : 'btn-ghost'}`}>{d === 365 ? '1 year' : `${d} days`}</button>
          ))}
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-earth-100 dark:hover:bg-earth-800" aria-label="Close"><X className="w-4 h-4" /></button>
        </div>
      </div>
      <p className="text-sm text-earth-500">What people pressed under each Help answer (Help page and the Help box). Answers marked unhelpful most come first: rewrite those in faqItems.js. Counts only; nothing about who voted.</p>
      {error && <p className="text-sm text-red-500">{error}</p>}
      {data && data.length === 0 && <p className="text-sm text-earth-500">No ratings yet.</p>}
      {data && data.length > 0 && (
        <ul className="divide-y divide-earth-200 dark:divide-earth-800">
          {data.map((r) => {
            const total = r.helpful + r.unhelpful
            const pct = total ? Math.round((r.helpful / total) * 100) : 0
            return (
              <li key={r.id} className="py-2 flex items-center gap-3">
                <p className="flex-1 min-w-0 text-sm">{questions[r.id] || <span className="text-earth-500">An answer that has since been reworded ({r.id})</span>}</p>
                <span className="inline-flex items-center gap-1 text-sm text-emerald-600"><ThumbsUp className="w-3.5 h-3.5" aria-label="Helpful" />{r.helpful}</span>
                <span className="inline-flex items-center gap-1 text-sm text-amber-600"><ThumbsDown className="w-3.5 h-3.5" aria-label="Not helpful" />{r.unhelpful}</span>
                <span className={`w-12 text-right text-xs font-semibold ${pct < 50 ? 'text-amber-600' : 'text-earth-500'}`}>{pct}%</span>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
