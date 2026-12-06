import { useEffect, useMemo, useState } from 'react'
import { X, ChevronLeft, ChevronRight, Download, Presentation } from 'lucide-react'
import { eventSlides, downloadEventPptx, BRAND } from '@/lib/eventSlides.js'

// Admin → Events → Events for schools → Slides (#1069). Preview only: the
// slides can't be edited here. Download gives a PowerPoint file, which also
// opens in Google Slides and Keynote. The preview draws the same slide list
// the download is built from (src/lib/eventSlides.js). Admin-only, so English.

const c = (hex) => `#${hex}`

function SlideBody({ slide }) {
  const dark = slide.kind === 'cover' || slide.kind === 'offer'
  const title = (
    <h3 className="font-bold" style={{ fontFamily: 'inherit', fontSize: '4.2cqw', color: dark ? '#fff' : c(BRAND.dark), lineHeight: 1.15 }}>{slide.title}</h3>
  )
  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: dark ? c(BRAND.dark) : c(BRAND.sand), fontFamily: 'Arial, sans-serif', containerType: 'inline-size' }}>
      {slide.kind !== 'cover' && <div className="absolute inset-x-0 top-0" style={{ height: '1.6%', background: c(BRAND.green) }} />}
      <div className="absolute inset-0" style={{ padding: '5.5cqw 5cqw' }}>
        {slide.kind === 'cover' ? (
          <div style={{ paddingTop: '7cqw' }}>
            <p style={{ fontSize: '1.9cqw', color: '#bcdabc' }}>{slide.kicker || 'VolunTrack for schools'}</p>
            <h3 className="font-bold" style={{ fontFamily: 'inherit', fontSize: '5.2cqw', color: '#fff', lineHeight: 1.1, marginTop: '1cqw' }}>{slide.title}</h3>
            <p style={{ fontSize: '2.3cqw', color: '#dcecdc', marginTop: '2.5cqw' }}>{slide.subtitle}</p>
            <div style={{ width: '9cqw', height: '0.6cqw', background: '#5fa062', marginTop: '3cqw' }} />
            <p style={{ fontSize: '1.7cqw', color: '#bcdabc', marginTop: '2cqw' }}>{slide.meta}</p>
          </div>
        ) : (
          <>
            {title}
            <div style={{ marginTop: '3cqw' }}>
              {slide.kind === 'agenda' && (
                <ul style={{ fontSize: '2.3cqw', color: c(BRAND.ink) }}>
                  {slide.items.map((it, i) => <li key={i} style={{ marginBottom: '1.2cqw' }}><span style={{ color: c(BRAND.green), fontWeight: 700, marginRight: '1.5cqw' }}>{it.time}</span>{it.text}</li>)}
                </ul>
              )}
              {slide.kind === 'bullets' && (
                <ul style={{ fontSize: '2.3cqw', color: c(BRAND.ink), listStyle: 'disc', paddingLeft: '3cqw' }}>
                  {slide.items.map((t, i) => <li key={i} style={{ marginBottom: '1.6cqw' }}>{t}</li>)}
                </ul>
              )}
              {slide.kind === 'steps' && (
                <div className="grid" style={{ gridTemplateColumns: `repeat(${slide.items.length}, 1fr)`, gap: '2cqw' }}>
                  {slide.items.map((it, i) => (
                    <div key={i} style={{ background: '#fff', border: '1px solid #dcecdc', borderRadius: '1cqw', padding: '1.8cqw', minHeight: '32cqw' }}>
                      <div className="grid place-items-center font-bold" style={{ width: '4.4cqw', height: '4.4cqw', borderRadius: '50%', background: c(BRAND.green), color: '#fff', fontSize: '2cqw' }}>{i + 1}</div>
                      <p className="font-bold" style={{ fontSize: '1.8cqw', color: c(BRAND.dark), marginTop: '1.4cqw' }}>{it.title}</p>
                      <p style={{ fontSize: '1.3cqw', color: c(BRAND.muted), marginTop: '1cqw', lineHeight: 1.35 }}>{it.text}</p>
                    </div>
                  ))}
                </div>
              )}
              {slide.kind === 'cards' && (
                <div className="grid grid-cols-2" style={{ gap: '1.4cqw' }}>
                  {slide.items.map((it, i) => (
                    <div key={i} style={{ background: '#fff', border: '1px solid #dcecdc', borderRadius: '0.8cqw', padding: '1.3cqw 1.6cqw' }}>
                      <p className="font-bold" style={{ fontSize: '1.6cqw', color: c(BRAND.dark) }}>{it.title}</p>
                      <p style={{ fontSize: '1.2cqw', color: c(BRAND.muted), marginTop: '0.5cqw', lineHeight: 1.35 }}>{it.text}</p>
                    </div>
                  ))}
                </div>
              )}
              {slide.kind === 'offer' && (
                <>
                  <p style={{ fontSize: '3cqw', color: '#fff' }}>{slide.text}</p>
                  {slide.code && (
                    <div style={{ display: 'inline-block', background: c(BRAND.green), borderRadius: '1.2cqw', padding: '1.6cqw 3cqw', marginTop: '3cqw' }}>
                      <p style={{ fontSize: '1.5cqw', color: '#dcecdc' }}>Code</p>
                      <p className="font-bold" style={{ fontSize: '4cqw', color: '#fff', fontFamily: '"Courier New", monospace' }}>{slide.code}</p>
                    </div>
                  )}
                  <p style={{ fontSize: '1.7cqw', color: '#bcdabc', marginTop: '3cqw' }}>{slide.note}</p>
                </>
              )}
              {slide.kind === 'closing' && (
                <>
                  {slide.items.map((it, i) => (
                    <div key={i} style={{ marginBottom: '2.2cqw' }}>
                      <p style={{ fontSize: '1.7cqw', color: c(BRAND.muted) }}>{it.label}</p>
                      <p className="font-bold break-all" style={{ fontSize: '2.8cqw', color: c(BRAND.green) }}>{it.value}</p>
                    </div>
                  ))}
                  <p className="font-bold" style={{ fontSize: '3cqw', color: c(BRAND.dark), marginTop: '2cqw' }}>{slide.footer}</p>
                </>
              )}
            </div>
          </>
        )}
      </div>
      <p className="absolute" style={{ right: '3cqw', bottom: '2cqw', fontSize: '1.2cqw', color: dark ? '#bcdabc' : c(BRAND.muted) }}>VolunTrack</p>
    </div>
  )
}

