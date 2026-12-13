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
