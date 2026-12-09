import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, UserRound, School, Building2, CalendarDays, Ticket, HandHeart, History } from 'lucide-react'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const headers = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
const ICON = { person: UserRound, school: School, organization: Building2, event: CalendarDays, event_code: Ticket, volunteer_event: HandHeart }

// The search box at the top of the admin panel (#1227): people, schools,
// organizations and events at once, from /api/admin/search. Press / to jump
// to it; arrows and Enter pick a result. With nothing typed it lists what
// this admin opened last (#1237), kept on the server.
export default function AdminSearch({ autoFocus = false }) {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [results, setResults] = useState(null)
  const [active, setActive] = useState(0)
  const [open, setOpen] = useState(false)
  const [err, setErr] = useState('')
  const seq = useRef(0)
  const input = useRef(null)
  const box = useRef(null)
  const [recent, setRecent] = useState(null)

  const loadRecent = () => {
    fetch(`${apiUrl}/admin/desk/recent`, { headers: headers() })
      .then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) setRecent(d.recent || []) }).catch(() => {})
  }

  useEffect(() => {
    const text = q.trim()
    if (text.length < 2) { setResults(null); setErr(''); return undefined }
    const n = ++seq.current
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`${apiUrl}/admin/search?q=${encodeURIComponent(text)}`, { headers: headers() })
        const d = await res.json().catch(() => ({}))
        if (n !== seq.current) return
        if (!res.ok) throw new Error(d.error || 'Couldn’t search.')
        setResults(d.results || []); setActive(0); setErr('')
      } catch (e) { if (n === seq.current) { setErr(e.message); setResults([]) } }
    }, 250)
    return () => clearTimeout(t)
  }, [q])

  // "/" anywhere outside a text box focuses the search.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return
      const el = document.activeElement
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
      e.preventDefault(); input.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Clicking elsewhere closes the list.
  useEffect(() => {
    const onDown = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [])

  const go = (r) => {
    if (!r) return
    setOpen(false); setQ(''); setResults(null); input.current?.blur()
    fetch(`${apiUrl}/admin/desk/recent`, { method: 'POST', headers: { ...headers(), 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: r.kind, id: r.id, title: r.title, detail: r.detail, to: r.to }) })
      .then(() => setRecent(null)).catch(() => {})
    navigate(r.to)
  }
  const clearRecent = () => {
    setRecent([])
    fetch(`${apiUrl}/admin/desk/recent`, { method: 'DELETE', headers: headers() }).catch(() => {})
  }

  const typing = q.trim().length >= 2
  const onKeyDown = (e) => {
    const list = (typing ? results : recent) || []
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((i) => Math.min(i + 1, list.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)) }
    else if (e.key === 'Enter') { e.preventDefault(); go(list[active]) }
    else if (e.key === 'Escape') { setOpen(false); input.current?.blur() }
  }

  const showList = open && typing && results !== null
  const showRecent = open && !q.trim() && recent?.length > 0
  return (
    <div ref={box} className="relative mb-4" data-testid="admin-search">
      <div className="flex items-center gap-2">
        <Search className="w-4 h-4 text-earth-400 shrink-0" aria-hidden="true" />
        <input
          ref={input}
          autoFocus={autoFocus}
          className="input flex-1"
          role="combobox"
          aria-expanded={showList || showRecent}
          aria-controls="admin-search-list"
          aria-activedescendant={(showList && results.length) || showRecent ? `admin-search-${active}` : undefined}
          aria-label="Search people, schools, organizations and events"
          placeholder="Search people, schools, organizations, events…  (press /)"
          maxLength={100}
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true) }}
          onFocus={() => { setOpen(true); setActive(0); if (recent === null) loadRecent() }}
          onKeyDown={onKeyDown}
        />
      </div>
      {showRecent && (
        <ul id="admin-search-list" role="listbox" aria-label="Recently viewed" data-testid="admin-recent" className="absolute z-30 left-6 right-0 mt-1 max-h-96 overflow-y-auto rounded-xl border border-earth-200 dark:border-earth-800 bg-white dark:bg-earth-900 shadow-lg">
          <li role="presentation" className="px-3 pt-2 pb-1 flex items-center justify-between text-xs text-earth-500">
            <span className="inline-flex items-center gap-1"><History className="w-3.5 h-3.5" aria-hidden="true" /> Recently viewed</span>
            <button type="button" onMouseDown={(e) => { e.preventDefault(); clearRecent() }} className="hover:underline">Clear</button>
          </li>
          {recent.map((r, i) => {
            const Icon = ICON[r.kind] || Search
            return (
              <li key={`${r.kind}:${r.id}`} id={`admin-search-${i}`} role="option" aria-selected={i === active}
                className={`px-3 py-2 cursor-pointer flex items-start gap-2 ${i === active ? 'bg-brand-500/10' : ''}`}
                onMouseEnter={() => setActive(i)} onMouseDown={(e) => { e.preventDefault(); go(r) }}>
                <Icon className="w-4 h-4 mt-0.5 text-earth-400 shrink-0" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block font-medium truncate">{r.title}</span>
                  <span className="block text-xs text-earth-500 truncate">{r.detail}</span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {showList && (
        <ul id="admin-search-list" role="listbox" className="absolute z-30 left-6 right-0 mt-1 max-h-96 overflow-y-auto rounded-xl border border-earth-200 dark:border-earth-800 bg-white dark:bg-earth-900 shadow-lg">
          {err ? (
            <li className="px-3 py-2 text-sm text-red-500" role="alert">{err}</li>
          ) : results.length === 0 ? (
            <li className="px-3 py-2 text-sm text-earth-500">Nothing matches “{q.trim()}”.</li>
          ) : results.map((r, i) => {
            const Icon = ICON[r.kind] || Search
            return (
              <li
                key={`${r.kind}:${r.id}`}
                id={`admin-search-${i}`}
                role="option"
                aria-selected={i === active}
                className={`px-3 py-2 cursor-pointer flex items-start gap-2 ${i === active ? 'bg-brand-500/10' : ''}`}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => { e.preventDefault(); go(r) }}
              >
                <Icon className="w-4 h-4 mt-0.5 text-earth-400 shrink-0" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block font-medium truncate">{r.title}</span>
                  <span className="block text-xs text-earth-500 truncate">{r.detail}</span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
