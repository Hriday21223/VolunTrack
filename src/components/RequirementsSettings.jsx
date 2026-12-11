// Editor for tenant-defined requirements, shared by the School and
// Organization dashboards. The policy shape and its rules live in
// server/requirements.js; this is only the form over them.
//
// The central idea in the UI is the same one in the data model: a section is
// either inherited or overridden, never half of each. Every section header
// therefore says where the rules in it come from, because an admin looking at
// a rule they did not set needs that answer on the same screen.

import { useCallback, useEffect, useState } from 'react'
import { ClipboardList, Plus, Trash2, RotateCcw } from 'lucide-react'
import Card from '@/components/Card.jsx'
import Toast from '@/components/Toast.jsx'
import SignaturePad from '@/components/SignaturePad.jsx'
import PhoneSignQr from '@/components/PhoneSignQr.jsx'
import { ACTIVITY_CATEGORIES } from '@/lib/categories.js'
import {
  DEFAULTS, SECTIONS, CUSTOM_FIELD_TYPES, classifyFormUrl,
  fetchSchoolRequirements, saveSchoolRequirements,
  fetchOrgRequirements, saveOrgRequirements, fetchTemplate, saveTemplate,
  gradeKey, gradeLabel, SCHOOL_GRADES, gradeOptionLabel,
} from '@/lib/requirements.js'
import { tr } from '@/lib/i18n.js'
import { pastHoursMode, schoolYearStart } from '@/lib/pastHours.js'
import { fmtDate } from '@/utils/date.js'

const SECTION_LABELS = {
  logRules: tr('Hour-entry rules'),
  customFields: tr('Extra questions'),
  goals: tr('Service-hour requirement'),
  signIn: tr('Sign-in'),
  signatures: tr('Signatures'),
  certificates: tr('Certificates'),
  awards: tr('Award levels'),
}

const SECTION_HELP = {
  logRules: tr('What an entry must contain before your students can save it.'),
  customFields: tr('Your own questions, added to the bottom of the Log Hours form.'),
  goals: tr('The total each student is working toward. Shown on their dashboard.'),
  signIn: tr('How students linked to you are allowed to get into their account.'),
  signatures: tr('Whether each entry has to be signed, and by whom — or carry your own form.'),
  certificates: tr('Who signs the certificates you print, and what they say.'),
  awards: tr('Levels like Bronze, Silver and Gold that students reach as their hours grow. Shown on their dashboard and printed on certificates.'),
}

const FIELD_TYPE_LABELS = {
  text: tr('Short text'),
  textarea: tr('Long text'),
  number: tr('Number'),
  date: tr('Date'),
  select: tr('Choose one'),
  checkbox: tr('Checkbox'),
}

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

