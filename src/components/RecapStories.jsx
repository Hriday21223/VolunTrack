import { useCallback, useEffect, useRef, useState } from 'react'
import { X, Share2, Download, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react'
import { recapSlides } from '@/lib/recapSlides.js'
import { SITE, shortUrl } from '@/lib/starterKit.js'
import { isNativeApp } from '@/lib/platform.js'
import { unitLabel } from '@/lib/impactCounts.js'
import { tr, language } from '@/lib/i18n.js'

// Year recap stories (#1536): full-screen story slides of a student's year,
// drawn on this device as 1080×1920 pictures (the Instagram / TikTok story
// size), each with the VolunTrack logo, to post one by one. Totals only:
// no places, notes or full name; a first name only if they ticked it.

const W = 1080
const H = 1920
const SLIDE_MS = 5000

const THEMES = {
  intro: ['#14532d', '#022c22', '#86efac'],
  hours: ['#166534', '#052e16', '#bbf7d0'],
  cause: ['#115e59', '#042f2e', '#99f6e4'],
  month: ['#9a3412', '#431407', '#fed7aa'],
  streak: ['#9f1239', '#4c0519', '#fecdd3'],
  impact: ['#075985', '#082f49', '#bae6fd'],
  badges: ['#a16207', '#422006', '#fde68a'],
  summary: ['#14532d', '#020617', '#86efac'],
}

const monthName = (m) => new Date(2000, m, 1).toLocaleString(language || 'en', { month: 'long' })
const round1 = (n) => Math.round((Number(n) || 0) * 10) / 10
const pct = (share) => `${Math.round((share || 0) * 100)}%`

function loadLogo() {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = '/logo.png'
  })
}

