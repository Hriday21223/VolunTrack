import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Megaphone, Check, Eye, EyeOff, ImagePlus, Trash2, ExternalLink } from 'lucide-react'
import Card from '@/components/Card.jsx'
import OrganizerHeader, { OrganizerLogo } from '@/components/OrganizerHeader.jsx'
import { ACTIVITY_CATEGORIES } from '@/lib/categories.js'
import {
  MAX_ABOUT, MAX_MISSION, CONTACT_PREFS, fetchMyOrganizerProfile, saveMyOrganizerProfile, isHttpsUrl,
  uploadOrganizerLogo, removeOrganizerLogo, organizerPath,
} from '@/lib/organizerProfile.js'
import { shrinkImage } from '@/lib/helpChat.js'
import { useAuth } from '@/hooks/useAuth.jsx'
import { tr } from '@/lib/i18n.js'

const PREF_LABELS = {
  questions: () => tr('Questions on my tasks'),
  event_messages: () => tr('Event messages (approved volunteers)'),
  phone: () => tr('The phone number on the task (approved volunteers)'),
}

// Settings: the organizer profile shown on /organizers/:id once you post a
// volunteer task. Signed-in accounts only (renders nothing without a session).
export default function OrganizerProfileCard() {
  const { user } = useAuth()
  const [saved, setSaved] = useState(null)
  const [about, setAbout] = useState('')
  const [website, setWebsite] = useState('')
  const [causes, setCauses] = useState([])
  const [mission, setMission] = useState('')
  const [prefs, setPrefs] = useState([])
  const [logoId, setLogoId] = useState(null)
  const [logoBusy, setLogoBusy] = useState(false)
  const [preview, setPreview] = useState(false)
  const fileRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    fetchMyOrganizerProfile()
      .then((p) => {
        if (cancelled || !p) return
        setSaved(p); setAbout(p.about); setWebsite(p.website); setCauses(p.causes)
        setMission(p.mission || ''); setPrefs(p.contactPrefs || []); setLogoId(p.logoId || null)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  if (saved === null) return null

  const websiteOk = isHttpsUrl(website)
  const toggle = (c) => { setMsg(''); setCauses((list) => (list.includes(c) ? list.filter((x) => x !== c) : [...list, c])) }
  const togglePref = (p) => { setMsg(''); setPrefs((list) => (list.includes(p) ? list.filter((x) => x !== p) : [...list, p])) }

  const pickLogo = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setLogoBusy(true); setError(''); setMsg('')
    try {
      const image = await shrinkImage(file, 400).catch(() => { throw new Error(tr('Use a JPEG, PNG or WebP picture under 200 KB.')) })
      setLogoId(await uploadOrganizerLogo(image))
      setMsg(tr('Logo saved.'))
    } catch (err) {
      setError(err.message || tr('Could not save your logo.'))
    } finally { setLogoBusy(false) }
  }
  const dropLogo = async () => {
    setLogoBusy(true); setError(''); setMsg('')
    try { await removeOrganizerLogo(); setLogoId(null); setMsg(tr('Logo removed.')) } catch (err) {
      setError(err.message || tr('Could not remove your logo.'))
    } finally { setLogoBusy(false) }
  }

  const save = async (e) => {
    e.preventDefault()
    if (!websiteOk) return
    setBusy(true); setError(''); setMsg('')
    try {
      const p = await saveMyOrganizerProfile({ about, website, causes, mission, contactPrefs: prefs })
      setSaved((old) => ({ ...old, ...p })); setAbout(p.about); setWebsite(p.website); setCauses(p.causes)
      setMission(p.mission || ''); setPrefs(p.contactPrefs || [])
      setMsg(tr('Saved.'))
    } catch (err) {
      setError(err.message || tr('Could not save your Task Maker profile.'))
    } finally { setBusy(false) }
  }

  return (
    <Card>
      <h3 className="font-display font-semibold mb-1 flex items-center gap-2">
        <Megaphone className="w-4 h-4 text-brand-600" /> {tr('Task Maker profile')}
      </h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mb-3">
        {tr('If you post volunteer tasks, signed-in students can open your Task Maker page from them. It shows your name, what you write here, your upcoming tasks, your rating and the total volunteer hours given at your tasks — never your email.')}
      </p>
      <div className="flex items-center gap-3 mb-3">
        <OrganizerLogo logoId={logoId} name={saved.name || user?.name} />
        <div className="flex flex-wrap gap-2">
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={pickLogo} />
          <button type="button" className="btn-sm btn-ghost border border-earth-200 dark:border-white/10" disabled={logoBusy} onClick={() => fileRef.current?.click()}>
            <ImagePlus className="w-3.5 h-3.5 mr-1" /> {logoBusy ? tr('Saving…') : (logoId ? tr('Change logo') : tr('Add a logo'))}
          </button>
          {logoId && (
            <button type="button" className="btn-sm btn-ghost" disabled={logoBusy} onClick={dropLogo}>
              <Trash2 className="w-3.5 h-3.5 mr-1" /> {tr('Remove logo')}
            </button>
          )}
        </div>
      </div>
      <form onSubmit={save} className="space-y-3">
        <div>
          <label htmlFor="org-mission" className="block text-sm font-medium mb-1">{tr('Mission (one line)')}</label>
          <input
            id="org-mission"
            className="input w-full"
            maxLength={MAX_MISSION}
            value={mission}
            onChange={(e) => { setMission(e.target.value); setMsg('') }}
            placeholder={tr('e.g. Making sure no neighbor goes hungry.')}
          />
        </div>
        <div>
          <label htmlFor="org-about" className="block text-sm font-medium mb-1">{tr('About')}</label>
          <textarea
            id="org-about"
            className="input w-full min-h-[6rem]"
            maxLength={MAX_ABOUT}
            value={about}
            onChange={(e) => { setAbout(e.target.value); setMsg('') }}
            placeholder={tr('Who you are and what volunteers will do with you.')}
          />
          <p className="text-xs text-earth-500 mt-1 text-right">{about.length}/{MAX_ABOUT}</p>
        </div>
        <div>
          <label htmlFor="org-website" className="block text-sm font-medium mb-1">{tr('Website (optional)')}</label>
          <input
            id="org-website"
            type="url"
            inputMode="url"
            className="input w-full"
            maxLength={200}
            value={website}
            onChange={(e) => { setWebsite(e.target.value); setMsg('') }}
            placeholder="https://example.org"
            aria-invalid={!websiteOk}
            aria-describedby={websiteOk ? undefined : 'org-website-err'}
          />
          {!websiteOk && <p id="org-website-err" className="text-xs text-red-500 mt-1">{tr('Use a full https:// address, like https://example.org.')}</p>}
        </div>
        <fieldset>
          <legend className="block text-sm font-medium mb-1">{tr('Causes')}</legend>
          <div className="flex flex-wrap gap-2">
            {ACTIVITY_CATEGORIES.map((c) => {
              const on = causes.includes(c)
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => toggle(c)}
                  disabled={busy}
                  aria-pressed={on}
                  className={`btn-sm inline-flex items-center gap-1 ${on ? 'btn-primary' : 'btn-ghost border border-earth-200 dark:border-white/10'} disabled:opacity-50`}
                >
                  {on && <Check className="w-3.5 h-3.5" />}
                  {tr(c)}
                </button>
              )
            })}
          </div>
        </fieldset>
        <fieldset>
          <legend className="block text-sm font-medium mb-1">{tr('How volunteers should reach you')}</legend>
          <p className="text-xs text-earth-500 mb-1">{tr('Your email is never shown. Pick the ways you check.')}</p>
          <div className="space-y-1">
            {CONTACT_PREFS.map((p) => (
              <label key={p} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={prefs.includes(p)} onChange={() => togglePref(p)} disabled={busy} />
                {PREF_LABELS[p]()}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={busy || !websiteOk} className="btn-primary btn-sm disabled:opacity-50">
            {busy ? tr('Saving…') : tr('Save')}
          </button>
          <button type="button" className="btn-sm btn-ghost" onClick={() => setPreview((v) => !v)} aria-expanded={preview}>
            {preview ? <EyeOff className="w-3.5 h-3.5 mr-1" /> : <Eye className="w-3.5 h-3.5 mr-1" />}
            {preview ? tr('Hide preview') : tr('Preview my public page')}
          </button>
          {msg && <span className="text-sm text-brand-600 dark:text-brand-400">{msg}</span>}
        </div>
        {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
      </form>
      {preview && (
        <div className="mt-4 rounded-xl border border-dashed border-earth-300 dark:border-white/15 p-4">
          <p className="text-xs text-earth-500 mb-3">{tr('This is how signed-in students see the top of your page, including changes you have not saved yet.')}</p>
          <OrganizerHeader org={{ name: saved.name || user?.name || '', about: about.trim(), website: isHttpsUrl(website) ? website.trim() : '', causes: ACTIVITY_CATEGORIES.filter((c) => causes.includes(c)), mission: mission.trim(), contactPrefs: CONTACT_PREFS.filter((p) => prefs.includes(p)), logoId, verified: saved.verified || null }} />
          {user?.id && (
            <Link to={organizerPath(user.id)} className="mt-3 inline-flex items-center gap-1 text-sm text-brand-500 hover:underline">
              <ExternalLink className="w-3.5 h-3.5" /> {tr('Open my page (after you post a task)')}
            </Link>
          )}
        </div>
      )}
    </Card>
  )
}
