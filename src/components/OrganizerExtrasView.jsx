import { useEffect, useState } from 'react'
import { ExternalLink, HeartHandshake, ShoppingBag, Ticket, Target } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { sponsorLogoUrl, goalPercent, money } from '@/lib/organizerExtrasApi.js'
import { tr } from '@/lib/i18n.js'

export const SUPPORT_LABELS = {
  donate: { icon: HeartHandshake, label: () => tr('Donate') },
  merch: { icon: ShoppingBag, label: () => tr('Shop merch') },
  tickets: { icon: Ticket, label: () => tr('Get tickets') },
}

export function GoalBar({ fundraising }) {
  const pct = goalPercent(fundraising)
  return (
    <div>
      <p className="text-sm font-medium flex items-center gap-1"><Target className="w-4 h-4 text-brand-600" aria-hidden="true" /> {fundraising.label || tr('Fundraising goal')}</p>
      <div className="mt-2 h-3 rounded-full bg-earth-200 dark:bg-white/10 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={tr('Fundraising goal')}>
        <div className="h-full bg-brand-600" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-xs text-earth-500">{tr('{raised} raised of {goal}', { raised: money(fundraising.raised), goal: money(fundraising.goal) })}</p>
    </div>
  )
}

function SponsorLogo({ logoId, name }) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    let live = true
    let made = null
    if (logoId) sponsorLogoUrl(logoId).then((u) => { made = u; if (live) setUrl(u) })
    return () => { live = false; if (made) URL.revokeObjectURL(made) }
  }, [logoId])
  if (!url) return null
  return <img src={url} alt={tr('{name} logo', { name })} className="w-12 h-12 rounded-lg object-contain bg-white border border-earth-200 dark:border-white/10" />
}

export function SponsorList({ sponsors }) {
  return (
    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      {sponsors.map((s) => (
        <li key={s.id} className="flex items-center gap-3 rounded-xl border border-earth-200 dark:border-white/10 p-2">
          <SponsorLogo logoId={s.logoId} name={s.name} />
          {s.url
            ? <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="font-medium hover:underline break-words">{s.name}</a>
            : <span className="font-medium break-words">{s.name}</span>}
        </li>
      ))}
    </ul>
  )
}

// On /organizers/:id: the parts whose switch is on (the server sends only those).
export default function OrganizerExtrasView({ extras }) {
  if (!extras) return null
  const { fundraising, supportLinks, sponsors } = extras
  return (
    <>
      {(fundraising || supportLinks?.length > 0) && (
        <Card>
          {fundraising && <GoalBar fundraising={fundraising} />}
          {supportLinks?.length > 0 && (
            <div className={`flex flex-wrap gap-2 ${fundraising ? 'mt-4' : ''}`}>
              {supportLinks.map((l) => {
                const k = SUPPORT_LABELS[l.kind]
                if (!k) return null
                const Icon = k.icon
                return (
                  <a key={l.kind} href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="btn-secondary btn-sm inline-flex items-center gap-1">
                    <Icon className="w-4 h-4" aria-hidden="true" /> {k.label()} <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                )
              })}
            </div>
          )}
          <p className="mt-3 text-xs text-earth-500">{tr('These open the organization’s own pages. VolunTrack never takes money.')}</p>
        </Card>
      )}
      {sponsors?.length > 0 && (
        <Card>
          <h3 className="font-display font-semibold mb-2">{tr('Sponsors')}</h3>
          <SponsorList sponsors={sponsors} />
        </Card>
      )}
    </>
  )
}
