import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Check, Copy } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { useSeo } from '@/hooks/useSeo.js'
import { LIMITS, draftDescriptions, fitPosition } from '@/lib/activityWriter.js'
import { toolJsonLd } from '@/lib/toolSeo.js'
import ToolShell from './ToolShell.jsx'

// /tools/activity-description (#1459): a free, no-account tool that shapes a
// student's notes into Common App activity descriptions of 150 characters or
// fewer. A template (src/lib/activityWriter.js), not AI; nothing is sent.

const PATH = '/tools/activity-description'
const TITLE = 'Common App Activity Description Writer (150 Characters)'
const DESCRIPTION = 'Free tool that turns your notes into Common App activity descriptions of 150 characters or fewer. Type what you did and what came of it, then copy a draft. No account needed.'

const EXAMPLE = {
  organization: 'Northside Food Pantry',
  position: 'Volunteer, then shift lead',
  tasks: 'Sorted donations\nPacked meal kits\nTrained new volunteers',
  impact: 'served over 200 families every week',
  skills: 'leadership, organization',
}

const TIPS = [
  'Start with a strong verb: led, organized, tutored, built, raised.',
  'Use numbers: how many people, how much money, how many hours.',
  'Say what came of it, not only what you did.',
  'Skip “I”, and use “&” or semicolons to save room.',
  'Don’t repeat the organization or your position: the form already has them.',
]

const FAQS = [
  { q: 'How long can a Common App activity description be?', a: '150 characters, counting spaces. The position or leadership line can be 50 characters and the organization name 100.' },
  { q: 'Does this tool use AI?', a: 'No. It only reorders, trims and shortens the words you type, so every draft says what you did in your own words. Nothing you type leaves your device.' },
  { q: 'Do I need full sentences?', a: 'No. Short phrases joined with commas, semicolons or “&” are normal in activity descriptions, and they leave room for more detail.' },
]