// scope: 'school', 'organization' (its defaults), or 'template' with
// templateId (#577) — a template is edited exactly like the org's defaults.
export default function RequirementsSettings({ scope = 'school', templateId = null, readOnly = false }) {
  const isSchool = scope === 'school'
  const isTemplate = scope === 'template'
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState('')
  const [meta, setMeta] = useState({})
  // null for a section means "inherit" — kept distinct from an empty object,
  // which is a deliberate override that happens to turn everything off.
  const [sections, setSections] = useState({ logRules: null, customFields: null, goals: null, signIn: null, signatures: null, certificates: null, awards: null })

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = isSchool ? await fetchSchoolRequirements() : isTemplate ? await fetchTemplate(templateId) : await fetchOrgRequirements()
      setMeta(data)
      const own = data.own || {}
      setSections({
        logRules: own.logRules ? clone(own.logRules) : null,
        customFields: own.customFields ? clone(own.customFields) : null,
        goals: own.goals ? clone(own.goals) : null,
        signIn: own.signIn ? clone(own.signIn) : null,
        signatures: own.signatures ? clone(own.signatures) : null,
        certificates: own.certificates ? clone(own.certificates) : null,
        awards: own.awards ? clone(own.awards) : null,
      })
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [isSchool, isTemplate, templateId])

  useEffect(() => { load() }, [load])

  // Starting an override from the values currently in force, not from blank:
  // an admin who overrides a section means "these, but with one change", and
  // resetting everything to defaults on the first click loses the rest.
  const effectiveFor = (section) => {
    if (isSchool && meta.policy?.[section]) return clone(meta.policy[section])
    if (!isSchool && meta.own?.[section]) return clone(meta.own[section])
    return clone(DEFAULTS[section])
  }

  const override = (section) => setSections((s) => ({ ...s, [section]: effectiveFor(section) }))
  const inherit = (section) => setSections((s) => ({ ...s, [section]: null }))
  const patch = (section, changes) =>
    setSections((s) => ({ ...s, [section]: { ...s[section], ...changes } }))

  const onSave = async () => {
    setSaving(true)
    setError('')
    try {
      const payload = {}
      for (const key of SECTIONS) payload[key] = sections[key]
      const data = isSchool ? await saveSchoolRequirements(payload) : isTemplate ? await saveTemplate(templateId, payload) : await saveOrgRequirements(payload)
      setMeta((m) => ({ ...m, ...data }))
      setToast(tr('Requirements saved.'))
    } catch (e) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <Card><p className="text-sm text-earth-500">{tr('Loading requirements…')}</p></Card>

  const sourceNote = (section) => {
    if (sections[section]) return isSchool ? tr('Set by your school') : isTemplate ? tr('Set in this template') : tr('Your default')
    if (isTemplate) return tr('Not set — these schools use your defaults')
    if (!isSchool) return tr('Not set — schools use VolunTrack defaults')
    const from = meta.sources?.[section]
    if (from === 'template') {
      return meta.organizationName
        ? tr('From {org}’s “{template}” rules', { org: meta.organizationName, template: meta.templateName })
        : tr('From your organization’s “{template}” rules', { template: meta.templateName })
    }
    if (from === 'organization') {
      return meta.organizationName ? tr('Inherited from {org}', { org: meta.organizationName }) : tr('Inherited from your organization')
    }
    return tr('VolunTrack defaults')
  }

  return (
    <div className="space-y-4">
      <Card>
        <h2 className="text-lg font-semibold flex items-center gap-2 mb-1">
          <ClipboardList className="w-4 h-4 text-brand-600" /> {isTemplate ? `Rules for “${meta.templateName || ''}”` : tr('Your requirements')}
        </h2>
        <p className="text-sm text-earth-500 dark:text-earth-400">
          {isTemplate
            ? tr('Schools you assign to this template follow these sections instead of your defaults. A section left unset here uses your defaults, and a school can still set its own.')
            : isSchool
            ? tr('Every rule here applies to the students linked to your school. Anything you leave inherited follows your organization, or VolunTrack’s defaults if you have none.')
            : tr('These are the defaults for every school you own. A school that sets its own version of a section keeps it — your changes reach the rest.')}
        </p>
        {!isSchool && meta.schoolCount > 0 && (
          <p className="text-xs text-earth-400 mt-2">
            {meta.overridingSchoolCount > 0
              ? tr('{n} schools — {k} of them override at least one section.', { n: meta.schoolCount, k: meta.overridingSchoolCount })
              : tr('{n} schools.', { n: meta.schoolCount })}
          </p>
        )}
      </Card>

      {SECTIONS.map((section) => (
        <Card key={section}>
          <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
            <div>
              <h3 className="font-semibold">{SECTION_LABELS[section]}</h3>
              <p className="text-xs text-earth-500 dark:text-earth-400">{SECTION_HELP[section]}</p>
              <p className="text-xs text-brand-600 dark:text-brand-400 mt-1">{sourceNote(section)}</p>
            </div>
            {!readOnly && (
              sections[section]
                ? (
                  <button type="button" onClick={() => inherit(section)} className="btn-sm btn-ghost shrink-0">
                    <RotateCcw className="w-3.5 h-3.5 mr-1" /> {isSchool ? tr('Inherit') : tr('Clear')}
                  </button>
                )
                : (
                  <button type="button" onClick={() => override(section)} className="btn-sm btn-secondary shrink-0">
                    {isSchool ? tr('Set our own') : isTemplate ? tr('Set in this template') : tr('Set a default')}
                  </button>
                )
            )}
          </div>

          {sections[section] && (
            <fieldset disabled={readOnly} className="space-y-4">
              {section === 'logRules' && <LogRulesEditor value={sections.logRules} onChange={(c) => patch('logRules', c)} />}
              {section === 'goals' && <GoalsEditor value={sections.goals} onChange={(c) => patch('goals', c)} />}
              {section === 'signIn' && <SignInEditor value={sections.signIn} onChange={(c) => patch('signIn', c)} />}
              {section === 'signatures' && <SignaturesEditor value={sections.signatures} onChange={(c) => patch('signatures', c)} />}
              {section === 'certificates' && <CertificatesEditor value={sections.certificates} onChange={(c) => patch('certificates', c)} />}
              {section === 'awards' && <AwardsEditor value={sections.awards} onChange={(c) => patch('awards', c)} />}
              {section === 'customFields' && (
                <CustomFieldsEditor
                  value={sections.customFields}
                  onChange={(next) => setSections((s) => ({ ...s, customFields: next }))}
                />
              )}
            </fieldset>
          )}
        </Card>
      ))}

      {error && <p className="text-sm text-red-500">{error}</p>}
      {!readOnly && (
        <button type="button" onClick={onSave} disabled={saving} className="btn-primary w-full">
          {saving ? tr('Saving…') : tr('Save requirements')}
        </button>
      )}

      <Toast open={Boolean(toast)} onClose={() => setToast('')}>{toast}</Toast>
    </div>
  )
}

function Check({ label, checked, onChange, help }) {
  return (
    <div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={Boolean(checked)} onChange={(e) => onChange(e.target.checked)} />
        {label}
      </label>
      {help && <p className="text-xs text-earth-400 ml-6">{help}</p>}
    </div>
  )
}

// An empty box is "no limit", which is a different thing from zero — so the
// value is kept as null rather than coerced to a number the rules would then
// enforce.
function NumberBox({ label, value, onChange, placeholder = 'No limit', step = '0.5', min = '0' }) {
  return (
    <div>
      <label className="label">{label}</label>
      <input
        className="input"
        type="number"
        step={step}
        min={min}
        value={value ?? ''}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
      />
    </div>
  )
}

