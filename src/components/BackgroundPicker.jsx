import { useState } from 'react'
import { Ban, Droplets, ImagePlus } from 'lucide-react'
import { BACKGROUNDS } from '@/lib/callBackground.js'
import { shrinkImage } from '@/lib/helpChat.js'
import { tr } from '@/lib/i18n.js'

const label = (id) => ({ none: tr('None'), blur: tr('Blur'), green: tr('Green'), library: tr('Library'), park: tr('Park'), room: tr('Room'), mine: tr('Your own picture') })[id]
const ICON = { none: Ban, blur: Droplets }

// What's behind you in a video call (src/lib/callBackground.js).
export default function BackgroundPicker({ value, busy, onPick, onError }) {
  const [mine, setMine] = useState(value.id === 'mine' ? value : null)
  const upload = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const bg = { id: 'mine', src: await shrinkImage(file, 1280) }
      setMine(bg); onPick(bg)
    } catch { onError(tr('Could not add that picture. Try another one.')) }
  }
  const box = 'relative w-16 h-12 rounded-lg overflow-hidden border-2 grid place-items-center bg-earth-700 text-white'
  return (
    <div role="group" aria-label={tr('Background')} className="flex flex-wrap justify-center gap-2" data-testid="background-picker">
      {[...BACKGROUNDS, ...(mine ? [mine] : [])].map((b) => {
        const Icon = ICON[b.id]
        const on = value.id === b.id && value.src === b.src
        return (
          <button key={b.id} type="button" disabled={busy} aria-pressed={on} aria-label={label(b.id)} title={label(b.id)} onClick={() => onPick(b)}
            className={`${box} ${on ? 'border-brand-400' : 'border-transparent'} disabled:opacity-60`}>
            {b.src ? <img src={b.src} alt="" className="w-full h-full object-cover" /> : <Icon className="w-5 h-5" aria-hidden="true" />}
          </button>
        )
      })}
      <label className={`${box} border-transparent cursor-pointer focus-within:border-brand-400 ${busy ? 'opacity-60' : ''}`} title={tr('Add a picture')}>
        <ImagePlus className="w-5 h-5" aria-hidden="true" />
        <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} aria-label={tr('Add a picture')} onChange={upload} />
      </label>
    </div>
  )
}
