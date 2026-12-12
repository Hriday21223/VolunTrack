import { useCallback, useEffect, useMemo, useState } from 'react'
import { MousePointerClick, Sparkles, ArrowDownToLine, Flame } from 'lucide-react'
import Card from '@/components/Card.jsx'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const headers = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
const pct = (n, of) => (of ? Math.round((n / of) * 100) : 0)
let regionNames = null
try { regionNames = new Intl.DisplayNames(['en'], { type: 'region' }) } catch { regionNames = null }
const countryName = (code) => {
  if (!code || code === 'unknown') return 'Unknown'
  try { return regionNames?.of(code) || code } catch { return code }
}

// Admin → Site health (#1406): our own rage/dead clicks, scroll depth, click
// heat maps and AI visitors, from src/lib/siteInsights.js. Counts only.
export default function SiteInsightsCard() {
  const [days, setDays] = useState(30)
  const [country, setCountry] = useState('')
  const [browser, setBrowser] = useState('')
  const filters = `${country ? `&country=${encodeURIComponent(country)}` : ''}${browser ? `&browser=${encodeURIComponent(browser)}` : ''}`
  const [data, setData] = useState(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${apiUrl}/insights/admin?days=${days}${filters}`, { headers: headers() })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error()
      setData(body)
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [days, filters])
  useEffect(() => { load() }, [load])

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
        <h3 className="font-display font-semibold flex items-center gap-2"><MousePointerClick className="w-4 h-4 text-brand-600" /> Site insights</h3>
        <div className="flex gap-1" role="group" aria-label="Time range">
          {[7, 30, 90].map((d) => (
            <button key={d} onClick={() => setDays(d)} className={`btn-sm ${days === d ? 'btn-primary' : 'btn-ghost'}`}>{d} days</button>
          ))}
        </div>
      </div>
      <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">
        How people use the website: where they click in frustration, buttons that do nothing, how far they scroll and who arrives from AI assistants. Counts only, with no recordings and nothing about any one person; country and browser are counted per day, never the address. Website only; skipped for browsers that ask not to be tracked.
      </p>
      {failed ? (
        <p className="text-sm text-red-500">Could not load site insights.</p>
      ) : !data ? (
        <p className="text-sm text-earth-400">Loading…</p>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <select value={country} onChange={(e) => setCountry(e.target.value)} className="input-field w-auto text-sm" aria-label="Country">
              <option value="">All countries</option>
              {data.options.countries.map((c) => <option key={c.code} value={c.code}>{countryName(c.code)} ({c.count})</option>)}
              {country && !data.options.countries.some((c) => c.code === country) && <option value={country}>{countryName(country)}</option>}
            </select>
            <select value={browser} onChange={(e) => setBrowser(e.target.value)} className="input-field w-auto text-sm" aria-label="Browser">
              <option value="">All browsers</option>
              {data.options.browsers.map((b) => <option key={b.name} value={b.name}>{b.name} ({b.count})</option>)}
              {browser && !data.options.browsers.some((b) => b.name === browser) && <option value={browser}>{browser}</option>}
            </select>
            {(country || browser) && <button onClick={() => { setCountry(''); setBrowser('') }} className="btn-sm btn-ghost">Clear filters</button>}
          </div>
          <AiVisitors ai={data.ai} />
          <div className="grid gap-6 lg:grid-cols-2">
            <ClickList title="Rage clicks" icon={Flame} hint="Three or more fast clicks in one spot: someone expected something to happen." rows={data.rage} />
            <ClickList title="Dead clicks" icon={MousePointerClick} hint="A click on a button or link that changed nothing on the page." rows={data.dead} />
          </div>
          <ScrollDepth rows={data.scroll} />
          <Heatmap pages={data.heatmapPages} days={days} filters={filters} />
        </div>
      )}
    </Card>
  )
}

function AiVisitors({ ai }) {
  const total = ai.sources.reduce((n, s) => n + s.count, 0)
  const max = Math.max(1, ...ai.sources.map((s) => s.count))
  return (
    <section>
      <h4 className="text-sm font-semibold flex items-center gap-2 mb-2"><Sparkles className="w-4 h-4 text-brand-600" /> Visitors from AI assistants · {total}</h4>
      {total === 0 ? (
        <p className="text-sm text-earth-500">No visits from ChatGPT, Gemini, Perplexity, Copilot or Claude yet.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <ul className="space-y-1.5">
            {ai.sources.map((s) => (
              <li key={s.source} className="text-sm">
                <div className="flex justify-between"><span>{s.source}</span><span className="tabular-nums">{s.count}</span></div>
                <div className="h-1.5 rounded bg-white/10"><div className="h-1.5 rounded bg-brand-500" style={{ width: `${(s.count / max) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
          <div>
            <p className="text-xs uppercase tracking-wider text-earth-500 mb-1">Pages they landed on</p>
            <ul className="text-sm space-y-0.5">
              {ai.pages.map((p) => <li key={p.path} className="flex justify-between gap-2"><span className="truncate">{p.path}</span><span className="tabular-nums">{p.count}</span></li>)}
            </ul>
          </div>
        </div>
      )}
    </section>
  )
}