// Hours from past events (#1362): one choice over how far back an entry may
// be dated (src/lib/pastHours.js). A school that set both rules earlier
// keeps both: the lock shows as a line under the days, with Remove.
function PastHoursEditor({ value, onChange }) {
  const mode = pastHoursMode(value)
  const pick = (next) => {
    if (next === 'any') onChange({ maxBackdateDays: null, lockedBefore: null })
    else if (next === 'since') onChange({ maxBackdateDays: null, lockedBefore: value.lockedBefore || schoolYearStart() })
    else onChange({ lockedBefore: null, maxBackdateDays: value.maxBackdateDays ?? 30 })
  }
  const option = (id, label) => (
    <label className="flex items-center gap-2 text-sm cursor-pointer">
      <input type="radio" name="pastHours" checked={mode === id} onChange={() => pick(id)} />
      {label}
    </label>
  )
  return (
    <div className="rounded-xl border border-earth-200 dark:border-white/10 p-3 space-y-2">
      <p className="label mb-0">{tr('Hours from past events')}</p>
      <p className="text-xs text-earth-400">{tr('Some schools count volunteering from any time; others only from this school year or the last few weeks. Students see this rule on Log Hours.')}</p>
      {option('any', tr('Any past date'))}
      {option('since', tr('Only from a date on'))}
      {mode === 'since' && (
        <div className="ml-6 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <input aria-label={tr('Only from a date on')} className="input !w-48 max-w-full" type="date" value={value.lockedBefore || ''} onChange={(e) => onChange({ lockedBefore: e.target.value || null })} />
            <button type="button" className="btn-ghost text-sm" onClick={() => onChange({ lockedBefore: schoolYearStart() })}>{tr('Start of this school year')}</button>
          </div>
          <p className="text-xs text-earth-400">{tr('Students can’t add, edit or delete entries dated before this, e.g. once a semester’s report is done. You can still add hours for them.')}</p>
        </div>
      )}
      {option('within', tr('Only within a number of days of the activity'))}
      {mode === 'within' && (
        <div className="ml-6 space-y-1">
          <div className="flex items-center gap-2">
            <input aria-label={tr('Number of days')} className="input !w-24" type="number" min="1" step="1" value={value.maxBackdateDays ?? ''} onChange={(e) => onChange({ maxBackdateDays: e.target.value === '' ? null : Number(e.target.value) })} />
            <span className="text-sm">{tr('days after the activity')}</span>
          </div>
          {value.lockedBefore && (
            <p className="text-xs text-earth-400">
              {tr('Entries dated before {date} are also locked.', { date: fmtDate(value.lockedBefore) })}{' '}
              <button type="button" className="underline" onClick={() => onChange({ lockedBefore: null })}>{tr('Remove')}</button>
            </p>
          )}
        </div>
      )}
    </div>
  )
}

// How students share a proof link (#1354). Instructions only: a link doesn't
// say who owns the file, so nothing is refused because of these.
function ProofLinkEditor({ value, onChange }) {
  const school = value.proofLinkSharing === 'school'
  return (
    <div className="rounded-xl border border-earth-200 dark:border-white/10 p-3 space-y-3">
      <div>
        <p className="label mb-0">{tr('Proof links')}</p>
        <p className="text-xs text-earth-400">{tr('What students are told when they paste a link to their proof instead of uploading a file.')}</p>
      </div>
      <fieldset className="space-y-1.5">
        <legend className="text-sm mb-1">{tr('Who must be able to open the link')}</legend>
        <label className="flex items-start gap-2 text-sm cursor-pointer">
          <input type="radio" name="proofLinkSharing" className="mt-1" checked={!school} onChange={() => onChange({ proofLinkSharing: 'anyone' })} />
          <span>{tr('Anyone with the link')}</span>
        </label>
        <label className="flex items-start gap-2 text-sm cursor-pointer">
          <input type="radio" name="proofLinkSharing" className="mt-1" checked={school} onChange={() => onChange({ proofLinkSharing: 'school' })} />
          <span>{tr('Only people at our school')}</span>
        </label>
      </fieldset>
      {school && (
        <div>
          <label htmlFor="proofLinkGroup" className="label">{tr('Your school’s name in the Share menu')}</label>
          <input id="proofLinkGroup" className="input" maxLength={80} value={value.proofLinkGroup || ''} placeholder={tr('e.g. Lincoln School District')}
            onChange={(e) => onChange({ proofLinkGroup: e.target.value })} />
          <p className="text-xs text-earth-400 mt-1">{tr('Advisers open these links signed in to their school account, including in Hours to check.')}</p>
        </div>
      )}
      <div>
        <label htmlFor="proofLinkDomain" className="label">{tr('Files must be in a school account at (optional)')}</label>
        <input id="proofLinkDomain" className="input" maxLength={253} value={value.proofLinkDomain || ''} placeholder="yourschool.org"
          onChange={(e) => onChange({ proofLinkDomain: e.target.value.trim().replace(/^@/, '') || null })} />
      </div>
      <div>
        <label htmlFor="proofLinkNote" className="label">{tr('Extra note for students (optional)')}</label>
        <textarea id="proofLinkNote" className="input" rows={2} maxLength={300} value={value.proofLinkNote || ''}
          onChange={(e) => onChange({ proofLinkNote: e.target.value })} />
        <p className="text-xs text-earth-400 mt-1">{tr('Students see this under the link box on Log Hours. VolunTrack can’t see who owns a linked file, so this is a reminder, not a check.')}</p>
      </div>
    </div>
  )
}