function drawSlide(slide, { logo, name }) {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  const [from, to, accent] = THEMES[slide.kind] || THEMES.summary

  const bg = ctx.createLinearGradient(0, 0, W * 0.4, H)
  bg.addColorStop(0, from)
  bg.addColorStop(1, to)
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  // Soft circles for depth.
  for (const [x, y, r, a] of [[W * 0.9, H * 0.18, 420, 0.10], [W * 0.05, H * 0.82, 520, 0.08]]) {
    ctx.fillStyle = `rgba(255,255,255,${a})`
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }

  const font = (size, weight = 800) => `${weight} ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`
  const center = (text, y, size, weight, color) => {
    ctx.font = font(size, weight)
    ctx.fillStyle = color
    let t = String(text)
    while (t.length > 1 && ctx.measureText(t).width > W - 140) t = t.slice(0, -2) + '…'
    ctx.fillText(t, (W - ctx.measureText(t).width) / 2, y)
  }
  // Wraps to at most `lines` lines, centred.
  const wrap = (text, y, size, weight, color, lines = 3) => {
    ctx.font = font(size, weight)
    const words = String(text).split(/\s+/)
    const out = []
    let cur = ''
    for (const w of words) {
      const next = cur ? `${cur} ${w}` : w
      if (ctx.measureText(next).width > W - 160 && cur) { out.push(cur); cur = w } else cur = next
    }
    if (cur) out.push(cur)
    out.slice(0, lines).forEach((line, i) => center(line, y + i * size * 1.2, size, weight, color))
    return y + Math.min(lines, out.length) * size * 1.2
  }
  const bar = (x, y, w, h, share, color) => {
    ctx.fillStyle = 'rgba(255,255,255,0.15)'
    ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill()
    ctx.fillStyle = color
    ctx.beginPath(); ctx.roundRect(x, y, Math.max(h, w * Math.min(1, share)), h, h / 2); ctx.fill()
  }

  // Logo and name at the top, below where story apps put their own bar.
  const logoH = 92
  ctx.font = font(52, 800)
  const brand = 'VolunTrack'
  const logoW = logo ? (logo.width / logo.height) * logoH : 0
  const brandW = logoW + (logo ? 22 : 0) + ctx.measureText(brand).width
  let bx = (W - brandW) / 2
  if (logo) {
    // On a white tile, since the logo has a white background of its own.
    ctx.fillStyle = '#ffffff'
    ctx.beginPath(); ctx.roundRect(bx - 12, 188, logoW + 24, logoH + 24, 24); ctx.fill()
    ctx.drawImage(logo, bx, 200, logoW, logoH)
    bx += logoW + 34
  }
  ctx.fillStyle = '#ffffff'
  ctx.fillText(brand, bx, 200 + logoH * 0.7)
  // The site at the bottom, above where story apps put the reply box.
  center(shortUrl(SITE), H - 250, 36, 600, 'rgba(255,255,255,0.75)')

  const k = slide.kind
  if (k === 'intro') {
    wrap(name ? tr("{name}'s year in review", { name }) : tr('Year in review'), 760, 72, 800, accent, 2)
    center(String(slide.year), 1040, 260, 900, '#ffffff')
    wrap(tr("Let's look back at the time you gave."), 1260, 56, 600, 'rgba(255,255,255,0.85)')
  } else if (k === 'hours') {
    wrap(tr('This year you gave'), 640, 64, 700, accent)
    center(String(round1(slide.hours)), 1000, 300, 900, '#ffffff')
    center(round1(slide.hours) === 1 ? tr('hour') : tr('hours'), 1120, 90, 800, '#ffffff')
    wrap(tr('{n} sessions on {d} different days', { n: slide.sessions, d: slide.days }), 1320, 52, 500, 'rgba(255,255,255,0.85)')
  } else if (k === 'cause') {
    wrap(tr('The cause you showed up for most'), 600, 64, 700, accent, 2)
    const end = wrap(tr(slide.cause), 860, 110, 900, '#ffffff', 2)
    center(tr('{p} of your hours', { p: pct(slide.share) }), end + 40, 56, 600, 'rgba(255,255,255,0.85)')
    let y = end + 170
    for (const c of slide.top) {
      ctx.font = font(44, 700); ctx.fillStyle = '#ffffff'
      let label = tr(c.category)
      while (label.length > 1 && ctx.measureText(label).width > 640) label = label.slice(0, -2) + '…'
      ctx.fillText(label, 120, y)
      const p = pct(c.share)
      ctx.fillText(p, W - 120 - ctx.measureText(p).width, y)
      bar(120, y + 24, W - 240, 26, c.share, accent)
      y += 125
    }
  } else if (k === 'month') {
    wrap(tr('Your busiest month was'), 620, 64, 700, accent)
    center(monthName(slide.month), 820, 140, 900, '#ffffff')
    center(tr('{h} hours that month', { h: round1(slide.hours) }), 920, 56, 600, 'rgba(255,255,255,0.85)')
    const max = Math.max(...slide.months, 0.0001)
    const colW = (W - 240) / 12
    for (let m = 0; m < 12; m++) {
      const h = Math.max(10, (slide.months[m] / max) * 420)
      ctx.fillStyle = m === slide.month ? accent : 'rgba(255,255,255,0.35)'
      ctx.beginPath(); ctx.roundRect(120 + m * colW + 8, 1500 - h, colW - 16, h, 12); ctx.fill()
      ctx.font = font(30, 700); ctx.fillStyle = 'rgba(255,255,255,0.8)'
      const letter = monthName(m).slice(0, 1).toUpperCase()
      ctx.fillText(letter, 120 + m * colW + (colW - ctx.measureText(letter).width) / 2, 1550)
    }
  } else if (k === 'streak') {
    let y = 640
    if (slide.weeks > 1) {
      wrap(tr('Your longest streak'), y, 64, 700, accent)
      center(String(slide.weeks), y + 300, 260, 900, '#ffffff')
      center(tr('weeks in a row'), y + 410, 72, 800, '#ffffff')
      y += 620
    }
    if (slide.places > 1) {
      wrap(tr('You helped at'), y, 60, 700, accent)
      center(tr('{n} different places', { n: slide.places }), y + 130, 96, 900, '#ffffff')
    }
  } else if (k === 'impact') {
    wrap(tr('What your hours did'), 620, 72, 800, accent)
    let y = 860
    for (const it of slide.impact) {
      center(Number(it.count).toLocaleString(language || 'en'), y, 170, 900, '#ffffff')
      wrap(unitLabel(it.unit), y + 90, 56, 600, 'rgba(255,255,255,0.85)', 1)
      y += 330
    }
  } else if (k === 'badges') {
    wrap(tr('You earned'), 700, 64, 700, accent)
    center(String(slide.count), 1000, 300, 900, '#ffffff')
    center(slide.count === 1 ? tr('badge') : tr('badges'), 1120, 90, 800, '#ffffff')
    wrap(tr('Every one of them earned by showing up.'), 1320, 52, 500, 'rgba(255,255,255,0.85)')
  } else {
    center(name ? tr("{name}'s {year} in volunteering", { name, year: slide.year }) : tr('My {year} in volunteering', { year: slide.year }), 460, 58, 800, accent)
    const rows = [
      [tr('Hours'), String(round1(slide.hours))],
      [tr('Sessions'), String(slide.sessions)],
      slide.cause && [tr('Top cause'), tr(slide.cause)],
      slide.places > 0 && [tr('Places helped'), String(slide.places)],
      slide.weeks > 1 && [tr('Longest streak'), tr('{n} weeks in a row', { n: slide.weeks })],
      slide.badges > 0 && [tr('Badges earned'), String(slide.badges)],
    ].filter(Boolean)
    let y = 560
    for (const [label, value] of rows) {
      ctx.fillStyle = 'rgba(255,255,255,0.10)'
      ctx.beginPath(); ctx.roundRect(100, y, W - 200, 130, 32); ctx.fill()
      ctx.font = font(42, 600); ctx.fillStyle = 'rgba(255,255,255,0.75)'
      ctx.fillText(label, 150, y + 82)
      ctx.font = font(52, 800); ctx.fillStyle = '#ffffff'
      let v = value
      while (v.length > 1 && ctx.measureText(v).width > 480) v = v.slice(0, -2) + '…'
      ctx.fillText(v, W - 150 - ctx.measureText(v).width, y + 84)
      y += 150
    }
    center(tr('Track your hours free on VolunTrack'), H - 340, 48, 700, accent)
  }

  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
}