function Slide({ slide, className = '' }) {
  return (
    <div className={`relative w-full ${className}`} style={{ aspectRatio: '16 / 9' }}>
      <SlideBody slide={slide} />
    </div>
  )
}

export default function EventSlidesPreview({ event, onClose }) {
  // The coupon for this copy: asked for before downloading, shown on the
  // offer slide, and never saved to the event.
  const [code, setCode] = useState(event.offerCode || '')
  const deck = useMemo(() => ({ ...event, offerCode: code.trim().toUpperCase() }), [event, code])
  const slides = useMemo(() => eventSlides(deck), [deck])
  const offerIndex = slides.findIndex((sl) => sl.kind === 'offer')
  // Show the offer slide while the code is being typed.
  useEffect(() => { if (offerIndex >= 0 && document.activeElement?.id === 'slides-coupon') setI(offerIndex) }, [offerIndex, code])
  const [i, setI] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const onKey = (e) => {
      if (e.target?.tagName === 'INPUT') return
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowRight') setI((n) => Math.min(n + 1, slides.length - 1))
      else if (e.key === 'ArrowLeft') setI((n) => Math.max(n - 1, 0))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, slides.length])

  const download = async () => {
    setBusy(true)
    setError('')
    try {
      await downloadEventPptx(deck)
    } catch (e) {
      console.error('slides download failed:', e)
      setError("Couldn't make the file. Try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm overflow-y-auto p-4" role="dialog" aria-modal="true" aria-label={`Slides for ${event.title}`}>
      <div className="max-w-5xl mx-auto bg-white dark:bg-[#132018] rounded-xl p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h2 className="font-display font-semibold text-lg flex items-center gap-2"><Presentation className="w-5 h-5 text-brand-600" aria-hidden="true" /> Slides: {event.title}</h2>
            <p className="text-xs text-earth-500 mt-0.5">Preview only. Download to present or edit it in PowerPoint, Google Slides or Keynote.</p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" className="btn-primary btn-sm inline-flex items-center gap-1" onClick={download} disabled={busy}>
              <Download className="w-3.5 h-3.5" aria-hidden="true" /> {busy ? 'Making file…' : 'Download PowerPoint (.pptx)'}
            </button>
            <button type="button" className="btn-ghost btn-sm" onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button>
          </div>
        </div>
        {error && <p role="alert" className="text-sm text-red-600 mt-2">{error}</p>}

        <div className="mt-4 rounded-lg border border-earth-200 dark:border-earth-700 p-3 flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[12rem]">
            <label className="label" htmlFor="slides-coupon">Coupon code for this copy</label>
            <input
              id="slides-coupon"
              className="input font-mono uppercase"
              maxLength={24}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\s+/g, ''))}
              onFocus={() => { if (offerIndex >= 0) setI(offerIndex) }}
              placeholder="e.g. GIVING26"
            />
          </div>
          <p className="text-xs text-earth-500 flex-1 min-w-[12rem]">
            Goes on the <b>Today’s offer</b> slide of the file you download. Make the code first under <b>Event codes</b> or <b>Coupons</b>; this box doesn’t create one. Leave it empty for no code.
          </p>
        </div>

        <div className="mt-4 rounded-lg overflow-hidden ring-1 ring-earth-200 dark:ring-earth-700 select-none" onContextMenu={(e) => e.preventDefault()}>
          <Slide slide={slides[i]} />
        </div>
        <div className="flex items-center justify-between mt-3">
          <button type="button" className="btn-ghost btn-sm inline-flex items-center gap-1" onClick={() => setI((n) => Math.max(n - 1, 0))} disabled={i === 0}><ChevronLeft className="w-4 h-4" /> Back</button>
          <span className="text-sm text-earth-500" aria-live="polite">Slide {i + 1} of {slides.length}</span>
          <button type="button" className="btn-ghost btn-sm inline-flex items-center gap-1" onClick={() => setI((n) => Math.min(n + 1, slides.length - 1))} disabled={i === slides.length - 1}>Next <ChevronRight className="w-4 h-4" /></button>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 mt-4">
          {slides.map((s, n) => (
            <button key={n} type="button" onClick={() => setI(n)} aria-label={`Slide ${n + 1}: ${s.title}`} aria-current={n === i} className={`rounded overflow-hidden ring-2 ${n === i ? 'ring-brand-500' : 'ring-transparent hover:ring-earth-300'}`}>
              <Slide slide={s} />
            </button>
          ))}
        </div>
        <p className="text-xs text-earth-500 mt-4">To use Google Slides: download the file, then in Google Drive choose <b>New → File upload</b> and open it with Google Slides.</p>
      </div>
    </div>
  )
}
