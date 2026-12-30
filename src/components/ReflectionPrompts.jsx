import { useState } from 'react'
import { Lightbulb } from 'lucide-react'
import { useFeature } from '@/lib/useFeature.js'
import { REFLECTION_PROMPTS, addPrompt } from '@/lib/reflectionPrompts.js'
import { tr } from '@/lib/i18n.js'

// "Need ideas?" under "What did you learn?" (#1840): question starters a
// student taps to add to the box. Only when the school turned on
// `reflection_prompts`. No AI; the answer is the student's own.
export default function ReflectionPrompts({ value, onChange }) {
  const on = useFeature('reflection_prompts')
  const [open, setOpen] = useState(false)
  if (!on) return null
  return (
    <div className="mt-2">
      <button type="button" className="btn-sm btn-ghost inline-flex items-center gap-1" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Lightbulb className="w-4 h-4" aria-hidden="true" /> {open ? tr('Hide ideas') : tr('Need ideas?')}
      </button>
      {open && (
        <div className="mt-2">
          <p className="text-xs text-earth-500 dark:text-earth-400 mb-2">{tr('Tap a question to add it, then answer it in your own words.')}</p>
          <div className="flex flex-wrap gap-2">
            {REFLECTION_PROMPTS.map((p) => {
              const q = p.text()
              return (
                <button key={q} type="button" className="chip text-left bg-brand-500/10 text-brand-700 dark:text-brand-300 hover:bg-brand-500/20" onClick={() => onChange(addPrompt(value, q))}>
                  {q}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