export default function RecapStories({ summary, name, onClose }) {
  const [images, setImages] = useState(null) // [{ blob, url }]
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const [notice, setNotice] = useState('')
  const closeRef = useRef(null)

  useEffect(() => {
    let live = true
    let made = []
    ;(async () => {
      const logo = await loadLogo()
      for (const slide of recapSlides(summary)) {
        const blob = await drawSlide(slide, { logo, name })
        if (blob) made.push({ blob, url: URL.createObjectURL(blob) })
      }
      if (live) setImages(made)
    })()
    return () => { live = false; made.forEach((m) => URL.revokeObjectURL(m.url)); made = [] }
  }, [summary, name])

  const count = images?.length || 0
  const next = useCallback(() => setIndex((i) => (i + 1 < count ? i + 1 : i)), [count])
  const prev = useCallback(() => setIndex((i) => Math.max(0, i - 1)), [])

  useEffect(() => {
    if (!count || paused || index >= count - 1) return
    const t = setTimeout(next, SLIDE_MS)
    return () => clearTimeout(t)
  }, [count, paused, index, next])

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowRight') next()
      else if (e.key === 'ArrowLeft') prev()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, next, prev])

  const fileName = (i) => `voluntrack-${summary.year}-recap-${i + 1}.png`

  const shareSlide = async () => {
    setPaused(true)
    setNotice('')
    const img = images[index]
    const file = new File([img.blob], fileName(index), { type: 'image/png' })
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] })
        return
      }
      download(index)
      setNotice(tr('Saved. Add it to your story from your photos.'))
    } catch (err) {
      if (err?.name !== 'AbortError') setNotice(tr("Couldn't share from this device. Try Save instead."))
    }
  }

  const download = (i) => {
    const a = document.createElement('a')
    a.href = images[i].url
    a.download = fileName(i)
    document.body.appendChild(a)
    a.click()
    a.remove()
  }
  const saveAll = () => { setPaused(true); images.forEach((_, i) => setTimeout(() => download(i), i * 300)) }

  return (
    <div className="fixed inset-0 z-[80] bg-black flex flex-col items-center justify-center" role="dialog" aria-modal="true" aria-label={tr('Your year recap')}>
      {!images ? (
        <div className="text-white flex items-center gap-2"><Loader2 className="w-5 h-5 animate-spin" aria-hidden /> {tr('Making your recap…')}</div>
      ) : (
        <>
          <div className="relative h-full max-h-[calc(100dvh-5rem)] aspect-[9/16] max-w-full">
            <img key={index} src={images[index].url} alt={tr('Recap slide {n} of {total}', { n: index + 1, total: count })} className="recap-slide-in w-full h-full object-contain select-none" draggable={false} />
            <div className="absolute top-2 inset-x-2 flex gap-1" aria-hidden>
              {images.map((_, i) => (
                <div key={i} className="h-1 flex-1 rounded-full bg-white/30 overflow-hidden">
                  <div className={`h-full bg-white ${i === index && !paused ? 'recap-progress' : ''}`} style={{ width: i < index ? '100%' : i === index && paused ? '100%' : i === index ? undefined : '0%', animationDuration: `${SLIDE_MS}ms` }} />
                </div>
              ))}
            </div>
            <button type="button" className="absolute inset-y-0 left-0 w-1/3" onClick={prev} aria-label={tr('Previous')}><ChevronLeft className="sr-only" /></button>
            <button type="button" className="absolute inset-y-0 right-0 w-2/3" onClick={next} aria-label={tr('Next')}><ChevronRight className="sr-only" /></button>
            <button ref={closeRef} type="button" onClick={onClose} className="absolute top-5 right-3 p-2 rounded-full bg-black/40 text-white" aria-label={tr('Close')}>
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="h-20 flex items-center gap-2 px-3">
            <button type="button" className="btn-primary btn-sm" onClick={shareSlide}><Share2 className="w-4 h-4" /> {tr('Share')}</button>
            {!isNativeApp && <button type="button" className="btn-secondary btn-sm" onClick={() => { setPaused(true); download(index) }}><Download className="w-4 h-4" /> {tr('Save')}</button>}
            {!isNativeApp && count > 1 && <button type="button" className="btn-ghost btn-sm text-white" onClick={saveAll}>{tr('Save all')}</button>}
          </div>
          {notice && <p className="absolute bottom-24 text-sm text-white bg-black/70 rounded-lg px-3 py-1.5" role="status">{notice}</p>}
        </>
      )}
    </div>
  )
}
