import { tr } from '@/lib/i18n.js'

/** Skeleton rows while something loads (#1396); the real content fades in after. */
export default function Skeleton({ rows = 3, className = '' }) {
  return (
    <div className={`space-y-2 ${className}`} role="status" aria-label={tr('Loading…')} data-skeleton="">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton-row rounded-xl border border-earth-200 dark:border-white/10 p-3">
          <div className="skeleton-line w-1/3" />
          <div className="skeleton-line w-2/3 mt-2" />
          <div className="skeleton-line w-1/2 mt-2" />
        </div>
      ))}
    </div>
  )
}
