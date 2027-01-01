import { useEffect, useRef, useState } from 'react'
import { Trash2, ImagePlus } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { shrinkImage } from '@/lib/helpChat.js'
import { isHttpsUrl } from '@/lib/organizerProfile.js'
import { getMyExtras, saveFundraising, saveSupportLinks, addSponsor, removeSponsor } from '@/lib/organizerExtrasApi.js'
import { GoalBar, SponsorList, SUPPORT_LABELS } from '@/components/OrganizerExtrasView.jsx'
import { tr } from '@/lib/i18n.js'
import { FEATURES_CHANGED } from '@/lib/useFeature.js'

const KINDS = ['donate', 'merch', 'tickets']

// Settings → Task Makers (#1840): the goal bar, outside links and sponsors on
// their page, each shown only when its switch is on (FeatureSwitchesCard just
// above). VolunTrack never handles money: the amounts are typed in by hand
// and the links go to the organization's own https pages.
export default function OrganizerExtrasCard() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [goal, setGoal] = useState({ goal: '', raised: '', label: '' })
  const [links, setLinks] = useState({ donate: '', merch: '', tickets: '' })
  const [sp, setSp] = useState({ name: '', url: '', image: null })
  const fileRef = useRef(null)

  useEffect(() => {
    let live = true
    // Reloads when a switch in FeatureSwitchesCard (just above) changes, so
    // the card shows up without reloading the page.
    const load = () => getMyExtras().then((d) => {
      if (!live) return
      setData(d)
      const f = d.fundraising
      if (f) setGoal({ goal: String(f.goal), raised: String(f.raised ?? 0), label: f.label || '' })
      const l = { donate: '', merch: '', tickets: '' }
      for (const x of d.supportLinks || []) l[x.kind] = x.url
      setLinks(l)
    }).catch(() => {})
    load()
    window.addEventListener(FEATURES_CHANGED, load)
    return () => { live = false; window.removeEventListener(FEATURES_CHANGED, load) }
  }, [])

  if (!data || !Object.values(data.features || {}).some(Boolean)) return null
  const f = data.features

  const run = async (key, fn) => {
    setBusy(key); setError('')
    try { await fn() } catch (e) { setError(e.message || tr('Something went wrong. Try again.')) } finally { setBusy('') }
  }

  const saveGoal = () => run('goal', async () => {
    const r = await saveFundraising({ goal: goal.goal === '' ? null : Number(goal.goal), raised: goal.raised === '' ? 0 : Number(goal.raised), label: goal.label })
    setData((d) => ({ ...d, fundraising: r.fundraising }))
  })
  const saveLinks = () => run('links', async () => {
    if (KINDS.some((k) => !isHttpsUrl(links[k]))) throw new Error(tr('Each link must be a full address starting with https://'))
    const r = await saveSupportLinks(KINDS.map((kind) => ({ kind, url: links[kind].trim() })).filter((x) => x.url))
    setData((d) => ({ ...d, supportLinks: r.supportLinks }))
  })
  const pickLogo = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try { setSp((s) => ({ ...s, image: null })); const image = await shrinkImage(file, 400); setSp((s) => ({ ...s, image })) } catch { setError(tr('Use a JPEG, PNG or WebP picture under 200 KB.')) }
  }
  const add = () => run('sponsor', async () => {
    if (!isHttpsUrl(sp.url)) throw new Error(tr('The sponsor link must be a full address starting with https://'))
    const r = await addSponsor({ name: sp.name, url: sp.url.trim(), image: sp.image || undefined })
    setData((d) => ({ ...d, sponsors: [...(d.sponsors || []), r.sponsor] }))
    setSp({ name: '', url: '', image: null })
  })
  const drop = (id) => run(`del-${id}`, async () => {
    await removeSponsor(id)
    setData((d) => ({ ...d, sponsors: d.sponsors.filter((s) => s.id !== id) }))
  })

  return (
    <Card>
      <h3 className="font-display font-semibold mb-1">{tr('Extras on your page')}</h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">{tr('VolunTrack never takes money. Amounts are typed in by you, and links open your own pages.')}</p>
      {error && <p role="alert" className="text-sm text-red-500 mb-3">{error}</p>}

      {f.fundraising_goal && (
        <section className="mb-5 space-y-2">
          <h4 className="text-sm font-semibold">{tr('Fundraising goal bar')}</h4>
          <input className="input" maxLength={80} placeholder={tr('Goal name, like “New food pantry shelves”')} value={goal.label} onChange={(e) => setGoal((g) => ({ ...g, label: e.target.value }))} aria-label={tr('Goal name')} />
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs">{tr('Goal ($)')}<input className="input mt-1" type="number" min="0" step="1" value={goal.goal} onChange={(e) => setGoal((g) => ({ ...g, goal: e.target.value }))} /></label>
            <label className="text-xs">{tr('Raised so far ($)')}<input className="input mt-1" type="number" min="0" step="1" value={goal.raised} onChange={(e) => setGoal((g) => ({ ...g, raised: e.target.value }))} /></label>
          </div>
          {Number(goal.goal) > 0 && <GoalBar fundraising={{ goal: Number(goal.goal), raised: Number(goal.raised) || 0, label: goal.label }} />}
          <p className="text-xs text-earth-500">{tr('Leave the goal empty to hide the bar.')}</p>
          <button type="button" className="btn-primary btn-sm" disabled={busy === 'goal'} onClick={saveGoal}>{busy === 'goal' ? tr('Saving…') : tr('Save goal')}</button>
        </section>
      )}

      {f.support_links && (
        <section className="mb-5 space-y-2">
          <h4 className="text-sm font-semibold">{tr('Donate, merch and ticket links')}</h4>
          {KINDS.map((k) => (
            <label key={k} className="block text-xs">{SUPPORT_LABELS[k].label()}
              <input className="input mt-1" type="url" inputMode="url" maxLength={300} placeholder="https://" value={links[k]} onChange={(e) => setLinks((l) => ({ ...l, [k]: e.target.value }))} />
            </label>
          ))}
          <button type="button" className="btn-primary btn-sm" disabled={busy === 'links'} onClick={saveLinks}>{busy === 'links' ? tr('Saving…') : tr('Save links')}</button>
        </section>
      )}

      {f.sponsors && (
        <section className="space-y-2">
          <h4 className="text-sm font-semibold">{tr('Sponsors')}</h4>
          {data.sponsors?.length > 0 && (
            <div className="space-y-2">
              <SponsorList sponsors={data.sponsors} />
              <div className="flex flex-wrap gap-2">
                {data.sponsors.map((s) => (
                  <button key={s.id} type="button" className="btn-sm btn-ghost inline-flex items-center gap-1" disabled={busy === `del-${s.id}`} onClick={() => drop(s.id)}>
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> {tr('Remove {name}', { name: s.name })}
                  </button>
                ))}
              </div>
            </div>
          )}
          <input className="input" maxLength={80} placeholder={tr('Sponsor name')} aria-label={tr('Sponsor name')} value={sp.name} onChange={(e) => setSp((s) => ({ ...s, name: e.target.value }))} />
          <input className="input" type="url" inputMode="url" maxLength={300} placeholder={tr('Sponsor link (https://…, optional)')} aria-label={tr('Sponsor link')} value={sp.url} onChange={(e) => setSp((s) => ({ ...s, url: e.target.value }))} />
          <div className="flex flex-wrap items-center gap-2">
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={pickLogo} />
            <button type="button" className="btn-sm btn-ghost border border-earth-200 dark:border-white/10 inline-flex items-center gap-1" onClick={() => fileRef.current?.click()}>
              <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" /> {sp.image ? tr('Change logo') : tr('Add a logo')}
            </button>
            <button type="button" className="btn-primary btn-sm" disabled={!sp.name.trim() || busy === 'sponsor'} onClick={add}>{busy === 'sponsor' ? tr('Saving…') : tr('Add sponsor')}</button>
          </div>
        </section>
      )}
    </Card>
  )
}
