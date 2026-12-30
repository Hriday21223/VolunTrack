// On/off switches for optional features (#1805, #1832). Pure: no database, no
// Node APIs, so the browser imports this same file through the
// `@featureSwitches` alias (vite.config.js / jsconfig.json) and the settings
// cards, useFeature() and the server's featureOnFor() all read one registry.
//
// Who decides, highest first:
//   1. VolunTrack admin's global "off" (Admin → Maintenance → Features) — wins.
//   2. The school's own choice (main school account; co-advisers read only).
//   3. A Task Maker's own choice (users.feature_switches, role volunteer).
//   4. The school's organization's choice (an org account for its schools).
//   5. The feature's defaultOn.
// A level only counts for features whose `scope` includes it. Unknown keys
// are always off.

export const SCOPES = ['school', 'org', 'organizer']

// ─── The registry ─────────────────────────────────────────────────────────
// ADDING A FEATURE (one block per feature, keep the keys in alphabetical order
// so parallel PRs don't touch the same lines):
//
//   my_feature: {
//     label: 'Short name',                 // also add to all 10 src/locales/
//     description: 'One plain sentence.',  // also add to all 10 src/locales/
//     scope: ['school', 'org', 'organizer'], // who may switch it
//     defaultOn: false,
//     risky: true,                          // optional: shows a warning line
//   },
//
// Then gate the UI with useFeature('my_feature') and the routes with
// `await featureOnFor(req.auth, 'my_feature')` (server/featureAccess.js).
// See CLAUDE.md → "Optional features".
export const FEATURES = {
  carbon_calculator: {
    label: 'Carbon estimate',
    description: 'Shows students a rough estimate of the carbon their Environmental hours helped save, with the formula.',
    scope: ['school', 'org'],
    defaultOn: false,
  },
  daily_checkin: {
    label: 'Daily check-in',
    description: 'Students can tap once a day to keep a light streak. No reminders and no pressure.',
    scope: ['school', 'org'],
    defaultOn: false,
  },
  journal: {
    label: 'Private journal',
    description: 'Students can write short reflections that only they can read.',
    scope: ['school', 'org'],
    defaultOn: false,
  },
  photo_gallery: {
    label: 'Event photo gallery',
    description: 'Schools and Task Makers share event photos. An adviser approves each one, only signed-in members of that school or event see them, and students can ask for a photo to come down.',
    scope: ['school', 'org', 'organizer'],
    defaultOn: false,
    risky: true,
  },
  public_impact_page: {
    label: 'Public impact page',
    description: 'A public page with your school’s total hours and causes. Never any student names.',
    scope: ['school', 'org'],
    defaultOn: false,
  },
  quests: {
    label: 'Quests',
    description: 'Set simple goals for students, like 5 hours of Environmental volunteering this month, and show their progress.',
    scope: ['school', 'org'],
    defaultOn: false,
  },
  // Sample entry so the system has something to resolve; hidden from the
  // settings cards. Leave it in place (tests use it).
  sample_switch: {
    label: 'Sample switch',
    description: 'Does nothing. Shows how a feature entry looks.',
    scope: ['school', 'org', 'organizer'],
    defaultOn: false,
    hidden: true,
  },
  shoutouts: {
    label: 'Shoutouts',
    description: 'Advisers and Task Makers can praise a student. Only that student and their parents see it.',
    scope: ['school', 'org', 'organizer'],
    defaultOn: false,
  },
}
// ─── end of registry ──────────────────────────────────────────────────────

export const MAX_SWITCH_KEYS = 200

function isFeature(key) {
  return typeof key === 'string' && Object.hasOwn(FEATURES, key)
}

function choiceIn(switches, key) {
  if (!switches || typeof switches !== 'object' || !Object.hasOwn(switches, key)) return undefined
  const v = switches[key]
  return typeof v === 'boolean' ? v : undefined
}

// The single precedence rule. `adminOff` is { key: true } for features the
// VolunTrack admin turned off everywhere.
export function isFeatureOn(key, { adminOff, orgSwitches, schoolSwitches, organizerSwitches } = {}) {
  if (!isFeature(key)) return false
  const f = FEATURES[key]
  if (choiceIn(adminOff, key) === true) return false
  const levels = [['school', schoolSwitches], ['organizer', organizerSwitches], ['org', orgSwitches]]
  for (const [tenant, switches] of levels) {
    if (!f.scope.includes(tenant)) continue
    const v = choiceIn(switches, key)
    if (v !== undefined) return v
  }
  return f.defaultOn === true
}

// Every registered feature → on/off for one person.
export function resolveFeatures(ctx = {}) {
  const out = {}
  for (const key of Object.keys(FEATURES)) out[key] = isFeatureOn(key, ctx)
  return out
}

// Features a tenant may switch ('school' | 'org' | 'organizer'), or every one
// for 'admin'. `includeHidden` for tests and the server's checks.
export function featuresFor(tenant, { includeHidden = false } = {}) {
  return Object.entries(FEATURES)
    .filter(([, f]) => (includeHidden || !f.hidden) && (tenant === 'admin' || f.scope.includes(tenant)))
    .map(([key, f]) => ({ key, label: f.label, description: f.description, scope: [...f.scope], defaultOn: f.defaultOn === true, risky: f.risky === true }))
}

// Checks a PUT body's `switches` ({ key: true | false | null }, null = back to
// inherited) for one tenant and merges it over what's stored. Returns
// { switches, changed } or { error }.
export function applySwitchChanges(stored, body, tenant) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Send switches as an object.' }
  const keys = Object.keys(body)
  if (keys.length === 0) return { error: 'Nothing to change.' }
  if (keys.length > MAX_SWITCH_KEYS) return { error: 'Too many switches.' }
  const next = {}
  // Keep only still-registered keys from what was stored.
  if (stored && typeof stored === 'object') {
    for (const [k, v] of Object.entries(stored)) if (isFeature(k) && typeof v === 'boolean') next[k] = v
  }
  const changed = []
  for (const key of keys) {
    if (!isFeature(key)) return { error: `Unknown feature: ${String(key).slice(0, 60)}` }
    if (tenant !== 'admin' && !FEATURES[key].scope.includes(tenant)) return { error: `That feature can't be switched here: ${key}` }
    const v = body[key]
    if (v === null) delete next[key]
    else if (typeof v === 'boolean') next[key] = v
    else return { error: `Use true, false or null for ${key}.` }
    changed.push(key)
  }
  return { switches: next, changed }
}

// The admin's kill list is stored as { key: true } (off everywhere). The PUT
// takes { key: false } = off everywhere, { key: true | null } = not killed.
export function applyAdminChanges(storedOff, body) {
  const r = applySwitchChanges(null, body, 'admin')
  if (r.error) return r
  const off = {}
  if (storedOff && typeof storedOff === 'object') {
    for (const [k, v] of Object.entries(storedOff)) if (isFeature(k) && v === true) off[k] = true
  }
  for (const key of r.changed) {
    if (body[key] === false) off[key] = true
    else delete off[key]
  }
  return { off, changed: r.changed }
}
