// Client side of tenant-defined requirements. The rules themselves live in
// server/requirements.js and are imported here through the @policy alias, so
// the Log Hours form and the API apply one implementation rather than two that
// drift apart. See server/routes/requirements.js for the endpoints.

import { useEffect, useState } from 'react'
import { resolvePolicy, validateLogAgainstPolicy, goalHoursFor, signatureNeeds, awardFor, requirementShortfall, isLockedDate, lockedMessage, placeApproved, placeKey } from '@policy'

export { validateLogAgainstPolicy, goalHoursFor, signatureNeeds, awardFor, requirementShortfall, isLockedDate, lockedMessage, placeApproved, placeKey }
export { SIGNATURE_MODES, SIGNERS, classifyFormUrl } from '@policy'
export { SCHOOL_GRADES, gradeKey, gradeLabel, gradeName, gradeOptionLabel, currentTerm } from '@policy'
export { CUSTOM_FIELD_TYPES, SECTIONS, DEFAULTS, normalizePolicy } from '@policy'
export { isOwnEmail, OWN_EMAIL_AS_SUPERVISOR, isParentEmail, PARENT_EMAIL_AS_SUPERVISOR } from '@policy'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

function authHeaders() {
  const token = localStorage.getItem('voluntrack:auth_token')
  return token ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` } : null
}

// What an account with no school — or no backend at all — is held to. The app
// is fully usable in client-only mode, so this has to be a real answer rather
// than a loading state that never resolves.
export const NO_TENANT = (() => {
  const { policy, sources } = resolvePolicy({})
  return { policy, sources, schoolName: null, organizationName: null, goalHours: null, grade: null }
})()

export async function fetchMyRequirements() {
  const headers = authHeaders()
  if (!headers) return NO_TENANT
  try {
    const res = await fetch(`${apiUrl}/requirements/mine`, { headers })
    if (!res.ok) return NO_TENANT
    const body = await res.json()
    return { ...NO_TENANT, ...body }
  } catch {
    return NO_TENANT
  }
}

/** The caller's effective requirements, with the permissive default up front. */
export function useMyRequirements() {
  const [state, setState] = useState({ ...NO_TENANT, loading: true })
  useEffect(() => {
    let live = true
    fetchMyRequirements().then((r) => { if (live) setState({ ...r, loading: false }) })
    return () => { live = false }
  }, [])
  return state
}

/**
 * Which of the form's own long-standing required fields still apply.
 *
 * Location, supervisor and proof have always been mandatory on this form, and
 * a tenant that has configured nothing keeps that — the permissive server
 * defaults exist so the *API* behaves as it always did, not to quietly relax
 * the form for every school at once.
 *
 * Once a school or org does define logRules, that policy is the answer,
 * including switching one of these off: a tenant that says proof is optional
 * has said so deliberately.
 *
 * A signatures rule adds to these, depending on the entry: a supervisor who
 * signs needs a name, and an email to get the signing link — unless they sign
 * right here on the device (`signsInPerson`), or the entry is on a VolunTrack
 * task (`taskLinked`), whose organizer signs it off in the app. The server's
 * validateLogAgainstPolicy waives the same fields for the same entries.
 */
export function formFieldRequirements({ policy, sources }, { taskLinked = false, signsInPerson = false } = {}) {
  const configured = ['school', 'template', 'organization'].includes(sources?.logRules)
  const rules = policy?.logRules || {}
  const needs = signatureNeeds(policy)
  // The school's own rules ask for a supervisor on every entry — or, with no
  // rules of its own, the form's long-standing default does.
  const supervisorByRule = !configured || Boolean(rules.supervisorRequired)
  const signerWaived = needs.supervisorSignature && (taskLinked || signsInPerson)
  return {
    locationRequired: !configured || Boolean(rules.locationRequired),
    supervisorNameRequired: supervisorByRule || (needs.supervisorSignature && !taskLinked),
    supervisorEmailRequired: (configured && Boolean(rules.supervisorRequired))
      || (supervisorByRule && !signerWaived)
      || (needs.supervisorSignature && !signerWaived),
    // Proof is optional unless the school asks for it (#1655).
    proofRequired: Boolean(rules.proofRequired) || needs.signedFormUpload,
    orgNameRequired: configured && Boolean(rules.orgNameRequired),
  }
}

/** Human-readable list of the extra rules, for a "what my school asks" panel. */
export function describePolicy(policy) {
  const rules = policy?.logRules
  if (!rules) return []
  const out = []
  if (rules.proofRequired) out.push('A proof file on every entry')
  if (rules.supervisorRequired) out.push('A supervisor name and email')
  if (rules.locationRequired) out.push('A location')
  if (rules.orgNameRequired) out.push('The organization you volunteered with')
  if (rules.notesMinLength > 0) out.push(`A description of at least ${rules.notesMinLength} characters`)
  if (rules.minHoursPerEntry != null) out.push(`At least ${rules.minHoursPerEntry} hour(s) per entry`)
  if (rules.maxHoursPerEntry != null) out.push(`At most ${rules.maxHoursPerEntry} hour(s) per entry`)
  if (rules.maxHoursPerDay != null) out.push(`At most ${rules.maxHoursPerDay} hour(s) on one day`)
  if (rules.maxBackdateDays != null) out.push(`Logged within ${rules.maxBackdateDays} day(s) of the activity`)
  if (rules.lockedBefore) {
    const [y, m, d] = String(rules.lockedBefore).split('-').map(Number)
    out.push(`Only hours from ${new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })} on`)
  }
  if (rules.allowFutureHours) out.push('Hours can be logged ahead for future dates')
  if (rules.allowedCategories?.length) out.push(`Only these categories: ${rules.allowedCategories.join(', ')}`)
  const needs = signatureNeeds(policy)
  if (needs.supervisorSignature && needs.studentSignature) out.push('Signed by you and your supervisor')
  else if (needs.supervisorSignature) out.push('Signed by your supervisor')
  else if (needs.studentSignature) out.push('Signed by you')
  if (needs.formSubmitted) out.push('Your school’s form, filled in')
  if (needs.signedFormUpload) out.push('Your school’s signed form, uploaded')
  return out
}

// ---------------------------------------------------------------------------
// Admin editor
// ---------------------------------------------------------------------------

export async function fetchSchoolRequirements() {
  const headers = authHeaders()
  if (!headers) throw new Error('Sign in to manage requirements.')
  const res = await fetch(`${apiUrl}/requirements/school`, { headers })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error || 'Could not load requirements.')
  return body
}

export async function saveSchoolRequirements(policy) {
  const headers = authHeaders()
  if (!headers) throw new Error('Sign in to manage requirements.')
  const res = await fetch(`${apiUrl}/requirements/school`, { method: 'PUT', headers, body: JSON.stringify(policy) })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error || 'Could not save requirements.')
  return body
}

export async function fetchOrgRequirements() {
  const headers = authHeaders()
  if (!headers) throw new Error('Sign in to manage requirements.')
  const res = await fetch(`${apiUrl}/requirements/organization`, { headers })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error || 'Could not load requirements.')
  return body
}

export async function saveOrgRequirements(policy) {
  const headers = authHeaders()
  if (!headers) throw new Error('Sign in to manage requirements.')
  const res = await fetch(`${apiUrl}/requirements/organization`, { method: 'PUT', headers, body: JSON.stringify(policy) })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error || 'Could not save requirements.')
  return body
}

// Signing a certificate on a phone (#548): a one-time link shown as a QR code.
async function signCall(path, { method = 'GET', body, auth = true } = {}) {
  const headers = auth ? authHeaders() : { 'Content-Type': 'application/json' }
  if (!headers) throw new Error('Sign in again to continue.')
  const res = await fetch(`${apiUrl}/requirements/certificate-sign${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.')
  return data
}

