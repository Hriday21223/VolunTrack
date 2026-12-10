import { useShows, AUDIENCE_LABEL } from '@/lib/legalAudience.js'

// Pieces of the Terms / Privacy pages that show only for some accounts (#1343).
export function ForWho({ who, children }) {
  return useShows(who) ? children : null
}

export function Li({ who, children }) {
  return useShows(who) ? <li>{children}</li> : null
}

export function P({ who, className = 'mt-2', children }) {
  return useShows(who) ? <p className={className}>{children}</p> : null
}

/** "Show the version for: Everyone · Students · …" */
export function AudiencePicker({ audience, setAudience, page }) {
  return (
    <div className="mt-6 text-center" data-testid="legal-audience">
      <p className="text-xs text-earth-500 dark:text-earth-400 mb-2">Show the {page} for:</p>
      <div className="inline-flex flex-wrap justify-center gap-1.5" role="radiogroup" aria-label={`Show the ${page} for`}>
        {Object.entries(AUDIENCE_LABEL).map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={audience === k}
            onClick={() => setAudience(k)}
            className={`px-3 py-1 rounded-full text-xs border ${audience === k ? 'border-brand-500 bg-brand-500/15 text-brand-700 dark:text-brand-300 font-medium' : 'border-earth-300 dark:border-white/10 text-earth-600 dark:text-earth-300 hover:border-brand-400'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {audience !== 'all' && (
        <p className="text-xs text-earth-500 dark:text-earth-400 mt-2">
          This is the {page} for {AUDIENCE_LABEL[audience].toLowerCase().replace('volunteer task makers', 'Volunteer Task Makers')}: only the parts that apply to you.{' '}
          <button type="button" className="text-brand-700 dark:text-brand-300 hover:underline font-medium" onClick={() => setAudience('all')}>See the full text for everyone</button>.
        </p>
      )}
    </div>
  )
}
