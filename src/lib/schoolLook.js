import { useEffect, useState } from 'react'
import { useAuth } from '@/hooks/useAuth.jsx'
import { resolveTenant } from '@/lib/tenant.js'

// A school's look in the phone apps (#1635): its logo, name and colour, from
// School setup → Branding. Before sign-in it comes from the school code typed
// on the app's first screen (or remembered from the last sign-in here); once
// signed in, from the student's own school. Only logos the server accepted
// (http(s) or a small data image) and plain hex colours are ever drawn, and
// the colour only paints decoration (a stripe, a dot, a glow), never text or
// buttons, so a pale school colour can't make anything hard to read.

export function safeLogo(url) {
  return /^(https?:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(url || '') ? url : null
}

export function safeColor(hex) {
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex || '') ? hex : null
}

export { schoolInitials, schoolAppName } from '@/lib/schoolInitials.js'

// { name, logo, color } or null when there's nothing of the school's to show.
export function lookFrom({ name, logoUrl, color } = {}) {
  const logo = safeLogo(logoUrl)
  const c = safeColor(color)
  if (!name || !(logo || c)) return null
  return { name, logo, color: c }
}

// Signed-in students (and Task Makers) wear their school's look; signed out,
// the remembered school's. Everyone else gets the normal app.
export function useSchoolLook() {
  const { user } = useAuth()
  const [tenantLook, setTenantLook] = useState(null)
  const signedIn = Boolean(user)
  useEffect(() => {
    if (signedIn) return undefined
    let live = true
    resolveTenant().then((t) => {
      if (live) setTenantLook(t ? lookFrom({ name: t.name, logoUrl: t.branding?.logoUrl, color: t.branding?.color }) : null)
    })
    return () => { live = false }
  }, [signedIn])
  if (user) {
    if (!['student', 'volunteer'].includes(user.role)) return null
    return lookFrom({ name: user.schoolName, logoUrl: user.schoolLogoUrl, color: user.schoolBrandColor })
  }
  return tenantLook
}
