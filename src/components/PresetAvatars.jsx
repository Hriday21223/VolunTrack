import { useRef } from 'react'
import { HandHeart, Leaf, PawPrint, BookOpen, Sprout, Sun, Star, Globe, Music, Bike, Palette, Rocket } from 'lucide-react'
import { tr } from '@/lib/i18n.js'

// Ready-made profile pictures (#1759): an icon on a colour, for people who'd
// rather not upload a photo of themselves. Picking one draws it to a 256 px PNG,
// so it's saved and checked exactly like an uploaded picture.
const PRESETS = [
  { Icon: HandHeart, bg: '#2e7d32', fg: '#ffffff' },
  { Icon: Leaf, bg: '#d9f7da', fg: '#1f5f2a' },
  { Icon: PawPrint, bg: '#f59e0b', fg: '#ffffff' },
  { Icon: BookOpen, bg: '#2563eb', fg: '#ffffff' },
  { Icon: Sprout, bg: '#0b1a12', fg: '#7ed683' },
  { Icon: Sun, bg: '#fde68a', fg: '#b45309' },
  { Icon: Star, bg: '#7c3aed', fg: '#ffffff' },
  { Icon: Globe, bg: '#0891b2', fg: '#ffffff' },
  { Icon: Music, bg: '#db2777', fg: '#ffffff' },
  { Icon: Bike, bg: '#ea580c', fg: '#ffffff' },
  { Icon: Palette, bg: '#fce7f3', fg: '#be185d' },
  { Icon: Rocket, bg: '#1e293b', fg: '#fbbf24' },
]

const PX = 256

// The icon's SVG (already in the page) drawn in the middle of a coloured square.
function presetToDataUrl(svgEl, { bg, fg }) {
  return new Promise((resolve) => {
    const inner = svgEl.innerHTML
    const icon = 132
    const off = (PX - icon) / 2
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${PX}" height="${PX}" viewBox="0 0 ${PX} ${PX}">`
      + `<rect width="${PX}" height="${PX}" fill="${bg}"/>`
      + `<svg x="${off}" y="${off}" width="${icon}" height="${icon}" viewBox="0 0 24 24" fill="none" stroke="${fg}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`
      + '</svg>'
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = PX
      canvas.height = PX
      canvas.getContext('2d').drawImage(img, 0, 0, PX, PX)
      try { resolve(canvas.toDataURL('image/png')) } catch { resolve(null) }
    }
    img.onerror = () => resolve(null)
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  })
}

export default function PresetAvatars({ onPick, disabled }) {
  const refs = useRef([])
  const pick = async (i) => {
    const svg = refs.current[i]?.querySelector('svg')
    if (!svg) return
    const url = await presetToDataUrl(svg, PRESETS[i])
    onPick(url)
  }
  return (
    <div className="mt-3">
      <div className="text-xs text-earth-500 dark:text-earth-400 mb-2">{tr('Or pick one:')}</div>
      <div className="grid grid-cols-6 gap-2 max-w-[17rem] mx-auto">
        {PRESETS.map(({ Icon, bg, fg }, i) => (
          <button
            key={i}
            type="button"
            ref={(el) => { refs.current[i] = el }}
            onClick={() => pick(i)}
            disabled={disabled}
            aria-label={`${tr('Pick this picture')} ${i + 1}`}
            className="w-10 h-10 rounded-full grid place-items-center ring-offset-2 hover:ring-2 focus-visible:ring-2 ring-brand-500 disabled:opacity-50 transition"
            style={{ background: bg, color: fg }}
          >
            <Icon className="w-5 h-5" aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  )
}
