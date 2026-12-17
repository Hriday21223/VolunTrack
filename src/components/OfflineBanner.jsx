import { useEffect, useState } from 'react'
import { CloudOff, Wifi } from 'lucide-react'
import { tr } from '@/lib/i18n.js'

// The offline state (#1547): while the device has no connection, say so and
// what still works; when it comes back, say that for a few seconds. Entries
// saved offline wait on the device (UnsentBanner counts them).
export default function OfflineBanner() {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))
  const [back, setBack] = useState(false)

  useEffect(() => {
    let timer
    const on = () => { setOnline(true); setBack(true); clearTimeout(timer); timer = setTimeout(() => setBack(false), 3500) }
    const off = () => { setOnline(false); setBack(false); clearTimeout(timer) }
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => { clearTimeout(timer); window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])

  if (online && !back) return null
  return (
    <div
      role="status"
      className={`fade-in-up mb-4 flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-sm ${online
        ? 'border-brand-300/60 bg-brand-50 text-brand-800 dark:border-brand-700/50 dark:bg-brand-900/30 dark:text-brand-200'
        : 'border-amber-300/60 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-900/20 dark:text-amber-200'}`}
    >
      {online ? <Wifi className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" /> : <CloudOff className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />}
      <p>
        {online
          ? tr("You're back online.")
          : tr("You're offline. What you've already opened stays here, and hours you log will send when you're back.")}
      </p>
    </div>
  )
}
