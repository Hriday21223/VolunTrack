import { Link } from 'react-router-dom'

// A dashboard tab (#1193). With `to` it is a link, so Cmd/Ctrl-click, a
// middle click or "Open in new tab" opens that tab in a new browser tab and
// leaves this one where it is; a plain click switches tabs as before (the
// page reads its tab from the address). Without `to` (a tab that has no
// address of its own) it stays a button that calls onSelect.
export default function TabLink({ to, onSelect, children, ...rest }) {
  if (to) return <Link to={to} {...rest}>{children}</Link>
  return <button type="button" onClick={onSelect} {...rest}>{children}</button>
}