export const startCertificateSign = (signerName) => signCall('', { method: 'POST', body: { signerName } })
export const certificateSignStatus = (token) => signCall(`/${encodeURIComponent(token)}/status`)
export const fetchCertificateSignRequest = (token) => signCall(`/${encodeURIComponent(token)}`, { auth: false })
export const submitCertificateSign = (token, signatureImage) =>
  signCall(`/${encodeURIComponent(token)}`, { method: 'POST', body: { signatureImage }, auth: false })

// Requirement templates (#577): an organization's named rule sets.
async function templateCall(path, { method = 'GET', body } = {}) {
  const headers = authHeaders()
  if (!headers) throw new Error('Sign in to manage requirements.')
  const res = await fetch(`${apiUrl}/requirements/organization${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.')
  return data
}
export const listTemplates = () => templateCall('/templates').then((d) => d.templates || [])
export const createTemplate = (name) => templateCall('/templates', { method: 'POST', body: { name } }).then((d) => d.template)
export const fetchTemplate = (id) => templateCall(`/templates/${encodeURIComponent(id)}`)
export const saveTemplate = (id, policy) => templateCall(`/templates/${encodeURIComponent(id)}`, { method: 'PUT', body: policy })
export const deleteTemplate = (id) => templateCall(`/templates/${encodeURIComponent(id)}`, { method: 'DELETE' })
export const assignTemplate = (schoolId, templateId) =>
  templateCall(`/schools/${encodeURIComponent(schoolId)}/template`, { method: 'PUT', body: { templateId } })
