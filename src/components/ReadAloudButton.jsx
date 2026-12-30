import { useEffect, useState } from 'react'
import { Volume2, Square } from 'lucide-react'
import { useFeature } from '@/lib/useFeature.js'
import { tr, language } from '@/lib/i18n.js'

// Read aloud (#1805, optional feature read_aloud): reads the page's main
// content out loud with the device's own voice (the browser's speechSynthesis).
// Nothing is sent anywhere. Hidden where the browser has no speech voices.
const supported = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function'

// The visible text of `#main`, skipping buttons, forms and anything hidden.
function readableText(root) {
  if (!root) return ''
  const clone = root.cloneNode(true)
  clone.querySelectorAll('button, input, select, textarea, svg, script, style, [aria-hidden="true"], [hidden], .sr-only, nav').forEach((n) => n.remove())
  return (clone.innerText || clone.textContent || '').replace(/\s+\n/g, '\n').replace(/[ \t]+/g, ' ').trim().slice(0, 20000)
}

// Long text is spoken in sentence-sized pieces: some browsers stop a single
// utterance after about 15 seconds.
function pieces(text) {
  const out = []
  for (const part of text.split(/(?<=[.!?])\s+|\n+/)) {
    const p = part.trim()
    if (!p) continue
    if (out.length && (out[out.length - 1].length + p.length) < 200) out[out.length - 1] += ` ${p}`
    else out.push(p)
  }
  return out
}

export default function ReadAloudButton({ target = '#main', className = '' }) {
  const on = useFeature('read_aloud')
  const [speaking, setSpeaking] = useState(false)

  useEffect(() => () => { if (supported()) window.speechSynthesis.cancel() }, [])

  if (!on || !supported()) return null

  const stop = () => { window.speechSynthesis.cancel(); setSpeaking(false) }
  const start = () => {
    const text = readableText(document.querySelector(target))
    if (!text) return
    window.speechSynthesis.cancel()
    const list = pieces(text)
    const lang = language || 'en'
    list.forEach((p, i) => {
      const u = new window.SpeechSynthesisUtterance(p)
      u.lang = lang
      if (i === list.length - 1) { u.onend = () => setSpeaking(false); u.onerror = () => setSpeaking(false) }
      window.speechSynthesis.speak(u)
    })
    setSpeaking(true)
  }

  return (
    <button
      type="button"
      onClick={speaking ? stop : start}
      aria-pressed={speaking}
      data-no-success
      title={speaking ? tr('Stop reading') : tr('Read this page aloud')}
      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-earth-200 hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 ${className}`}
    >
      {speaking ? <Square className="w-4 h-4" aria-hidden="true" /> : <Volume2 className="w-4 h-4" aria-hidden="true" />}
      <span className="hidden sm:inline">{speaking ? tr('Stop reading') : tr('Read aloud')}</span>
      <span className="sm:hidden sr-only">{speaking ? tr('Stop reading') : tr('Read aloud')}</span>
    </button>
  )
}