function LogRulesEditor({ value, onChange }) {
  const toggleCategory = (cat) => {
    const current = value.allowedCategories || []
    const next = current.includes(cat) ? current.filter((c) => c !== cat) : [...current, cat]
    onChange({ allowedCategories: next })
  }
  return (
    <>
      <div className="grid sm:grid-cols-2 gap-2">
        <Check label={tr('Require a proof file')} checked={value.proofRequired} onChange={(v) => onChange({ proofRequired: v })} />
        <Check label={tr('Require a supervisor name and email')} checked={value.supervisorRequired} onChange={(v) => onChange({ supervisorRequired: v })} />
        <Check label={tr('Require a location')} checked={value.locationRequired} onChange={(v) => onChange({ locationRequired: v })} />
        <Check label={tr('Require the organization name')} checked={value.orgNameRequired} onChange={(v) => onChange({ orgNameRequired: v })} />
        <Check label={tr('Let students log hours for future dates')} help={tr('Off: only today or earlier. On: students can log planned volunteering ahead of time, up to a year.')} checked={Boolean(value.allowFutureHours)} onChange={(v) => onChange({ allowFutureHours: v })} />
      </div>
      <div className="grid sm:grid-cols-2 gap-4">
        <NumberBox label={tr('Minimum hours per entry')} value={value.minHoursPerEntry} onChange={(v) => onChange({ minHoursPerEntry: v })} placeholder={tr('No minimum')} />
        <NumberBox label={tr('Maximum hours per entry')} value={value.maxHoursPerEntry} onChange={(v) => onChange({ maxHoursPerEntry: v })} />
        <NumberBox label={tr('Maximum hours on one day')} value={value.maxHoursPerDay} onChange={(v) => onChange({ maxHoursPerDay: v })} />
        <NumberBox label={tr('Minimum description length')} value={value.notesMinLength || null} onChange={(v) => onChange({ notesMinLength: v || 0 })} step="1" placeholder={tr('No minimum')} />
      </div>
      <PastHoursEditor value={value} onChange={onChange} />
      <ApprovedPlacesEditor value={value.approvedPlaces || []} onChange={(approvedPlaces) => onChange({ approvedPlaces })} />
      <ProofLinkEditor value={value} onChange={onChange} />
      {/* Auto-approve rules (#706). */}
      <div className="rounded-xl border border-earth-200 dark:border-white/10 p-3 space-y-2">
        <p className="label mb-0">{tr('Approve automatically')}</p>
        <p className="text-xs text-earth-400">{tr('Entries that meet a rule are approved as soon as they are saved, so advisers only check the rest. Each one is marked as automatic in the approval history.')}</p>
        <label className="flex items-start gap-2 text-sm cursor-pointer">
          <input type="checkbox" className="mt-1" checked={Boolean(value.autoApproveSignedInPerson)} onChange={(e) => onChange({ autoApproveSignedInPerson: e.target.checked })} />
          <span>{tr('When a supervisor signed in person on the student’s device')}</span>
        </label>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>{tr('When the place is on your approved list and the entry is at most')}</span>
          <input className="input w-20 py-1" type="number" min="0.25" max="24" step="0.25" value={value.autoApproveMaxHours ?? ''} placeholder={tr('Off')}
            onChange={(e) => onChange({ autoApproveMaxHours: e.target.value === '' ? null : Number(e.target.value) })} aria-label={tr('Maximum hours to approve automatically')} />
          <span>{tr('hours')}</span>
        </div>
        {value.autoApproveMaxHours > 0 && !(value.approvedPlaces || []).length && (
          <p className="text-xs text-amber-500">{tr('Add approved places above for this rule to work.')}</p>
        )}
      </div>
      <div>
        <label className="label">{tr('Allowed categories')}</label>
        <p className="text-xs text-earth-400 mb-2">{tr('Leave all unchecked to accept every category.')}</p>
        <div className="flex flex-wrap gap-2">
          {ACTIVITY_CATEGORIES.map((cat) => {
            const on = (value.allowedCategories || []).includes(cat)
            return (
              <button
                type="button"
                key={cat}
                onClick={() => toggleCategory(cat)}
                className={`btn-sm ${on ? 'btn-primary' : 'btn-ghost'}`}
              >
                {cat}
              </button>
            )
          })}
        </div>
      </div>
    </>
  )
}

// Approved places (#591): one per line. Kept as typed while editing, so a new
// line isn't swallowed before the next name is written.
function ApprovedPlacesEditor({ value, onChange }) {
  const [text, setText] = useState(() => value.join('\n'))
  const count = text.split('\n').map((l) => l.trim()).filter(Boolean).length
  return (
    <div>
      <label className="label" htmlFor="approved-places">{tr('Approved places')}</label>
      <p className="text-xs text-earth-400 mb-2">
        {tr('One per line. Hours from anywhere else still go in, but they\'re flagged in Students → Hours to check so you can look at them first. Leave empty to accept every place.')}
      </p>
      <textarea
        id="approved-places"
        className="input min-h-[110px] text-sm"
        placeholder={'Riverside Food Bank\nCity Animal Shelter\nLincoln Public Library'}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          onChange(e.target.value.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 200))
        }}
      />
      <p className="text-xs text-earth-400 mt-1">{count === 1 ? tr('1 place') : tr('{n} places', { n: count })}{count > 200 ? ` ${tr('(only the first 200 are kept)')}` : ''}</p>
    </div>
  )
}

