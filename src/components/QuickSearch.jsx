import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CornerDownLeft, Search } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth.jsx'
import { destinationsFor, searchDestinations } from '@/lib/quickSearch.js'
import { tr } from '@/lib/i18n.js'
import { QUICK_SEARCH_SHORTCUT, QUICK_SEARCH_OPEN_EVENT } from '@/lib/quickSearchOpen.js'
import { useAdminNav, loadAdminTabs, visibleGroups } from '@/lib/adminNav.js'

const SHORTCUT = QUICK_SEARCH_SHORTCUT
const OPEN_EVENT = QUICK_SEARCH_OPEN_EVENT

// Quick search: a magnifier in the header, and Ctrl/⌘ K anywhere, opens a box
// that finds any page or setting this account can open (src/lib/quickSearch.js).
export default function QuickSearch({ className = '' }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef(null)
  const role = user?.role

  // An admin also finds the admin tabs it can open (none until they're known).
  const { tabs: adminTabs } = useAdminNav()
  useEffect(() => { if (role === 'admin') loadAdminTabs() }, [role])
  const adminGroups = useMemo(() => (role === 'admin' && adminTabs ? visibleGroups(adminTabs) : []), [role, adminTabs])
  const items = useMemo(() => (role ? destinationsFor(role, tr, { adminGroups }) : []), [role, adminGroups])
  const results = useMemo(() => searchDestinations(items, query), [items, query])

  useEffect(() => {
    if (!role) return undefined
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    const onOpen = () => setOpen(true)
    window.addEventListener('keydown', onKey)
    window.addEventListener(OPEN_EVENT, onOpen)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener(OPEN_EVENT, onOpen) }
  }, [role])

  useEffect(() => {
    if (!open) return
    setQuery(''); setActive(0)
    setTimeout(() => inputRef.current?.focus(), 0)
  }, [open])

  if (!role) return null

  const go = (d) => {
    setOpen(false)
    if (d) navigate(d.to)
  }
  const onKeyDown = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false) }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(i + 1, results.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)) }
    else if (e.key === 'Enter') { e.preventDefault(); go(results[active]) }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`p-2 rounded-lg text-earth-200 hover:text-white hover:bg-white/10 ${className}`}
        aria-label={tr('Quick search')}
        title={`${tr('Quick search')} (${SHORTCUT})`}
        data-insight="Quick search"
      >
        <Search className="w-5 h-5" aria-hidden="true" />
      </button>
      {open && (
        <div className="fixed inset-0 z-[1100] flex items-start justify-center p-4 pt-[12vh]" role="dialog" aria-modal="true" aria-label={tr('Quick search')}>
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <div className="relative w-full max-w-lg rounded-2xl border border-white/10 bg-[#0b1820] text-earth-100 shadow-2xl overflow-hidden">
            <div className="flex items-center gap-2 px-4 border-b border-white/10">
              <Search className="w-4 h-4 text-earth-400 shrink-0" aria-hidden="true" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => { setQuery(e.target.value); setActive(0) }}
                onKeyDown={onKeyDown}
                placeholder={tr('Go to a page or setting…')}
                className="w-full bg-transparent py-3.5 text-base outline-none placeholder:text-earth-500"
                role="combobox"
                aria-expanded="true"
                aria-controls="quick-search-results"
                aria-activedescendant={results[active] ? `qs-${active}` : undefined}
                autoComplete="off"
                spellCheck={false}
              />
              <kbd className="hidden sm:block text-[0.65rem] text-earth-500 border border-white/10 rounded px-1.5 py-0.5">Esc</kbd>
            </div>
            <ul id="quick-search-results" role="listbox" className="max-h-[50vh] overflow-y-auto py-1">
              {results.map((d, i) => (
                <li key={`${d.to}-${d.label}`} id={`qs-${i}`} role="option" aria-selected={i === active}>
                  <button
                    type="button"
                    onMouseEnter={() => setActive(i)}
                    onClick={() => go(d)}
                    className={`w-full flex items-center gap-3 px-4 py-2.5 text-left ${i === active ? 'bg-brand-500/20 text-white' : 'text-earth-200'}`}
                  >
                    <span className="flex-1 min-w-0 truncate">{d.title}</span>
                    {d.where && <span className="text-xs text-earth-400 shrink-0">{tr('In {page}', { page: d.where })}</span>}
                    {i === active && <CornerDownLeft className="w-3.5 h-3.5 text-earth-400 shrink-0" aria-hidden="true" />}
                  </button>
                </li>
              ))}
              {results.length === 0 && (
                <li className="px-4 py-6 text-center text-sm text-earth-400">{tr('Nothing matches “{q}”.', { q: query.trim() })}</li>
              )}
            </ul>
            <p className="hidden sm:block px-4 py-2 border-t border-white/10 text-xs text-earth-500">
              {tr('Press {keys} anywhere to open this.', { keys: SHORTCUT })}
            </p>
          </div>
        </div>
      )}
    </>
  )
}
