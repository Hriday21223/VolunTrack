// Pure rules for the fuller Task Maker profile (#1796): a one-line mission,
// how volunteers should get in touch, the logo's size, and when a "verified"
// badge is honest. No database here, so tests/organizerProfileRules.test.js
// can check it.

export const MAX_MISSION = 200
// A logo is shown small, so it's shrunk on the device (400 px JPEG) and kept
// well under the help desk's picture limit.
export const MAX_LOGO_BYTES = 200 * 1024

// Ways a volunteer can reach a Task Maker without ever seeing their email:
// the task's public questions, the event group messages (approved
// volunteers), or the phone number on the task (approved volunteers).
export const CONTACT_PREFS = ['questions', 'event_messages', 'phone']

// The cleaned mission, null for "none", or undefined when it isn't acceptable.
export function cleanMission(raw) {
  if (raw == null) return null
  if (typeof raw !== 'string') return undefined
  const v = raw.replace(/\s+/g, ' ').trim()
  if (!v) return null
  if (v.length > MAX_MISSION) return undefined
  return v
}

// The prefs in CONTACT_PREFS order, or undefined when any isn't on the list.
export function cleanContactPrefs(raw) {
  if (raw == null) return []
  if (!Array.isArray(raw) || !raw.every((p) => typeof p === 'string' && CONTACT_PREFS.includes(p))) return undefined
  return CONTACT_PREFS.filter((p) => raw.includes(p))
}

// A badge only where VolunTrack really checked the account: an organization
// (signed up with a code our team issued, and paying), or a school on the
// paid school plan (same), or a school whose organization pays. Free clubs
// prove only an email, and individual Task Makers have no check at all, so
// they get none, unless a VolunTrack admin reviewed and verified them as a
// partner nonprofit (#1801, users.verified_partner_at): 'partner'.
// Returns 'organization' | 'school' | 'partner' | null.
export function verifiedKind({ role, orgPaid = false, schoolPlan = null, schoolPaid = false, schoolOrgPaid = false, verifiedPartner = false } = {}) {
  if (role === 'org') return orgPaid ? 'organization' : null
  if (role === 'volunteer') return verifiedPartner ? 'partner' : null
  if (role === 'school' || role === 'school_staff') {
    if (schoolOrgPaid) return 'school'
    if (schoolPlan === 'school' && schoolPaid) return 'school'
  }
  return null
}
