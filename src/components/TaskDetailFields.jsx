import { tr } from '@/lib/i18n.js'
import DayOfFields from '@/components/DayOfFields.jsx'
import ChoiceButtons from '@/components/ChoiceButtons.jsx'

const AGE_CHOICES = [10, 12, 13, 14, 16, 18, 21]

// The optional task details (#426) on My Tasks' post and edit forms: online,
// minimum age, wheelchair access and a short note, plus outdoor (#435) and
// whether volunteers may bring guests (#439). `value` holds minAge ('' for
// none), isOnline, wheelchairAccessible, accessibilityNote, isOutdoor and
// allowGuests;
// `onChange` gets the fields that changed.
export default function TaskDetailFields({ value, onChange, idPrefix = 'task' }) {
  const ages = value.minAge && !AGE_CHOICES.includes(Number(value.minAge)) ? [...AGE_CHOICES, Number(value.minAge)].sort((a, b) => a - b) : AGE_CHOICES
  return (
    <div className="space-y-2">
      {!value.isOnline && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={Boolean(value.isOutdoor)} onChange={(e) => onChange({ isOutdoor: e.target.checked })} />
          {tr('Outdoor task — volunteers see the weather forecast')}
        </label>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div>
          <label className="label text-xs" htmlFor={`${idPrefix}-min-age`}>{tr('Minimum age')}</label>
          <select id={`${idPrefix}-min-age`} className="input" value={value.minAge} onChange={(e) => onChange({ minAge: e.target.value })}>
            <option value="">{tr('Any age')}</option>
            {ages.map((n) => <option key={n} value={String(n)}>{tr('{n}+', { n })}</option>)}
          </select>
        </div>
        <div>
          <span className="label text-xs" id={`${idPrefix}-wheelchair-label`}>{tr('Wheelchair accessible')}</span>
          <ChoiceButtons
            id={`${idPrefix}-wheelchair`}
            labelledBy={`${idPrefix}-wheelchair-label`}
            options={[
              { value: 'unknown', label: tr("Don't know") },
              { value: 'yes', label: tr('Yes') },
              { value: 'no', label: tr('No') },
            ]}
            value={value.wheelchairAccessible || 'unknown'}
            onChange={(wheelchairAccessible) => onChange({ wheelchairAccessible })}
          />
        </div>
      </div>
      <input
        className="input"
        maxLength={200}
        aria-label={tr('Accessibility note')}
        placeholder={tr('Accessibility note (optional), e.g. step-free entrance at the side')}
        value={value.accessibilityNote}
        onChange={(e) => onChange({ accessibilityNote: e.target.value })}
      />
      <DayOfFields value={value} onChange={onChange} />
      {/* Group sign-ups (#439). */}
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={Boolean(value.allowGuests)} onChange={(e) => onChange({ allowGuests: e.target.checked })} />
        <span>
          {tr('Volunteers can bring up to 3 guests')}
          <span className="block text-xs text-earth-500">{tr("Each guest takes a spot. Guests' hours aren't recorded in VolunTrack.")}</span>
        </span>
      </label>
      {/* Minimum stay (#668): checking out sooner sends the hours to the organizer. */}
      <label className="text-sm block">
        <span className="block mb-1">{tr('Minimum stay for hours to count')}</span>
        <select className="input" value={value.minStayMinutes ?? ''} onChange={(e) => onChange({ minStayMinutes: e.target.value })}>
          <option value="">{tr('No minimum')}</option>
          {[30, 60, 90, 120, 180, 240].map((m) => <option key={m} value={String(m)}>{m < 60 ? tr('{n} minutes', { n: m }) : tr('{n} hours', { n: m / 60 })}</option>)}
        </select>
        <span className="block text-xs text-earth-500 mt-1">{tr('Someone who checks out sooner still gets an entry, but you approve or reject it on My Tasks.')}</span>
      </label>
      {/* A parent must come with young volunteers (#649). */}
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={Boolean(value.youngNeedParent)} onChange={(e) => onChange({ youngNeedParent: e.target.checked })} />
        <span>
          {tr('A parent must come with volunteers in 5th grade or younger')}
          <span className="block text-xs text-earth-500">{tr('They’ll tell you which parent or guardian is coming when they sign up.')}</span>
        </span>
      </label>
    </div>
  )
}

// The "Online task" checkbox, kept separate so the form can put it next to
// the location (which it makes optional).
export function OnlineToggle({ checked, onChange }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {tr('Online task — no address needed')}
    </label>
  )
}
