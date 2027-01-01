import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { setMenuOrigin } from '@/lib/menuOrigin.js'
import { ChevronDown, MoreHorizontal } from 'lucide-react'
import { tr } from '@/lib/i18n.js'
import { usePresence } from '@/hooks/usePresence.js'

// A "More" button that opens a short menu of less-used actions (#1627), so a
// row keeps only its main buttons in view. `items` is a list of
// { key, label, icon, onClick, danger, disabled, title }; falsy entries are
// skipped, so callers can write `cond && { … }`. Danger items (like Cancel)
// are drawn in red and always listed last, after a line.
// Keyboard: Enter/Space/Down opens it, arrows move, Escape closes.
export default function ActionMenu({ items, label, className = '', buttonClassName = 'btn-sm btn-ghost', disabled = false }) {
  const list = (items || []).filter(Boolean)
  const safe = list.filter((i) => !i.danger)
  const danger = list.filter((i) => i.danger)
  const ordered = [...safe, ...danger]
  const [open, setOpen] = useState(false)
  const wrap = useRef(null)
  const itemRefs = useRef([])
  const menuId = useId()
  // Opens in about 250 ms, closes in about 150 ms (#1822).
  const { mounted, closing } = usePresence(open)
  const menuRef = useRef(null)
  // The menu grows out of the button that opened it.
  useLayoutEffect(() => { if (mounted) setMenuOrigin(menuRef.current, wrap.current?.querySelector('button')) }, [mounted])

  useEffect(() => {
    if (!open) return undefined
    const away = (e) => { if (wrap.current && !wrap.current.contains(e.target)) setOpen(false) }
    const esc = (e) => { if (e.key === 'Escape') { setOpen(false); wrap.current?.querySelector('button')?.focus() } }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    // Focus the first item, so the keyboard lands in the menu.
    requestAnimationFrame(() => itemRefs.current.find((b) => b && !b.disabled)?.focus())
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc) }
  }, [open])

  if (ordered.length === 0) return null

  const move = (e, idx) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const n = ordered.length
    for (let step = 1; step <= n; step += 1) {
      const next = (idx + (e.key === 'ArrowDown' ? step : -step) + n) % n
      const b = itemRefs.current[next]
      if (b && !b.disabled) { b.focus(); return }
    }
  }

  return (
    <div ref={wrap} className={`relative inline-block ${className}`}>
      <button
        type="button"
        className={`${buttonClassName} inline-flex items-center gap-1`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true) } }}
      >
        <MoreHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
        {label || tr('More')}
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {mounted && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          className={`menu-pop ${closing ? 'is-closing' : ''} absolute end-0 z-40 mt-1 min-w-[13rem] max-w-[80vw] rounded-xl border border-earth-200 dark:border-white/10 bg-white dark:bg-[#132019] shadow-xl py-1`}
          aria-hidden={closing || undefined}
        >
          {ordered.map((item, idx) => {
            const Icon = item.icon
            const firstDanger = item.danger && idx === safe.length && safe.length > 0
            return (
              <div key={item.key || item.label}>
                {firstDanger && <div className="my-1 border-t border-earth-200 dark:border-white/10" role="separator" />}
                <button
                  ref={(el) => { itemRefs.current[idx] = el }}
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  title={item.title}
                  onKeyDown={(e) => move(e, idx)}
                  onClick={() => { setOpen(false); item.onClick?.() }}
                  className={`w-full text-start px-3 py-2 text-sm flex items-center gap-2 disabled:opacity-50 hover:bg-earth-100 dark:hover:bg-white/5 focus:bg-earth-100 dark:focus:bg-white/5 focus:outline-none ${item.danger ? 'text-red-600 dark:text-red-400' : ''}`}
                >
                  {Icon && <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />}
                  <span>{item.label}</span>
                </button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
