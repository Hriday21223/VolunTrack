import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, School, Share2 } from 'lucide-react'
import { useSchoolLook, safeLogo, safeColor, schoolAppName } from '@/lib/schoolLook.js'
import SchoolLogo from '@/components/SchoolLogo.jsx'
import { LINKTREE_URL } from '@/lib/social.js'
import { lookUpAnyCode, forgetTenantCode, clearTenantCache, rememberedAppCode } from '@/lib/tenant.js'
import { tr } from '@/lib/i18n.js'
import { useIntroDone } from '@/lib/appIntro.js'
import LanguagePicker from '@/components/LanguagePicker.jsx'
import AccessibilitySettings from '@/components/AccessibilitySettings.jsx'

// The signed-out start screen inside the native apps. On the website "/" is
// the marketing page (About.jsx); someone who has installed the app has
// already been sold, so they get straight to signing in.
export default function AppWelcome() {
  // The school code turns the app into the school's (#1635): its logo, name
  // and colour here, on sign-in and, once signed in, in the top and tab bars.
  const remembered = useSchoolLook()
  // The panel rises once the opening logo animation is over (#1669).
  const introDone = useIntroDone()
  const [picked, setPicked] = useState(undefined) // undefined = use remembered
  const look = picked === undefined ? remembered : picked
  const [asking, setAsking] = useState(false)
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const submitCode = async (e) => {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      const t = await lookUpAnyCode(code)
      if (!t) { setErr(tr('No school found with that code, or it was already used. Check it with your adviser.')); return }
      clearTenantCache()
      setPicked({ name: t.name, logo: safeLogo(t.branding?.logoUrl), color: safeColor(t.branding?.color) })
      setAsking(false)
      setCode('')
    } catch {
      setErr(tr('Couldn’t check that code. Check your connection and try again.'))
    } finally {
      setBusy(false)
    }
  }
  const notMySchool = () => { forgetTenantCode(); setPicked(null) }

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#071117] text-earth-100">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-24 top-10 h-80 w-80 rounded-full bg-brand-500/25 blur-3xl" style={look?.color ? { backgroundColor: look.color, opacity: 0.3 } : undefined} />
        <div className="absolute -right-20 bottom-40 h-72 w-72 rounded-full bg-sky-500/10 blur-3xl" />
      </div>

      {/* Two parts (#1667): the logo up top, and the buttons on a panel that
          rises from the bottom. */}
      <div className="relative flex min-h-screen flex-col">
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center animate-fade-in-up">
          {/* The same artwork as the home-screen icon (resources/icon-only.png). */}
          <SchoolLogo
            src={look?.logo}
            className="mb-6 h-24 w-24 rounded-[1.6rem] bg-white object-contain p-2 shadow-2xl shadow-black/40"
            fallback={(
              <img
                src={`${import.meta.env.BASE_URL}app-icon.png`}
                alt=""
                className="mb-6 h-24 w-24 rounded-[1.6rem] shadow-2xl shadow-brand-900/40"
              />
            )}
          />
          {look ? (
            <>
              <h1 className="font-display text-3xl font-bold tracking-tight">{look.name}</h1>
              {look.color && <span className="mt-3 h-1 w-16 rounded-full" style={{ backgroundColor: look.color }} aria-hidden="true" />}
              <p className="mt-3 flex items-center gap-1.5 text-sm text-earth-300">
                <img src={`${import.meta.env.BASE_URL}app-icon.png`} alt="" className="h-5 w-5 rounded-md" />
                <span className="font-semibold text-earth-100">{schoolAppName(look.name)}</span>
              </p>
              {rememberedAppCode() && <p className="mt-2 text-sm text-brand-200">{tr('Your code will add your new account to {school}.', { school: look.name })}</p>}
              <button type="button" onClick={notMySchool} className="mt-2 text-xs text-earth-400 underline">{tr('Not from {school}?', { school: look.name })}</button>
            </>
          ) : (
            <>
              <h1 className="font-display text-4xl font-bold tracking-tight">VolunTrack</h1>
              <p className="mt-3 max-w-xs text-base text-earth-300">
                {tr('Log your volunteer hours, hit your goals, and share your record with your school.')}
              </p>
            </>
          )}
        </div>

        {/* Phone-width on iPad, Mac and Apple Vision Pro windows (#1573).
            pb-28 keeps the settings above the floating Help button (#1571). */}
        <div className={`mx-auto w-full max-w-md rounded-t-[2rem] border-x border-t border-white/10 bg-[#0c1912]/95 px-6 pt-3 pb-28 shadow-[0_-20px_60px_rgba(0,0,0,0.45)] backdrop-blur ${introDone ? 'animate-sheet-up' : 'invisible'}`} style={{ animationDelay: '150ms' }}>
          <div className="mx-auto mb-5 h-1.5 w-12 rounded-full bg-white/15" aria-hidden="true" />
          <div className="space-y-3">
          <Link to="/login" className="btn-primary flex w-full items-center justify-center gap-2 py-4 text-base">
            {tr('Sign in')}{' '}<ArrowRight className="h-5 w-5" />
          </Link>
          <Link
            to="/register"
            className="flex w-full items-center justify-center rounded-xl border border-white/15 bg-white/5 py-4 text-base font-semibold text-earth-100 active:bg-white/10"
          >
            {tr('Create an account')}
          </Link>
          {!look && !asking && (
            <button type="button" onClick={() => setAsking(true)} className="flex w-full items-center justify-center gap-2 py-2 text-sm font-medium text-brand-300">
              <School className="h-4 w-4" aria-hidden="true" /> {tr('Have a school code?')}
            </button>
          )}
          {asking && (
            <form onSubmit={submitCode} className="rounded-2xl border border-white/10 bg-white/5 p-3 text-left">
              <label htmlFor="app-school-code" className="text-sm font-medium">{tr('Your school’s code')}</label>
              <p className="text-xs text-earth-400">{tr('Your adviser gives you this: your school’s code, or a code just for you. The app then shows your school’s logo and colours.')}</p>
              <div className="mt-2 flex gap-2">
                <input id="app-school-code" className="input flex-1" value={code} onChange={(e) => setCode(e.target.value)} placeholder="cisd-12345" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
                <button type="submit" className="btn-secondary" disabled={!code.trim() || busy}>{busy ? tr('Checking…') : tr('Use code')}</button>
              </div>
              {err && <p role="alert" className="mt-2 text-xs text-rose-300">{err}</p>}
              <button type="button" onClick={() => { setAsking(false); setErr('') }} className="mt-2 text-xs text-earth-400 underline">{tr('Cancel')}</button>
            </form>
          )}
          <a href={LINKTREE_URL} target="_blank" rel="noopener noreferrer" className="flex w-full items-center justify-center gap-2 py-2 text-sm font-medium text-brand-300">
            <Share2 className="h-4 w-4" aria-hidden="true" /> {tr('Follow VolunTrack (Instagram and more)')}
          </a>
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
    </div>
  )
}
