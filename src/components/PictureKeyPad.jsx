import { useMemo } from 'react'
import { PICTURES, KEY_LENGTH, shuffledOrder } from '@/lib/pictureKey.js'
import { tr } from '@/lib/i18n.js'

// Nine pictures in a 3 × 3 grid; tap KEY_LENGTH in order. A picked picture
// shows its number; tapping the last one picked takes it back. `shuffle`
// shows them in a new random order (sign-in), else in the fixed order (set-up).
export default function PictureKeyPad({ picks, onChange, shuffle = false, disabled = false, dark = false }) {
  const order = useMemo(() => (shuffle ? shuffledOrder() : PICTURES.map((_, i) => i)), [shuffle])
  const tap = (i) => {
    if (disabled) return
    const at = picks.indexOf(i)
    if (at !== -1 && at === picks.length - 1) onChange(picks.slice(0, -1))
    else if (at === -1 && picks.length < KEY_LENGTH) onChange([...picks, i])
  }
  return (
    <div>
      <div className="grid grid-cols-3 gap-3 max-w-[16rem] mx-auto" role="group" aria-label={tr('Pick your 4 pictures in order')}>
        {order.map((i) => {
          const n = picks.indexOf(i)
          return (
            <button
              key={i}
              type="button"
              onClick={() => tap(i)}
              disabled={disabled}
              aria-pressed={n !== -1}
              className={`relative aspect-square rounded-2xl text-4xl flex items-center justify-center border-2 transition ${n !== -1 ? 'border-brand-400 bg-brand-500/20' : dark ? 'border-white/10 bg-slate-900/70 hover:border-white/30' : 'border-white/10 bg-white/5 hover:border-white/30'}`}
            >
              {PICTURES[i]}
              {n !== -1 && (
                <span className="absolute top-1 right-1 w-5 h-5 rounded-full bg-brand-500 text-white text-xs font-bold flex items-center justify-center">{n + 1}</span>
              )}
            </button>
          )
        })}
      </div>
      <div className="flex items-center justify-center gap-2 mt-3" aria-hidden="true">
        {Array.from({ length: KEY_LENGTH }, (_, k) => (
          <span key={k} className={`w-2.5 h-2.5 rounded-full ${k < picks.length ? 'bg-brand-400' : 'bg-white/20'}`} />
        ))}
      </div>
      {picks.length > 0 && !disabled && (
        <button type="button" className="block mx-auto mt-2 text-xs text-sky-200 hover:text-white" onClick={() => onChange([])}>{tr('Start over')}</button>
      )}
    </div>
  )
}
