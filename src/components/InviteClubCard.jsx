import { useState } from 'react'
import { School, Copy, Check, Share2, Mail, X } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { isNativeApp } from '@/lib/platform.js'
import { tr } from '@/lib/i18n.js'
import { cn } from '@/utils/cn.js'

const DISMISS_KEY = 'voluntrack:invite-club-dismissed'
const SITE = ((isNativeApp && import.meta.env.VITE_SITE_URL) || window.location.origin).replace(/\/$/, '')

// Invite your club (#1432): a student using VolunTrack on their own sends their
// club adviser a ready-made message about the free club plan. Nothing is sent
// by us: Copy, the share sheet or the student's own email app. Hidden once
// they join a school, or dismissed on this device.
export default function InviteClubCard({ className }) {
  const [hidden, setHidden] = useState(() => {
    try { return Boolean(localStorage.getItem(DISMISS_KEY)) } catch { return false }
  })
  const [copied, setCopied] = useState(false)
  if (hidden) return null

  const url = `${SITE}/for-schools`
  const subject = tr('A free way to track our club’s volunteer hours')
  const message = tr('Hi! I use VolunTrack to log my volunteer hours. It is free for one club with up to 50 students, so we could log and approve our hours there instead of on paper. Here is how it works for advisers:')
  const full = `${message} ${url}`
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  const dismiss = () => {
    try { localStorage.setItem(DISMISS_KEY, '1') } catch { /* */ }
    setHidden(true)
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(full)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch { /* the message is on screen to select */ }
  }
  const share = async () => {
    try { await navigator.share({ title: subject, text: message, url }) } catch { /* cancelled */ }
  }
  const mailto = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(full)}`

  return (
    <Card className={cn('relative', className)}>
      <button type="button" onClick={dismiss} aria-label={tr('Not now')} className="absolute right-2 top-2 p-1.5 text-earth-400 hover:text-earth-200">
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
      <h3 className="font-display font-semibold flex items-center gap-2 pr-8"><School className="w-4 h-4 text-brand-500" aria-hidden="true" /> {tr('Invite your club')}</h3>
      <p className="mt-1 text-sm text-earth-500 dark:text-earth-400">{tr('Does your NHS, Key Club or service club still use paper? Send your adviser this message. It is free for one club with up to 50 students.')}</p>
      <p tabIndex={0} className="mt-3 rounded-lg bg-earth-100 dark:bg-earth-800 px-3 py-2 text-sm">{message} <span className="break-all text-brand-600 dark:text-brand-400">{url}</span></p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn-sm btn-ghost" onClick={copy}>
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} {copied ? tr('Copied') : tr('Copy')}
        </button>
        <a className="btn-sm btn-ghost" href={mailto}><Mail className="w-3.5 h-3.5" /> {tr('Email')}</a>
        {canShare && (
          <button type="button" className="btn-sm btn-primary" onClick={share}>
            <Share2 className="w-3.5 h-3.5" /> {tr('Share')}
          </button>
        )}
      </div>
    </Card>
  )
}
