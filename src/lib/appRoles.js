// Which accounts the phone apps are for (#1633). Students, parents, Task
// Makers and admins use the apps; school, co-adviser and organization
// accounts use the website only.
export const WEBSITE_ONLY_ROLES = ['school', 'school_staff', 'org']

export function websiteOnlyRole(role) {
  return WEBSITE_ONLY_ROLES.includes(role)
}

// The website's address, for links out of the app.
export function siteUrl(path = '') {
  const base = (import.meta.env?.VITE_SITE_URL || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/$/, '')
  return `${base}${path}`
}
