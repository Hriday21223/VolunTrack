import { useId } from 'react'
import { cn } from '@/utils/cn.js'

// A short list of choices shown as a row of buttons instead of a dropdown
// (#1822): with 5 options or fewer every choice is in view and one tap picks
// it. Underneath it is a real radio group (native radios, visually hidden),
// so Tab enters it, the arrow keys move the choice, screen readers announce
// "radio button, 2 of 3", and `required` works with the form like a select.
//
// options: strings, or { value, label, disabled }. value is always a string.
// Give it a visible label with `labelledBy` (the label's id) or `label`.

// When to use it: fitsChoiceButtons() in src/lib/choiceButtons.js.

export default function ChoiceButtons({
  options,
  value,
  onChange,
  name,
  label,
  labelledBy,
  required = false,
  disabled = false,
  size = 'md',
  id,
  className,
}) {
  const auto = useId()
  const group = name || `choice-${auto}`
  const list = (options || []).map((o) => (typeof o === 'object' && o !== null
    ? { value: String(o.value), label: o.label ?? String(o.value), disabled: Boolean(o.disabled) }
    : { value: String(o), label: String(o), disabled: false }))
  const current = value == null ? '' : String(value)
  return (
    <div
      id={id}
      role="radiogroup"
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      aria-required={required || undefined}
      aria-disabled={disabled || undefined}
      className={cn('choice-buttons', size === 'sm' && 'choice-buttons-sm', className)}
    >
      {list.map((o) => (
        <label key={o.value} className="choice-button" data-disabled={disabled || o.disabled || undefined}>
          <input
            type="radio"
            className="sr-only"
            name={group}
            value={o.value}
            checked={current === o.value}
            disabled={disabled || o.disabled}
            required={required}
            onChange={() => onChange?.(o.value)}
          />
          <span>{o.label}</span>
        </label>
      ))}
    </div>
  )
}
