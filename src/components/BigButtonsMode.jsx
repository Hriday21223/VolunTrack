import { useEffect } from 'react'
import { useFeature } from '@/lib/useFeature.js'
import { useDisplayPrefs } from '@/hooks/useDisplayPrefs.js'

// Big buttons (#1805, optional feature big_buttons): sets data-buttons="big"
// on <html> while the feature is on for this account and the person turned it
// on in Settings → Accessibility (kept on this device only). Renders nothing.
export default function BigButtonsMode() {
  const on = useFeature('big_buttons')
  const { bigButtons } = useDisplayPrefs()
  useEffect(() => {
    const html = document.documentElement
    if (on && bigButtons) html.setAttribute('data-buttons', 'big')
    else html.removeAttribute('data-buttons')
  }, [on, bigButtons])
  return null
}
