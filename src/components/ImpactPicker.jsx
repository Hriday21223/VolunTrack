import { useEffect, useState } from 'react'
import { IMPACT_UNITS, MAX_IMPACT_COUNT, MAX_UNIT_LENGTH, suggestedUnit, unitLabel } from '@/lib/impactCounts.js'
import { tr } from '@/lib/i18n.js'

// "What came of it?" (#1528): an optional count and unit on an entry, which
// the student reports themselves. value is { count, unit } or null.

const OWN = '__own__'

export default function ImpactPicker({ value, category, onChange }) {
  const [own, setOwn] = useState(Boolean(value?.unit) && !IMPACT_UNITS.includes(value.unit))
  const [count, setCount] = useState(value?.count ? String(value.count) : '')
  const [picked, setPicked] = useState(value?.unit || '')
  const unit = picked || (own ? '' : suggestedUnit(category))

  // The form loaded an entry to edit, or was cleared after saving.
  useEffect(() => {
    if (value) {
      setCount(String(value.count))
      setPicked(value.unit)
      setOwn(!IMPACT_UNITS.includes(value.unit))
    } else if (Number(count) >= 1 && unit) {
      setCount('')
      setPicked('')
      setOwn(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the form's value changes
  }, [value?.count, value?.unit])

  const send = (nextCount, nextUnit) => {
    const n = Math.round(Number(nextCount))
    onChange(n >= 1 && n <= MAX_IMPACT_COUNT && nextUnit.trim() ? { count: n, unit: nextUnit.trim().slice(0, MAX_UNIT_LENGTH) } : null)
  }

  return (
    <div>
      <label className="label" htmlFor="impact-count">
        {tr('What came of it?')} <span className="text-earth-400 font-normal">{tr('(optional)')}</span>
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id="impact-count"
          className="input w-28"
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_IMPACT_COUNT}
          placeholder="120"
          value={count}
          onChange={(e) => { setCount(e.target.value); send(e.target.value, unit) }}
        />
        {own ? (
          <input
            aria-label={tr('What you counted')}
            className="input flex-1 min-w-[10rem]"
            maxLength={MAX_UNIT_LENGTH}
            placeholder={tr('e.g. books sorted')}
            value={picked}
            onChange={(e) => { setPicked(e.target.value); send(count, e.target.value) }}
          />
        ) : (
          <select
            aria-label={tr('What you counted')}
            className="input flex-1 min-w-[10rem]"
            value={unit}
            onChange={(e) => {
              if (e.target.value === OWN) { setOwn(true); setPicked(''); send(count, '') } else { setPicked(e.target.value); send(count, e.target.value) }
            }}
          >
            {IMPACT_UNITS.map((u) => <option key={u} value={u}>{unitLabel(u)}</option>)}
            <option value={OWN}>{tr('Something else…')}</option>
          </select>
        )}
      </div>
      <p className="text-xs text-earth-400 mt-1">{tr('Count what you did, like meals packed or dogs walked. It adds up on your Reports page.')}</p>
    </div>
  )
}