function ClickList({ title, icon: Icon, hint, rows }) {
  return (
    <section>
      <h4 className="text-sm font-semibold flex items-center gap-2"><Icon className="w-4 h-4 text-brand-600" /> {title}</h4>
      <p className="text-xs text-earth-500 mb-2">{hint}</p>
      {rows.length === 0 ? (
        <p className="text-sm text-earth-500">None recorded.</p>
      ) : (
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs text-earth-500"><th className="font-medium py-1">Page</th><th className="font-medium">Button</th><th className="font-medium text-right">Count</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.path}|${r.target}`} className="border-t border-white/5">
                <td className="py-1 pr-2 break-all">{r.path}</td>
                <td className="pr-2 break-words">{r.target}</td>
                <td className="text-right tabular-nums">{r.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

function ScrollDepth({ rows }) {
  return (
    <section>
      <h4 className="text-sm font-semibold flex items-center gap-2 mb-1"><ArrowDownToLine className="w-4 h-4 text-brand-600" /> Scroll depth on public pages</h4>
      <p className="text-xs text-earth-500 mb-2">Visitors who aren&apos;t signed in. Each bar is the share of views that reached that far down the page.</p>
      {rows.length === 0 ? (
        <p className="text-sm text-earth-500">No views recorded yet.</p>
      ) : (
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs text-earth-500"><th className="font-medium py-1">Page</th><th className="font-medium text-right pr-3">Views</th>{[25, 50, 75, 100].map((d) => <th key={d} className="font-medium">{d}%</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.path}|${r.device}`} className="border-t border-white/5">
                <td className="py-1 pr-2 break-all">{r.path} <span className="text-xs text-earth-500">{r.device}</span></td>
                <td className="text-right tabular-nums pr-3">{r.views}</td>
                {[25, 50, 75, 100].map((d) => {
                  const share = Math.min(100, pct(r.reached[d], r.views))
                  return (
                    <td key={d} className="pr-2 w-[14%]">
                      <div className="h-1.5 rounded bg-white/10" title={`${share}% reached ${d}%`}><div className="h-1.5 rounded bg-brand-500" style={{ width: `${share}%` }} /></div>
                      <span className="text-[0.625rem] text-earth-500 tabular-nums">{share}%</span>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

function Heatmap({ pages, days, filters }) {
  const [path, setPath] = useState('/')
  const [device, setDevice] = useState('desktop')
  const [map, setMap] = useState(null)

  useEffect(() => {
    let live = true
    setMap(null)
    fetch(`${apiUrl}/insights/admin/heatmap?path=${encodeURIComponent(path)}&device=${device}&days=${days}${filters}`, { headers: headers() })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => { if (live) setMap(body || { cells: [], cols: 20, rows: 80 }) })
      .catch(() => { if (live) setMap({ cells: [], cols: 20, rows: 80 }) })
    return () => { live = false }
  }, [path, device, days, filters])

  const { grid, max, lastRow, total } = useMemo(() => {
    const g = new Map()
    let m = 0
    let last = 0
    let t = 0
    for (const c of map?.cells || []) {
      g.set(`${c.col},${c.row}`, c.count)
      m = Math.max(m, c.count)
      last = Math.max(last, c.row)
      t += c.count
    }
    return { grid: g, max: m, lastRow: last, total: t }
  }, [map])

  const cols = map?.cols || 20
  const rows = Math.min(map?.rows || 80, Math.max(10, lastRow + 2))
  return (
    <section>
      <h4 className="text-sm font-semibold flex items-center gap-2 mb-1"><Flame className="w-4 h-4 text-brand-600" /> Click heat map</h4>
      <p className="text-xs text-earth-500 mb-2">Where visitors who aren&apos;t signed in click. Across is the width of their screen (shaped like a typical computer or phone screen); each row is 100 pixels further down the page. Brighter means more clicks.</p>
      <div className="flex flex-wrap gap-2 mb-3">
        <select value={path} onChange={(e) => setPath(e.target.value)} className="input-field w-auto text-sm" aria-label="Page">
          {pages.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <select value={device} onChange={(e) => setDevice(e.target.value)} className="input-field w-auto text-sm" aria-label="Screen">
          <option value="desktop">Computer</option>
          <option value="mobile">Phone</option>
        </select>
        <span className="text-sm text-earth-500 self-center">{map ? `${total} click${total === 1 ? '' : 's'}` : 'Loading…'}</span>
      </div>
      {map && (
        <div className={`mx-auto rounded-lg border border-white/10 overflow-y-auto max-h-[32rem] ${device === 'mobile' ? 'max-w-[240px]' : 'max-w-2xl'}`}>
          <div className="grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
            {Array.from({ length: rows * cols }, (_, i) => {
              const col = i % cols
              const row = Math.floor(i / cols)
              const n = grid.get(`${col},${row}`) || 0
              const heat = max ? n / max : 0
              return (
                <div
                  key={i}
                  style={{ aspectRatio: device === 'mobile' ? '19.5 / 100' : '64 / 100', background: n ? `hsla(${40 - heat * 40}, 95%, 55%, ${0.15 + heat * 0.85})` : 'transparent' }}
                  title={n ? `${n} click${n === 1 ? '' : 's'} · ${row * 100}–${row * 100 + 100}px down` : undefined}
                />
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}
