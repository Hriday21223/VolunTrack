// "Add to LinkedIn" (#1451): LinkedIn's own add-to-profile link, which opens
// the person's profile with a Licenses & certifications entry filled in. We
// send nothing to LinkedIn ourselves; the person reviews it and saves it there.
// https://addtoprofile.linkedin.com
export function linkedinAddUrl({ name, certUrl, issued = new Date() } = {}) {
  const p = new URLSearchParams({
    startTask: 'CERTIFICATION_NAME',
    name: String(name || '').slice(0, 100),
    organizationName: 'VolunTrack',
    issueYear: String(issued.getFullYear()),
    issueMonth: String(issued.getMonth() + 1),
  })
  if (certUrl && /^https:\/\//.test(certUrl)) p.set('certUrl', certUrl)
  return `https://www.linkedin.com/profile/add?${p.toString()}`
}

// LinkedIn volunteer experience text (#1837): one entry per organization from
// approved hours only, in the fields LinkedIn's form asks for. Copied by the
// person and pasted on LinkedIn; nothing is sent there.
export const LINKEDIN_VOLUNTEER_ADD_URL = 'https://www.linkedin.com/in/me/edit/forms/volunteer-experience/new/'

const monthYear = (iso) => new Date(`${String(iso).slice(0, 10)}T00:00:00`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })

export function linkedinVolunteerEntries(logs) {
  const groups = new Map()
  for (const l of logs || []) {
    if ((l?.verificationStatus || l?.verification_status) !== 'approved') continue
    const hours = Number(l.hours) || 0
    const name = String(l.orgName || l.location || '').trim()
    if (!name || hours <= 0 || !l.date) continue
    const key = name.toLowerCase()
    const g = groups.get(key) || { organization: name, hours: 0, first: l.date, last: l.date, causes: new Map(), activities: new Set() }
    g.hours += hours
    if (l.date < g.first) g.first = l.date
    if (l.date > g.last) g.last = l.date
    if (l.category) g.causes.set(l.category, (g.causes.get(l.category) || 0) + hours)
    if (l.activity) g.activities.add(String(l.activity).trim())
    groups.set(key, g)
  }
  return [...groups.values()].sort((a, b) => b.hours - a.hours).map((g) => {
    const cause = [...g.causes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || ''
    const hours = Math.round(g.hours * 10) / 10
    const acts = [...g.activities].slice(0, 4).join(', ')
    return {
      key: g.organization.toLowerCase(),
      organization: g.organization,
      role: 'Volunteer',
      cause,
      start: monthYear(g.first),
      end: monthYear(g.last),
      hours,
      description: `${hours} approved volunteer hours${acts ? `: ${acts}` : ''}. Hours confirmed by a supervisor, organizer or school on VolunTrack.`,
    }
  })
}

export function linkedinEntryText(e) {
  return [
    `Organization: ${e.organization}`,
    `Role: ${e.role}`,
    e.cause ? `Cause: ${e.cause}` : null,
    `Start date: ${e.start}`,
    `End date: ${e.end}`,
    `Description: ${e.description}`,
  ].filter(Boolean).join('\n')
}
