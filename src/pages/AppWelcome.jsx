import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { tr } from '@/lib/i18n.js'
import LanguagePicker from '@/components/LanguagePicker.jsx'
import AccessibilitySettings from '@/components/AccessibilitySettings.jsx'

// The signed-out start screen inside the native apps. On the website "/" is
// the marketing page (About.jsx); someone who has installed the app has
// already been sold, so they get straight to signing in.
export default function AppWelcome() {
  return (
    <div className="relative min-h-screen overflow-hidden bg-[#071117] text-earth-100">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-24 top-10 h-80 w-80 rounded-full bg-brand-500/25 blur-3xl" />
        <div className="absolute -right-20 bottom-40 h-72 w-72 rounded-full bg-sky-500/10 blur-3xl" />
      </div>

      {/* pb-28 keeps the settings above the floating Help button (#1571). */}
      <div className="relative flex min-h-screen flex-col px-6 pb-28">
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          {/* The same artwork as the home-screen icon (resources/icon-only.png). */}
          <img
            src={`${import.meta.env.BASE_URL}app-icon.png`}
            alt=""
            className="mb-6 h-24 w-24 rounded-[1.6rem] shadow-2xl shadow-brand-900/40"
          />
          <h1 className="font-display text-4xl font-bold tracking-tight">VolunTrack</h1>
          <p className="mt-3 max-w-xs text-base text-earth-300">
            {tr('Log your volunteer hours, hit your goals, and share your record with your school.')}
          </p>
        </div>

        {/* Phone-width on iPad, Mac and Apple Vision Pro windows (#1573). */}
        <div className="mx-auto w-full max-w-md space-y-3">
          <Link to="/login" className="btn-primary flex w-full items-center justify-center gap-2 py-4 text-base">
            {tr('Sign in')}{' '}<ArrowRight className="h-5 w-5" />
          </Link>
          <Link
            to="/register"
            className="flex w-full items-center justify-center rounded-xl border border-white/15 bg-white/5 py-4 text-base font-semibold text-earth-100 active:bg-white/10"
          >
            {tr('Create an account')}
          </Link>
          <div className="pt-2 flex justify-center"><LanguagePicker compact /></div>
          <div className="flex justify-center"><AccessibilitySettings compact /></div>
          <p className="pt-3 text-center text-xs text-earth-500">
            {tr('By continuing you agree to the')}{' '}
            <Link to="/terms" className="underline">{tr('Terms')}</Link>{' '}{tr('and')}{' '}
            <Link to="/privacy" className="underline">{tr('Privacy Policy')}</Link>.
          </p>
        </div>
      </div>
    </div>
  )
}
