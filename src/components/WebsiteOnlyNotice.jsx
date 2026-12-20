import { Globe, LogOut, ExternalLink } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth.jsx'
import { isNativeApp } from '@/lib/platform.js'
import { tr } from '@/lib/i18n.js'
import { websiteOnlyRole, siteUrl } from '@/lib/appRoles.js'
import { inTestSession } from '@/lib/testSession.js'

// The card itself: used over the app for a signed-in school/organization
// account, and as the page for school and organization sign-up in the app.
export function WebsiteOnlyCard({ path = '/login', signedIn = false, onSignOut }) {
  const link = siteUrl(path)
  return (
    <div className="w-full max-w-md rounded-2xl border border-white/10 bg-white dark:bg-[#0f1813] p-6 shadow-soft text-earth-900 dark:text-earth-100 text-center">
      <span className="mx-auto w-12 h-12 rounded-2xl grid place-items-center bg-brand-500/15 text-brand-600 dark:text-brand-300">
        <Globe className="w-6 h-6" aria-hidden="true" />
      </span>
      <h2 id="website-only-title" className="mt-3 font-display font-semibold text-lg">
        {tr('School and organization accounts work on the website')}
      </h2>
      <p className="mt-2 text-sm text-earth-600 dark:text-earth-300">
        {tr('The VolunTrack app is for students, parents and event hosts. Schools, club advisers, co-advisers and organizations use VolunTrack on the website, on a computer or in your phone’s browser.')}
      </p>
      <a href={link} target="_blank" rel="noopener noreferrer" className="btn-primary mt-5 w-full inline-flex items-center justify-center gap-2">
        {tr('Open the website')} <ExternalLink className="w-4 h-4" aria-hidden="true" />
      </a>
      <p className="mt-2 text-xs text-earth-500 dark:text-earth-400 break-all">{link.replace(/^https?:\/\//, '')}</p>
      {signedIn && (
        <button type="button" className="btn-ghost mt-4 w-full inline-flex items-center justify-center gap-2" onClick={onSignOut}>
          <LogOut className="w-4 h-4" aria-hidden="true" /> {tr('Sign out')}
        </button>
      )}
    </div>
  )
}

// Apps only: a school, co-adviser or organization account that signs in sees
// this over everything until it signs out (#1633).
export default function WebsiteOnlyNotice() {
  const { user, logout } = useAuth()
  // The admin trying the school or organization test account on a phone
  // (#1671) gets the account as it is on the website.
  if (!isNativeApp || !user || !websiteOnlyRole(user.role) || inTestSession(user)) return null
  return (
    <div style={{ top: 'var(--test-banner, 0px)' }} className="fixed inset-0 z-[220] grid place-items-center bg-earth-50 dark:bg-[#08110c] p-4" role="dialog" aria-modal="true" aria-labelledby="website-only-title">
      <WebsiteOnlyCard signedIn onSignOut={() => logout()} />
    </div>
  )
}

// For /school/register and /organization/register inside the app.
export function WebsiteOnlyPage({ path }) {
  return (
    <div className="min-h-[70vh] grid place-items-center p-4">
      <WebsiteOnlyCard path={path} />
    </div>
  )
}
