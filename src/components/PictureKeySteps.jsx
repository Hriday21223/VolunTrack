import { useMemo, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { PICTURES, KEY_LENGTH, shuffled } from '@/lib/pictureKey.js'
import { tr } from '@/lib/i18n.js'

// The picture key, one step at a time (server/pictureKey.js): each of the 4
// steps shows its 9 pictures; tapping one keeps it and moves on. `sets` are
// the 9 picture numbers for each step. `shuffle` shows them in a new order
// each time (sign-in and the check at set-up) so a key isn't a pattern of
// places. When the 4th is tapped, onDone(picks) runs. Remount (new `key`) to
// start again.
export default function PictureKeySteps({ sets, onDone, shuffle = false, disabled = false, dark = false }) {
  const order = useMemo(() => sets.map((s) => (shuffle ? shuffled(s) : s)), [sets, shuffle])
  const [picks, setPicks] = useState([])
  const [flash, setFlash] = useState(null)
  const step = Math.min(picks.length, KEY_LENGTH - 1)
  const done = picks.length === KEY_LENGTH

  const tap = (i) => {
    if (disabled || done || flash !== null) return
    setFlash(i)
    // A moment to see the tap land before the next step's pictures appear.
    setTimeout(() => {
      setFlash(null)
      const next = [...picks, i]
      setPicks(next)
      if (next.length === KEY_LENGTH) onDone(next)
    }, 180)
  }

  return (
    <div>
      <p className="text-center text-xs font-semibold uppercase tracking-wide text-slate-400 mb-2" aria-live="polite">
        {tr('Step {n} of {total}', { n: step + 1, total: KEY_LENGTH })}
      </p>
      <div className="flex items-center justify-center gap-2 mb-3" aria-hidden="true">
        {Array.from({ length: KEY_LENGTH }, (_, k) => (
          <span key={k} className={`h-2.5 rounded-full transition-all ${k < picks.length ? 'w-2.5 bg-brand-400' : k === step ? 'w-6 bg-brand-400/60' : 'w-2.5 bg-white/20'}`} />
        ))}
      </div>
      <div key={step} className="grid grid-cols-3 gap-3 max-w-[16rem] mx-auto animate-fade-in" role="group" aria-label={tr('Step {n} of {total}', { n: step + 1, total: KEY_LENGTH })}>
        {order[step].map((i) => (
          <button
            key={i}
            type="button"
            onClick={() => tap(i)}
            disabled={disabled || done}
            className={`aspect-square rounded-2xl text-4xl flex items-center justify-center border-2 transition ${flash === i ? 'border-brand-400 bg-brand-500/30 scale-95' : dark ? 'border-white/10 bg-slate-900/70 hover:border-white/30' : 'border-white/10 bg-white/5 hover:border-white/30'}`}
          >
            {PICTURES[i]}
          </button>
        ))}
      </div>
      {picks.length > 0 && !done && !disabled && flash === null && (
        <button type="button" className="flex items-center gap-1 mx-auto mt-3 text-xs text-sky-200 hover:text-white" onClick={() => setPicks(picks.slice(0, -1))}>
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />{tr('Back')}
        </button>
      )}
    </div>
  )
}
