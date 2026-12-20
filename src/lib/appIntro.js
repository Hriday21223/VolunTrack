import { useEffect, useState } from 'react'
import { isNativeApp } from '@/lib/platform.js'

// The opening logo animation in the apps (#1667) tells the rest of the app
// when it's over, so the Face ID / passcode unlock and sign-in wait until
// after it (#1669). On the website it's over at once.
let finish
let introOver = !isNativeApp
const finished = new Promise((resolve) => { finish = () => { introOver = true; resolve() } })
if (!isNativeApp) finish()

export const whenIntroDone = () => finished
export const markIntroDone = () => finish()

// True once the opening animation is over, so a screen can start its own
// entrance (the sign-in panel rising) after it rather than underneath it.
export function useIntroDone() {
  const [done, setDone] = useState(introOver)
  useEffect(() => {
    if (done) return undefined
    let live = true
    finished.then(() => { if (live) setDone(true) })
    return () => { live = false }
  }, [done])
  return done
}
