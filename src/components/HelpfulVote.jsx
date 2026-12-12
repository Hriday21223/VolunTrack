import { useState } from 'react'
import { ThumbsDown, ThumbsUp } from 'lucide-react'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const KEY = 'voluntrack:helpful-votes'

function voted() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {} } catch { return {} }
}

// "Was this helpful?" under a Help answer. One vote per answer per device;
// only the answer's id and yes/no are sent, nothing about the person
// (server/routes/helpFeedback.js). `id` comes from faqItems.js.
export default function HelpfulVote({ id, className = '' }) {
  const [choice, setChoice] = useState(() => (id ? voted()[id] : undefined))
  if (!id) return null

  const vote = (helpful) => {
    setChoice(helpful)
    try { localStorage.setItem(KEY, JSON.stringify({ ...voted(), [id]: helpful })) } catch { /* the thanks still shows */ }
    fetch(`${apiUrl}/help-feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, helpful }),
      keepalive: true,
    }).catch(() => {})
  }

  if (choice !== undefined) {
    return (
      <p className={`text-xs text-earth-400 ${className}`} role="status">
        {choice ? tr('Thanks! Glad it helped.') : tr('Thanks for telling us. We’ll make this answer clearer.')}
      </p>
    )
  }
  return (
    <div className={`flex items-center gap-2 text-xs text-earth-400 ${className}`}>
      <span>{tr('Was this helpful?')}</span>
      <button type="button" onClick={() => vote(true)} className="inline-flex items-center gap-1 rounded-full border border-current/20 px-2 py-0.5 hover:text-emerald-400" aria-label={tr('Yes, this helped')}>
        <ThumbsUp className="w-3.5 h-3.5" aria-hidden="true" /> {tr('Yes')}
      </button>
      <button type="button" onClick={() => vote(false)} className="inline-flex items-center gap-1 rounded-full border border-current/20 px-2 py-0.5 hover:text-amber-400" aria-label={tr('No, this didn’t help')}>
        <ThumbsDown className="w-3.5 h-3.5" aria-hidden="true" /> {tr('No')}
      </button>
    </div>
  )
}
