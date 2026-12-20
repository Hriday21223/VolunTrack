import { useEffect, useRef, useState } from 'react'
import { isNativeApp } from '@/lib/platform.js'
import { reducedMotion } from '@/lib/motion.js'
import { tr } from '@/lib/i18n.js'
import { markIntroDone } from '@/lib/appIntro.js'

// The apps only (#1667): each time the app opens, the VolunTrack logo
// animation plays over everything (about 4.5 seconds) while the app loads
// underneath, then fades away. A tap skips it. With motion turned off it's a
// still logo for under a second. Shown once per launch.
const LONG_MS = 4500
const SHORT_MS = 800
const FADE_MS = 450
let shownThisLaunch = false

export default function AppIntro() {
  const [phase, setPhase] = useState(() => (isNativeApp && !shownThisLaunch ? 'show' : 'done'))
  useEffect(() => { if (phase === 'done') markIntroDone() }, [phase])
  const still = useRef(reducedMotion())

  useEffect(() => {
    if (phase !== 'show') return undefined
    shownThisLaunch = true
    const t = setTimeout(() => setPhase('fade'), still.current ? SHORT_MS : LONG_MS)
    return () => clearTimeout(t)
  }, [phase])
  useEffect(() => {
    if (phase !== 'fade') return undefined
    const t = setTimeout(() => setPhase('done'), FADE_MS)
    return () => clearTimeout(t)
  }, [phase])

  if (phase === 'done') return null
  const base = import.meta.env.BASE_URL
  return (
    <div
      role="presentation"
      onClick={() => setPhase('fade')}
      className={`fixed inset-0 z-[300] flex flex-col items-center justify-center bg-[#071117] transition-opacity ease-out ${phase === 'fade' ? 'opacity-0' : 'opacity-100'}`}
      style={{ transitionDuration: `${FADE_MS}ms` }}
    >
      <div className="pointer-events-none absolute -left-24 top-16 h-80 w-80 rounded-full bg-brand-500/25 blur-3xl" />
      <div className="pointer-events-none absolute -right-20 bottom-24 h-72 w-72 rounded-full bg-sky-500/10 blur-3xl" />
      <div className="relative h-[min(68vw,320px)] w-[min(68vw,320px)] overflow-hidden rounded-full shadow-[0_0_80px_rgba(110,200,140,0.25)] animate-scale-in">
        {still.current ? (
          <img src={`${base}intro/logo-intro-poster.jpg`} alt="" className="h-full w-full scale-[1.04] object-cover" />
        ) : (
          <video
            src={`${base}intro/logo-intro.mp4`}
            poster={`${base}intro/logo-intro-poster.jpg`}
            autoPlay muted playsInline preload="auto" disablePictureInPicture
            className="h-full w-full scale-[1.04] object-cover"
            aria-hidden="true"
          />
        )}
      </div>
      <h1 className="relative mt-8 font-display text-4xl font-bold tracking-tight text-white animate-fade-in-up" style={{ animationDelay: '350ms' }}>VolunTrack</h1>
      <p className="relative mt-2 text-sm text-earth-300 animate-fade-in-up" style={{ animationDelay: '600ms' }}>{tr('Every hour counts.')}</p>
      <span className="sr-only">{tr('Loading VolunTrack')}</span>
    </div>
  )
}
