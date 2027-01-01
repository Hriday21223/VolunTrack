// Origin-aware menus: a menu or panel grows out of the button that opened
// it. Sets --menu-origin (used by .menu-pop in index.css) to the button's
// centre, measured from the menu's own box.
export function setMenuOrigin(menu, trigger) {
  if (!menu || !trigger) return
  const m = menu.getBoundingClientRect()
  const t = trigger.getBoundingClientRect()
  const x = Math.max(0, Math.min(m.width, t.left + t.width / 2 - m.left))
  const y = t.top + t.height / 2 < m.top ? 'top' : 'bottom'
  menu.style.setProperty('--menu-origin', `${Math.round(x)}px ${y}`)
}
