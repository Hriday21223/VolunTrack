import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { tr } from '@/lib/i18n.js'
import { pageTitleParts } from '@/lib/pageTitles.js'

// Names the browser tab after the open page and tab (see pageTitles.js).
export default function RouteTitle() {
  const { pathname } = useLocation()
  useEffect(() => {
    const parts = pageTitleParts(pathname)
    if (parts.length) document.title = [...parts.map(p => tr(p)), 'VolunTrack'].join(' · ')
  }, [pathname])
  return null
}
