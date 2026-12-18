import { Link, useNavigate } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import { isNativeApp } from '@/lib/platform.js'
import { tr } from '@/lib/i18n.js'

// Brand header for the public pages (Terms, Privacy, Contact, Status, and
// Help when signed out). Each page passes its own links on the right.
// In the phone apps these pages open from inside the app (More, Settings, the
// sign-in screen), so they get the app's back bar instead of the website's
// logo and links.
export default function PublicHeader({ children }) {
  const navigate = useNavigate()
  if (isNativeApp) {
    const goBack = () => {
      if ((window.history.state?.idx ?? 0) > 0) navigate(-1)
      else navigate('/', { replace: true })
    }
    return (
      <header className="native-topbar sticky top-[env(safe-area-inset-top)] z-20">
        <div className="flex h-12 items-center px-2">
          <button type="button" onClick={goBack} className="native-back flex items-center gap-0.5 rounded-full py-2 pl-1 pr-3 text-brand-400" aria-label={tr('Back')}>
            <ChevronLeft className="h-6 w-6" />
          </button>
        </div>
      </header>
    )
  }
  return (
    <header className="px-4 md:px-8 py-5 flex items-center justify-between">
      <Link to="/" className="flex items-center gap-2.5">
        <img src={`${import.meta.env.BASE_URL}logo-icon.webp`} alt="" className="w-9 h-9 object-contain" />
        <span className="font-display font-bold text-lg">VolunTrack</span>
      </Link>
      <div className="flex items-center gap-2">{children}</div>
    </header>
  )
}
