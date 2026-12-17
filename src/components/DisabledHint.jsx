// The disabled state (#1547): a locked button says why, right under it,
// instead of leaving people to guess. Shown only while `when` is true.
export default function DisabledHint({ when, children, className = '' }) {
  if (!when) return null
  return <p className={`fade-in-up text-xs text-earth-500 dark:text-earth-400 mt-1.5 ${className}`}>{children}</p>
}