function GoalsEditor({ value, onChange }) {
  const grades = Object.entries(value.byGrade || {})
  const setGrade = (grade, hours) => onChange({ byGrade: { ...(value.byGrade || {}), [grade]: hours } })
  const removeGrade = (grade) => {
    const next = { ...(value.byGrade || {}) }
    delete next[grade]
    onChange({ byGrade: next })
  }
  return (
    <>
      <div className="grid sm:grid-cols-2 gap-4">
        <NumberBox label={tr('Total hours required')} value={value.totalHours} onChange={(v) => onChange({ totalHours: v })} placeholder={tr('None')} />
        <div>
          <label className="label">{tr('Deadline')}</label>
          <input aria-label={tr('Deadline')} className="input" type="date" value={value.deadline || ''} onChange={(e) => onChange({ deadline: e.target.value || null })} />
        </div>
      </div>
      <div>
        <label className="label">{tr('Grades at your school')}</label>
        <p className="text-xs text-earth-400 mb-2">
          {tr('Tick the grades you have, e.g. only 9th, or 10th–12th. Students then pick from these, must pick one to join, and “New school year” moves your top grade on. Leave all unticked to allow any grade.')}
        </p>
        <div className="flex flex-wrap gap-2">
          {SCHOOL_GRADES.map((g) => {
            const on = (value.grades || []).includes(g)
            return (
              <button
                key={g}
                type="button"
                aria-pressed={on}
                onClick={() => onChange({ grades: on ? value.grades.filter((x) => x !== g) : SCHOOL_GRADES.filter((x) => x === g || (value.grades || []).includes(x)) })}
                className={`btn-sm ${on ? 'btn-primary' : 'btn-ghost'}`}
              >
                {gradeOptionLabel(g)}
              </button>
            )
          })}
        </div>
      </div>
      <div>
        <label className="label">{tr('Note to students')}</label>
        <input aria-label={tr('Note to students')} className="input" maxLength={300} value={value.note || ''} onChange={(e) => onChange({ note: e.target.value })} placeholder={tr('Due before senior year begins.')} />
      </div>
      <div>
        <label className="label">{tr('Per-grade overrides')}</label>
        <p className="text-xs text-earth-400 mb-2">
          {tr('A student in one of these grades is held to its number instead of the total above.')}
        </p>
        <div className="space-y-2">
          {grades.map(([grade, hours]) => (
            <div key={grade} className="flex items-center gap-2">
              <span className="text-sm w-24">{gradeLabel(grade)}</span>
              <input
                className="input flex-1"
                type="number"
                min="0"
                step="0.5"
                value={hours}
                onChange={(e) => setGrade(grade, e.target.value === '' ? 0 : Number(e.target.value))}
              />
              <button type="button" onClick={() => removeGrade(grade)} className="btn-sm btn-ghost text-red-500">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
        <AddGrade existing={value.byGrade || {}} onAdd={(grade) => setGrade(grade, value.totalHours || 0)} />
      </div>
      <CategoryMinimums value={value.byCategory || {}} onChange={(byCategory) => onChange({ byCategory })} />
      <TermGoals value={value.terms || []} onChange={(terms) => onChange({ terms })} />
    </>
  )
}

// Term goals (#658): the year split into terms, each with its own hours, so a
// student who falls behind in the fall shows up before spring.
function TermGoals({ value, onChange }) {
  const set = (i, patch) => onChange(value.map((t, j) => (j === i ? { ...t, ...patch } : t)))
  const add = () => {
    const last = value[value.length - 1]
    // eslint-disable-next-line no-restricted-syntax -- UTC on purpose: day after a YYYY-MM-DD string, not "today"
    const start = last?.end ? new Date(new Date(`${last.end}T00:00:00Z`).getTime() + 86400000).toISOString().slice(0, 10) : ''
    onChange([...value, { name: value.length === 0 ? tr('Fall') : value.length === 1 ? tr('Spring') : '', hours: 10, start, end: '' }])
  }
  return (
    <div>
      <label className="label">{tr('Term goals')}</label>
      <p className="text-xs text-earth-400 mb-2">
        {tr('Split the year into terms, each with its own hours. Students see this term’s progress, and you see who is behind this term. Hours count toward the term they were logged in.')}
      </p>
      <div className="space-y-2">
        {value.map((t, i) => (
          <div key={i} className="grid grid-cols-2 sm:grid-cols-[1fr_6rem_9rem_9rem_auto] gap-2 items-center">
            <input className="input" value={t.name} maxLength={40} placeholder={tr('Term name')} aria-label={tr('Term name')} onChange={(e) => set(i, { name: e.target.value })} />
            <input className="input" type="number" min="0.5" step="0.5" value={t.hours ?? ''} aria-label={tr('Hours')} onChange={(e) => set(i, { hours: e.target.value === '' ? null : Number(e.target.value) })} />
            <input className="input" type="date" value={t.start || ''} aria-label={tr('Starts')} onChange={(e) => set(i, { start: e.target.value })} />
            <input className="input" type="date" value={t.end || ''} aria-label={tr('Ends')} onChange={(e) => set(i, { end: e.target.value })} />
            <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} className="btn-sm btn-ghost text-red-500" aria-label={tr('Remove')}>
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
      {value.length < 6 && (
        <button type="button" className="btn-sm btn-ghost mt-2" onClick={add}>{tr('+ Add a term')}</button>
      )}
    </div>
  )
}

// Minimum hours by type (#561): "at least 10 of the hours in Education &
// Tutoring". They count toward the total above, not on top of it.
function CategoryMinimums({ value, onChange }) {
  const rows = Object.entries(value)
  const unused = ACTIVITY_CATEGORIES.filter((c) => value[c] == null)
  const set = (category, hours) => onChange({ ...value, [category]: hours })
  const remove = (category) => {
    const next = { ...value }
    delete next[category]
    onChange(next)
  }
  return (
    <div>
      <label className="label">{tr('Minimum hours by type')}</label>
      <p className="text-xs text-earth-400 mb-2">
        {tr('At least this many of a student’s hours must be of one type. They count toward the total, not on top of it.')}
      </p>
      <div className="space-y-2">
        {rows.map(([category, hours]) => (
          <div key={category} className="flex items-center gap-2">
            <span className="text-sm flex-1 min-w-0 truncate">{category}</span>
            <input
              className="input w-28"
              type="number"
              min="0.5"
              step="0.5"
              value={hours ?? ''}
              onChange={(e) => set(category, e.target.value === '' ? null : Number(e.target.value))}
              aria-label={`Minimum hours of ${category}`}
            />
            <span className="text-xs text-earth-400">hours</span>
            <button type="button" onClick={() => remove(category)} className="btn-sm btn-ghost text-red-500" aria-label={`Remove ${category}`}>
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
      {unused.length > 0 && (
        <select
          className="input w-auto mt-2"
          value=""
          onChange={(e) => { if (e.target.value) set(e.target.value, 5) }}
          aria-label={tr('Add a type')}
        >
          <option value="">{tr('+ Add a type…')}</option>
          {unused.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      )}
    </div>
  )
}

function AddGrade({ existing, onAdd }) {
  const [grade, setGrade] = useState('')
  return (
    <div className="flex gap-2 mt-2">
      <input
        className="input flex-1"
        placeholder={tr('Grade (e.g. 11, Junior, Year 12)')}
        value={grade}
        onChange={(e) => setGrade(e.target.value)}
      />
      <button
        type="button"
        className="btn-sm btn-secondary"
        // By the normalized grade: "Junior" is grade 11, and adding it again
        // used to reset an existing grade 11 override to the default.
        disabled={!grade.trim() || Object.hasOwn(existing, gradeKey(grade) ?? grade.trim())}
        onClick={() => { onAdd(gradeKey(grade)); setGrade('') }}
      >
        <Plus className="w-3.5 h-3.5 mr-1" />{' '}{tr('Add')}
      </button>
    </div>
  )
}

function SignInEditor({ value, onChange }) {
  return (
    <>
      <Check
        label={tr('Students must sign in with our school account (SSO)')}
        checked={value.ssoOnly}
        onChange={(v) => onChange({ ssoOnly: v })}
        help="Password sign-in is refused for these accounts. Set up the connection on the Sign-in tab first, or nobody can get in."
      />
      <Check
        label={tr('Students must give their school ID number when they join')}
        checked={!!value.requireStudentId}
        onChange={(v) => onChange({ requireStudentId: v })}
        help={tr('Asked when they join with your school code. You can then ask for it, for example before making an inactive account active again.')}
      />
      <div>
        <label className="label">{tr('Allowed email domains')}</label>
        <p className="text-xs text-earth-400 mb-2">
          {tr('Comma-separated, e.g. {example}. Only accounts on these domains can join with your school code. Students already linked keep their access.', { example: 'school.edu' })}
        </p>
        <input
          className="input"
          value={(value.allowedEmailDomains || []).join(', ')}
          onChange={(e) => onChange({
            allowedEmailDomains: e.target.value.split(',').map((d) => d.trim()).filter(Boolean),
          })}
          placeholder={tr('school.edu, students.school.edu')}
        />
      </div>
    </>
  )
}

const AWARD_PRESET = [
  { name: 'Bronze', hours: 25 },
  { name: 'Silver', hours: 50 },
  { name: 'Gold', hours: 100 },
]
const MAX_LEVELS = 6

// Award levels (#559). Rows are edited as typed and tidied on save by the
// server (sorted by hours, blanks dropped), so a half-typed row isn't lost.
function AwardsEditor({ value, onChange }) {
  const levels = value.levels || []
  const setLevels = (next) => onChange({ levels: next })
  const update = (i, key, v) => setLevels(levels.map((l, j) => (j === i ? { ...l, [key]: v } : l)))
  return (
    <>
      {levels.length === 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-sm text-earth-500">
          {tr('No levels yet.')}
          <button type="button" className="btn-sm btn-secondary" onClick={() => setLevels(AWARD_PRESET)}>{tr('Use Bronze, Silver, Gold')}</button>
        </div>
      ) : (
        <div className="space-y-2">
          {levels.map((l, i) => (
            <div key={i} className="flex items-center gap-2">
              <input className="input flex-1" placeholder={tr('Level name')} maxLength={40} value={l.name} onChange={(e) => update(i, 'name', e.target.value)} aria-label={`Level ${i + 1} name`} />
              <input className="input w-28" type="number" min="0.5" step="0.5" placeholder={tr('Hours')} value={l.hours ?? ''} onChange={(e) => update(i, 'hours', e.target.value === '' ? null : Number(e.target.value))} aria-label={`Level ${i + 1} hours`} />
              <span className="text-xs text-earth-400">hours</span>
              <button type="button" className="p-2 text-red-400 hover:text-red-300" onClick={() => setLevels(levels.filter((_, j) => j !== i))} aria-label={`Remove level ${i + 1}`}>
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
      {levels.length > 0 && levels.length < MAX_LEVELS && (
        <button type="button" className="btn-sm btn-ghost" onClick={() => setLevels([...levels, { name: '', hours: null }])}>
          <Plus className="w-3.5 h-3.5 mr-1" />{' '}{tr('Add a level')}
        </button>
      )}
      <p className="text-xs text-earth-400">{tr('Hours count the same way as your requirement: everything logged except rejected entries.')}</p>
    </>
  )
}

const SIGN_STYLE_OPTIONS = [
  { value: 'typed', label: tr('Typed name'), help: tr('The signer’s name in a handwriting-style font.') },
  { value: 'drawn', label: tr('Draw a signature'), help: tr('Sign once below; it prints on every certificate.') },
  { value: 'blank', label: tr('Sign by hand'), help: tr('Leaves a blank line to sign each printed copy with a pen.') },
]

// Blank fields fall back when printing (src/lib/export.js): the school's name
// signs as "Adviser", under the usual heading and thank-you line.
function CertificatesEditor({ value, onChange }) {
  const style = value.signStyle || 'typed'
  const [padKey, setPadKey] = useState(0)
  // A drawn signature belongs to the person who drew it: a new name (say, a
  // new principal) clears it, so certificates never pair one person's name
  // with another's signature.
  const [newSigner, setNewSigner] = useState(false)
  const onPhoneSigned = useCallback((img) => {
    onChange({ signatureImage: img })
    setNewSigner(false)
    setPadKey((k) => k + 1)
  }, [onChange])
  const setField = (key, text) => {
    if (key === 'signerName' && value.signatureImage) {
      onChange({ signerName: text, signatureImage: '' })
      setNewSigner(true)
      setPadKey((k) => k + 1)
      return
    }
    if (key === 'signatureImage' && text) setNewSigner(false)
    onChange({ [key]: text })
  }
  const field = (key, label, placeholder, max) => (
    <div>
      <label className="label">{tr(label)}</label>
      <input aria-label={tr(label)}
        className="input"
        value={value[key] || ''}
        maxLength={max}
        onChange={(e) => setField(key, e.target.value)}
        placeholder={tr(placeholder)}
      />
    </div>
  )
  const name = value.signerName?.trim() || tr('Your school’s name')
  const title = value.signerTitle?.trim() || 'Adviser'
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        {field('signerName', 'Signed by', 'e.g. Dr. Maria Lopez (blank: your school’s name)', 80)}
        {field('signerTitle', 'Their title', 'e.g. Principal (blank: Adviser)', 60)}
      </div>
      <div>
        <label className="label">{tr('How it’s signed')}</label>
        <div className="space-y-2">
          {SIGN_STYLE_OPTIONS.map((opt) => (
            <label key={opt.value} className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                name="certificate-sign-style"
                className="mt-1"
                checked={style === opt.value}
                onChange={() => onChange({ signStyle: opt.value })}
              />
              <span>
                {opt.label}
                <span className="block text-xs text-earth-400">{opt.help}</span>
              </span>
            </label>
          ))}
        </div>
      </div>
      {style === 'drawn' && (
        <>
          {/* Remounted on a phone signature so the pad shows the new drawing. */}
          {newSigner && style === 'drawn' && (
            <p className="text-xs text-amber-600 dark:text-amber-400">{tr('New signer: the old signature was removed. Draw theirs below, or use the phone QR code.')}</p>
          )}
          <SignaturePad key={padKey} value={value.signatureImage || ''} onChange={(img) => setField('signatureImage', img)} />
          <PhoneSignQr signerName={value.signerName || ''} onSigned={onPhoneSigned} />
        </>
      )}
      {field('title', 'Certificate heading', 'Blank: your school’s name', 80)}
      {field('note', 'Closing line', 'Thank you for serving your community.', 200)}
      <div className="rounded-xl border border-earth-200 dark:border-earth-700 bg-white p-3 text-center text-xs text-earth-500">
        {style === 'typed' && <p className="font-serif italic text-base text-brand-700">{name}</p>}
        {style === 'drawn' && (value.signatureImage
          ? <img src={value.signatureImage} alt="" className="mx-auto h-12 w-auto" />
          : <p className="h-12 grid place-items-center">{tr('Draw the signature above')}</p>)}
        {style === 'blank' && <div className="h-12" />}
        <p className="mx-auto mt-1 w-56 border-t border-earth-400 pt-1">{style === 'typed' ? title : `${name}, ${title}`}</p>
      </div>
    </>
  )
}

const SIGNATURE_MODE_OPTIONS = [
  { value: 'none', label: tr('No signature needed'), help: tr('Students log hours as usual.') },
  { value: 'signature', label: tr('Signature required'), help: tr('Each entry is signed on screen before it is saved or approved.') },
  { value: 'paperForm', label: tr('Our own form'), help: tr('Students fill in your form, or print it, get it signed and upload it.') },
]

const SIGNER_OPTIONS = [
  { value: 'supervisor', label: tr('Supervisor') },
  { value: 'student', label: tr('Student') },
  { value: 'both', label: tr('Both') },
]

function SignaturesEditor({ value, onChange }) {
  const linkKind = classifyFormUrl((value.formUrl || '').trim())?.kind
  return (
    <>
      <div>
        <label className="label">{tr('What each entry needs')}</label>
        <div className="space-y-2">
          {SIGNATURE_MODE_OPTIONS.map((opt) => (
            <label key={opt.value} className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                name="signature-mode"
                className="mt-1"
                checked={value.mode === opt.value}
                onChange={() => onChange({ mode: opt.value })}
              />
              <span>
                {opt.label}
                <span className="block text-xs text-earth-400">{opt.help}</span>
              </span>
            </label>
          ))}
        </div>
      </div>

      {value.mode !== 'none' && (
        <div>
          <label className="label">{tr('Who signs')}</label>
          <div className="flex flex-wrap gap-2">
            {SIGNER_OPTIONS.map((opt) => (
              <button
                type="button"
                key={opt.value}
                onClick={() => onChange({ signer: opt.value })}
                className={`btn-sm ${value.signer === opt.value ? 'btn-primary' : 'btn-ghost'}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {value.mode === 'signature' && (
            <p className="text-xs text-earth-400 mt-2">
              {value.signer === 'student' && tr('Students sign on the Log Hours form before they can save.')}
              {value.signer === 'supervisor' && tr('Students must name a supervisor, who gets an emailed link and signs there to approve.')}
              {value.signer === 'both' && tr('Students sign on the form, and their supervisor signs on the emailed link to approve.')}
            </p>
          )}
        </div>
      )}

      {value.mode === 'paperForm' && (
        <div>
          <label className="label">{tr('Link to your form')}</label>
          <input aria-label={tr('Link to your form')}
            className="input"
            type="url"
            value={value.formUrl || ''}
            onChange={(e) => onChange({ formUrl: e.target.value })}
            placeholder="https://docs.google.com/forms/d/e/…/viewform"
          />
          <p className="text-xs text-earth-400 mt-1">
            {linkKind === 'embed'
              ? tr('Google Form — students fill it in right on the Log Hours page, then tick a box to say they sent it.')
              : tr('A Google Form opens right on the Log Hours page. Any other link (a PDF, a doc) is something students download, get signed, and upload. Leave blank if they get the form in class.')}
          </p>
          {linkKind === 'editor' && (
            <p className="text-xs text-amber-500 mt-1">
              {tr('This looks like the link for editing the form. Use Send → link in Google Forms instead, so students can fill it in.')}
            </p>
          )}
          {linkKind === 'short' && (
            <p className="text-xs text-amber-500 mt-1">
              {tr('Short forms.gle links can’t open inside VolunTrack. Paste the full docs.google.com link to keep students on the page.')}
            </p>
          )}
        </div>
      )}

      {value.mode !== 'none' && (
        <div>
          <label className="label">{tr('Note to students (optional)')}</label>
          <input aria-label={tr('Note to students (optional)')}
            className="input"
            maxLength={300}
            value={value.note || ''}
            onChange={(e) => onChange({ note: e.target.value })}
            placeholder={tr('Your supervisor must sign in blue or black ink.')}
          />
        </div>
      )}
    </>
  )
}

function CustomFieldsEditor({ value, onChange }) {
  const fields = Array.isArray(value) ? value : []
  const update = (index, changes) =>
    onChange(fields.map((f, i) => (i === index ? { ...f, ...changes } : f)))
  const remove = (index) => onChange(fields.filter((_, i) => i !== index))
  const add = () => onChange([...fields, { key: '', label: '', type: 'text', required: false, help: '', options: [] }])

  return (
    <>
      <div className="space-y-3">
        {fields.map((field, index) => (
          <div key={index} className="rounded-xl border border-white/10 bg-white/5 p-3 space-y-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="label">{tr('Question')}</label>
                <input aria-label={tr('Question')}
                  className="input"
                  maxLength={80}
                  value={field.label}
                  onChange={(e) => update(index, { label: e.target.value })}
                  placeholder={tr('Advisor name')}
                />
              </div>
              <div>
                <label className="label">{tr('Answer type')}</label>
                <select aria-label={tr('Answer type')} className="input" value={field.type} onChange={(e) => update(index, { type: e.target.value })}>
                  {CUSTOM_FIELD_TYPES.map((t) => <option key={t} value={t}>{FIELD_TYPE_LABELS[t] || t}</option>)}
                </select>
              </div>
            </div>
            {field.type === 'select' && (
              <div>
                <label className="label">{tr('Choices')}</label>
                <input aria-label={tr('Choices')}
                  className="input"
                  value={(field.options || []).join(', ')}
                  onChange={(e) => update(index, { options: e.target.value.split(',').map((o) => o.trim()).filter(Boolean) })}
                  placeholder={tr('First period, Second period, Third period')}
                />
                <p className="text-xs text-earth-400 mt-1">{tr('Comma-separated. A question with no choices is dropped when you save.')}</p>
              </div>
            )}
            <div>
              <label className="label">{tr('Helper text (optional)')}</label>
              <input aria-label={tr('Helper text (optional)')} className="input" maxLength={200} value={field.help || ''} onChange={(e) => update(index, { help: e.target.value })} />
            </div>
            <div className="flex items-center justify-between">
              <Check label={tr('Required')} checked={field.required} onChange={(v) => update(index, { required: v })} />
              <button type="button" onClick={() => remove(index)} className="btn-sm btn-ghost text-red-500">
                <Trash2 className="w-3.5 h-3.5 mr-1" />{' '}{tr('Remove')}
              </button>
            </div>
          </div>
        ))}
      </div>
      <button type="button" onClick={add} className="btn-sm btn-secondary">
        <Plus className="w-3.5 h-3.5 mr-1" />{' '}{tr('Add a question')}
      </button>
    </>
  )
}
