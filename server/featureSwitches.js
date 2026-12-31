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
//     adminOnly: true,                      // optional: only the admin's kill
//                                           // switch decides (VolunTrack-wide
//                                           // public features); pair with
//                                           // defaultOn: true
//   },
//
// Then gate the UI with useFeature('my_feature') and the routes with
// `await featureOnFor(req.auth, 'my_feature')` (server/featureAccess.js).
// See CLAUDE.md → "Optional features".
export const FEATURES = {
  ambassadors: {
    label: 'Ambassadors',
    description: 'Students see how many friends joined with their invite link and work toward the Ambassador badge. Schools see which students brought friends. Recognition only, never money.',
    scope: ['school', 'org'],
    defaultOn: false,
  },
  anomaly_flags: {
    label: 'Hours that look unusual',
    description: 'Flags likely duplicate entries, overlapping check-ins, very long days and many sign-offs by one unconfirmed supervisor for an adviser to look at. Nothing is rejected automatically.',
    scope: ['school', 'org'],
    defaultOn: false,
  },
  background_checks: {
    label: 'Background-check status',
    description: 'Keep a list of the adults who help at events and whether their background check is done: only the status, the date and who checked. Never documents or ID numbers.',
    scope: ['school', 'org'],
    defaultOn: false,
  },
  big_buttons: {
    label: 'Big buttons',
    description: 'Adds a Big buttons choice next to Text size in Settings, which makes buttons and other controls larger and easier to tap.',
    scope: ['school', 'org', 'organizer'],
    defaultOn: false,
  },
  carbon_calculator: {
    label: 'Carbon estimate',
    description: 'Shows students a rough estimate of the carbon their Environmental hours helped save, with the formula.',
    scope: ['school', 'org'],
    defaultOn: false,
  },
  carpool: {
    label: 'Carpool board',
    description: 'Parents at your school offer or ask for a ride to one event. An adviser approves every post first; students never see it.',
    scope: ['school', 'org'],
    defaultOn: false,
    risky: true,
  },
  daily_checkin: {
    label: 'Daily check-in',
    description: 'Students can tap once a day to keep a light streak. No reminders and no pressure.',
    scope: ['school', 'org'],
    defaultOn: false,
  },
  data_retention: {
    label: 'Delete old student data',
    description: 'Choose how long notes and messages about students who left or graduated are kept, see what would be deleted and when, and delete it only when you press the button.',
    scope: ['school'],
    defaultOn: false,
    risky: true,
  },
  email_waitlist: {
    label: 'Email waitlist',
    description: 'A public page where people without Instagram leave an email for VolunTrack launch news. Only the VolunTrack admin can turn this off.',
    scope: ['school'],
    defaultOn: true,
    adminOnly: true,
  },
  emergency_contacts: {
    label: 'Emergency contacts',
    description: "Parents add a phone number for their child that the event's organizer sees on the check-in list on the day of the event.",
    scope: ['school', 'org'],
    defaultOn: true,
  },
  event_map: {
    label: 'Event map',
    description: "Show a small map of where an event is. It shows the event's address only, never where anyone is.",
    scope: ['school', 'org', 'organizer'],
    defaultOn: false,
  },
  event_reschedule: {
    label: 'Postpone or reschedule events',
    description: 'A Task Maker marks an event postponed or moves it to a new day, and everyone signed up and their parents get a notice in the app.',
    scope: ['school', 'org', 'organizer'],
    defaultOn: false,
  },
  fundraising_goal: {
    label: 'Fundraising goal bar',
    description: 'Show a goal and the amount raised (typed in by hand) on your Task Maker page. VolunTrack never takes money.',
    scope: ['organizer'],
    defaultOn: false,
  },
  journal: {
    label: 'Private journal',
    description: 'Students can write short reflections that only they can read.',
    scope: ['school', 'org'],
    defaultOn: false,
  },
  linkedin_text: {
    label: 'LinkedIn volunteer text',
    description: 'Students copy their approved hours as LinkedIn volunteer experience entries. Nothing is sent to LinkedIn.',
    scope: ['school', 'org'],
    defaultOn: false,
  },
  mentor_matching: {
    label: 'Mentor matching',
    description: 'The school pairs students with staff or adults it approved. The school can read every message, and contact details can’t be shared.',
    scope: ['school'],
    defaultOn: false,
    risky: true,
  },
  micro_tasks: {
    label: 'Short online tasks',
    description: 'Online tasks with a time estimate. Volunteers send proof of what they did and the Task Maker approves the hours.',
    scope: ['organizer'],
    defaultOn: false,
  },
  offline_checkin: {
    label: 'Offline badge check-in',
    description: 'On the event kiosk, scan volunteers’ badges even with no signal. Scans wait on the device and are sent when it is back online.',
    scope: ['organizer', 'school', 'org'],
    defaultOn: false,
  },
  onboarding_checklist: {
    label: 'Getting-started checklist',
    description: 'Shows new schools, districts and Task Makers a short list of first steps on their dashboard, ticked off as they are done.',
    scope: ['school', 'org', 'organizer'],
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
  read_aloud: {
    label: 'Read aloud',
    description: 'Adds a Read aloud button to key pages. The device reads the page out loud with its own voice; nothing is sent anywhere.',
    scope: ['school', 'org', 'organizer'],
    defaultOn: false,
  },
  reflection_prompts: {
    label: 'Reflection prompts',
    description: 'Give students question ideas for “What did you learn?” when they log hours.',
    scope: ['school', 'org'],
    defaultOn: false,
  },
  roster_sync: {
    label: 'Roster sync (OneRoster)',
    description: 'Upload the OneRoster files from your student information system to invite new students, see name changes and list students who left. Nothing changes until you confirm.',
    scope: ['school'],
    defaultOn: false,
  },
  roster_sync_clever_classlink: {
    label: 'Clever and ClassLink',
    description: 'Import classes from Clever or ClassLink when your district shares its rosters with VolunTrack. Works only once VolunTrack has its partner keys.',
    scope: ['school'],
    defaultOn: false,
    risky: true,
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
  scheduled_reports: {
    label: 'Scheduled report emails',
    description: 'Advisers get an email on a day you pick, weekly or monthly: hours waiting for approval, students below the hours requirement and seniors at risk. Student names go only to your own staff.',
    scope: ['school'],
    defaultOn: false,
  },
  scholarship_finder: {
    label: 'Scholarship finder',
    description: 'Students browse a hand-picked list of scholarships that value service, filtered by hours, grade and state.',
    scope: ['school', 'org'],
    defaultOn: false,
  },
  shoutouts: {
    label: 'Shoutouts',
    description: 'Advisers and Task Makers can praise a student. Only that student and their parents see it.',
    scope: ['school', 'org', 'organizer'],
    defaultOn: false,
  },
  sponsors: {
    label: 'Sponsors',
    description: 'List your sponsors with a name, link and logo on your Task Maker page.',
    scope: ['organizer'],
    defaultOn: false,
  },
  support_links: {
    label: 'Donate, merch and ticket links',
    description: 'Show buttons that open your own donation, merch or ticket page. VolunTrack never takes money.',
    scope: ['organizer'],
    defaultOn: false,
  },
  task_budget: {
    label: 'Budget, receipts and mileage',
    description: 'Task Makers track event costs and miles, keep receipt pictures and export a CSV.',
    scope: ['organizer'],
    defaultOn: false,
  },
  travel_time: {
    label: 'Travel time',
    description: 'Type a starting place to open the drive time in a maps app. Nothing is saved.',
    scope: ['school', 'org', 'organizer'],
    defaultOn: false,
  },
  video_tutorials: {
    label: 'Video tutorials',
    description: 'Adds a Videos section to Help with short how-to videos. Videos play from youtube-nocookie.com only when someone presses play.',
    scope: ['school', 'org', 'organizer'],
    defaultOn: false,
  },
  volunteer_card: {
    label: 'Printable volunteer card',
    description: 'Let students print a card with a QR code that opens their verified portfolio.',
    scope: ['school', 'org'],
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
  // adminOnly: a VolunTrack-wide feature (e.g. a public page) that only the
  // admin's kill switch decides; schools, orgs and Task Makers can't switch it.
  if (f.adminOnly) return f.defaultOn === true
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
    .filter(([, f]) => (includeHidden || !f.hidden) && (tenant === 'admin' || (!f.adminOnly && f.scope.includes(tenant))))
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
    if (tenant !== 'admin' && (FEATURES[key].adminOnly || !FEATURES[key].scope.includes(tenant))) return { error: `That feature can't be switched here: ${key}` }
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
