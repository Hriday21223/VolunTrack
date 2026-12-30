// Pure rules for a Task Maker's page extras (#1805, part of #1840): a
// fundraising goal bar, outside links for donations / merch / tickets, and a
// sponsor list. No database here, so tests/organizerExtras.test.js can check
// it. VolunTrack never handles money: the goal bar is two numbers the Task
// Maker types in, and the links open the organization's own https pages.

import validator from 'validator'

export const MAX_GOAL = 10_000_000
export const MAX_GOAL_LABEL = 80
export const MAX_SPONSORS = 12
export const MAX_SPONSOR_NAME = 80
export const MAX_LINK = 300
export const SUPPORT_KINDS = ['donate', 'merch', 'tickets']

// https only, a real host name, no user:password@ part. The cleaned value,
// null for empty, or undefined when it isn't acceptable.
export function cleanHttpsLink(raw) {
  if (raw == null) return null
  if (typeof raw !== 'string') return undefined
  const v = raw.trim()
  if (!v) return null
  if (v.length > MAX_LINK || !/^https:\/\//i.test(v)) return undefined
  if (!validator.isURL(v, { protocols: ['https'], require_protocol: true, require_tld: true, disallow_auth: true, allow_underscores: false })) return undefined
  return v
}

const money = (v) => {
  if (typeof v === 'string' && v.trim() !== '') v = Number(v.replace(/[$,\s]/g, ''))
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > MAX_GOAL) return undefined
  return Math.round(v * 100) / 100
}

// { goal, raised, label } → the cleaned object, null to clear it (goal 0 or
// missing), or { error }.
export function cleanFundraising(body) {
  if (body == null || body.goal == null || body.goal === '' || body.goal === 0) return null
  if (typeof body !== 'object' || Array.isArray(body)) return { error: 'Send the goal as an object.' }
  const goal = money(body.goal)
  if (goal === undefined || goal <= 0) return { error: `The goal must be a number between 1 and ${MAX_GOAL.toLocaleString('en-US')}.` }
  const raised = body.raised == null || body.raised === '' ? 0 : money(body.raised)
  if (raised === undefined) return { error: 'The amount raised must be a number of 0 or more.' }
  let label = body.label == null ? '' : body.label
  if (typeof label !== 'string') return { error: 'The goal name must be text.' }
  label = label.replace(/\s+/g, ' ').trim()
  if (label.length > MAX_GOAL_LABEL) return { error: `Keep the goal name under ${MAX_GOAL_LABEL} characters.` }
  return { goal, raised, label }
}

// How full the bar is, 0–100 (a goal passed shows as full).
export function goalPercent(f) {
  if (!f || !(f.goal > 0)) return 0
  return Math.max(0, Math.min(100, Math.round((Number(f.raised) / f.goal) * 100)))
}

// [{ kind, url }] → the cleaned list (one per kind, in SUPPORT_KINDS order),
// or { error }.
export function cleanSupportLinks(raw) {
  if (raw == null) return []
  if (!Array.isArray(raw) || raw.length > SUPPORT_KINDS.length * 2) return { error: 'Send the links as a list.' }
  const byKind = {}
  for (const item of raw) {
    if (!item || typeof item !== 'object' || !SUPPORT_KINDS.includes(item.kind)) return { error: 'Unknown kind of link.' }
    const url = cleanHttpsLink(item.url)
    if (url === undefined) return { error: 'Each link must be a full address starting with https://' }
    if (url) byKind[item.kind] = url
  }
  return SUPPORT_KINDS.filter((k) => byKind[k]).map((kind) => ({ kind, url: byKind[kind] }))
}

// { name, url } for one sponsor → { name, url } or { error }. The logo is
// checked by the route (parseImage, MAX_LOGO_BYTES, the same as a Task
// Maker's own logo).
export function cleanSponsor(body) {
  if (!body || typeof body !== 'object') return { error: 'Send the sponsor as an object.' }
  const name = typeof body.name === 'string' ? body.name.replace(/\s+/g, ' ').trim() : ''
  if (!name) return { error: 'Give the sponsor a name.' }
  if (name.length > MAX_SPONSOR_NAME) return { error: `Keep the sponsor name under ${MAX_SPONSOR_NAME} characters.` }
  const url = cleanHttpsLink(body.url)
  if (url === undefined) return { error: 'The sponsor link must be a full address starting with https://' }
  return { name, url }
}