const JSON_LD = [
  toolJsonLd({ name: 'Activity Description Writer', description: DESCRIPTION, path: PATH }),
  { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: FAQS.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
]

function Draft({ initial }) {
  const [text, setText] = useState(initial)
  const [copied, setCopied] = useState(false)
  const over = text.length > LIMITS.description
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch { /* the text is on screen to copy by hand */ }
  }
  return (
    <div className="rounded-xl border border-earth-200 dark:border-white/10 p-3">
      <textarea className="input" rows={3} value={text} onChange={(e) => setText(e.target.value)} aria-label="Draft description" />
      <div className="mt-2 flex items-center justify-between gap-3">
        <span className={`text-xs tabular-nums ${over ? 'text-red-500 font-semibold' : 'text-earth-500 dark:text-earth-400'}`}>
          {text.length}/{LIMITS.description}{over ? ' · too long' : ''}
        </span>
        <button type="button" onClick={copy} className="btn-secondary btn-sm">
          {copied ? <Check className="w-4 h-4" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />} {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  )
}

function Field({ label, hint, value, onChange, max, multiline, rows = 3 }) {
  const Tag = multiline ? 'textarea' : 'input'
  return (
    <label className="block text-sm">
      <span className="flex items-baseline justify-between gap-2">
        <span className="font-medium">{label}</span>
        {max && <span className={`text-xs tabular-nums ${value.length > max ? 'text-red-500' : 'text-earth-400'}`}>{value.length}/{max}</span>}
      </span>
      {hint && <span className="block text-xs text-earth-500 dark:text-earth-400 mt-0.5">{hint}</span>}
      <Tag className="input mt-1" rows={multiline ? rows : undefined} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

export default function ActivityWriter() {
  useSeo({
    title: TITLE,
    description: DESCRIPTION,
    path: PATH,
    jsonLd: JSON_LD,
  })
  const [form, setForm] = useState(EXAMPLE)
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }))
  const drafts = useMemo(() => draftDescriptions(form), [form])
  const position = fitPosition(form.position)

  return (
    <ToolShell>
      <section className="pt-4 text-center">
        <p className="text-sm font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">Free tool</p>
        <h1 className="mt-3 text-3xl md:text-4xl font-bold leading-tight">Activity description writer</h1>
        <p className="mt-3 text-earth-500 dark:text-earth-400">Turn your notes into Common App activity descriptions of 150 characters or fewer. No account needed, and nothing you type is sent anywhere.</p>
      </section>

      <Card className="mt-8">
        <form className="grid gap-4" onSubmit={(e) => e.preventDefault()}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Organization" value={form.organization} onChange={set('organization')} max={LIMITS.organization} />
            <Field label="Position or leadership" value={form.position} onChange={set('position')} max={LIMITS.position} />
          </div>
          <Field label="What you did" hint="One thing per line, or separated by commas." value={form.tasks} onChange={set('tasks')} multiline rows={4} />
          <Field label="What came of it (optional)" hint="Numbers help: people helped, money raised, events run." value={form.impact} onChange={set('impact')} />
          <Field label="Skills you built (optional)" hint="Separated by commas." value={form.skills} onChange={set('skills')} />
          <div className="flex gap-3">
            <button type="button" className="btn-ghost btn-sm" onClick={() => setForm({ organization: '', position: '', tasks: '', impact: '', skills: '' })}>Clear</button>
            <button type="button" className="btn-ghost btn-sm" onClick={() => setForm(EXAMPLE)}>Show the example</button>
          </div>
        </form>
      </Card>

      <section className="mt-8" aria-labelledby="drafts" aria-live="polite">
        <h2 id="drafts" className="text-lg font-semibold">Your drafts</h2>
        {drafts.length === 0
          ? <p className="mt-2 text-sm text-earth-500 dark:text-earth-400">Type what you did to see drafts.</p>
          : (
            <div className="mt-3 space-y-3">
              {position && <p className="text-sm"><span className="text-earth-500 dark:text-earth-400">Position line: </span>{position}</p>}
              {drafts.map((d) => <Draft key={d} initial={d} />)}
              <p className="text-xs text-earth-500 dark:text-earth-400">Edit a draft before you copy it. Check every word is true.</p>
            </div>
          )}
      </section>

      <section className="mt-10" aria-labelledby="tips">
        <h2 id="tips" className="text-lg font-semibold">Tips for a strong description</h2>
        <ul className="mt-3 space-y-1 text-sm text-earth-600 dark:text-earth-300 list-disc pl-5">
          {TIPS.map((t) => <li key={t}>{t}</li>)}
        </ul>
      </section>

      <section className="mt-10" aria-labelledby="faq">
        <h2 id="faq" className="text-lg font-semibold">Questions</h2>
        <div className="mt-3 space-y-3">
          {FAQS.map((f) => (
            <details key={f.q} className="rounded-xl border border-earth-200 dark:border-white/10 p-4">
              <summary className="cursor-pointer font-medium">{f.q}</summary>
              <p className="mt-2 text-sm text-earth-500 dark:text-earth-400">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <Card className="mt-10 text-center">
        <h2 className="text-lg font-semibold">Let your hours write it for you</h2>
        <p className="mt-2 text-sm text-earth-500 dark:text-earth-400">Log your volunteering in VolunTrack and it drafts an activity entry for each organization, with hours per week and weeks per year worked out from your logs.</p>
        <Link to="/register/student" className="btn-primary mt-4 inline-flex">Track my hours free <ArrowRight className="w-4 h-4" aria-hidden="true" /></Link>
        <p className="mt-4 text-sm">
          <Link to="/tools" className="text-brand-600 dark:text-brand-400 hover:underline">More free tools</Link>
          {' · '}
          <Link to="/guides" className="text-brand-600 dark:text-brand-400 hover:underline">Guides</Link>
        </p>
      </Card>
    </ToolShell>
  )
}
