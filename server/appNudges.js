// VolunTrack's own notices (#1694): a bell notice (and push, group `tips`)
// that fits the kind of account. The words are in server/appNudgeContent.js.
//
//   welcome_step  the first days after signing up: step 1 on day 1, step 2 on
//                 day 3, only while the account is under WELCOME_WINDOW_DAYS.
//   tip           a random tip every TIP_EVERY_DAYS, one they haven't had yet
//                 (all had: start over), only for people still using the app.
//   come_back     once per quiet spell, after QUIET_DAYS without using the app.
//                 Not students: they get the weekly "We miss you" email and
//                 notice (server/comeback.js).
//
// Driven daily by .github/workflows/app-nudges.yml through
// POST /api/nudges/internal/run. At most one notice per person per run, each
// claimed with a conditional UPDATE before it's sent, so an overlapping run
// sends nothing twice. Skipped: admins, paused or inactive accounts, an
// under-13 still waiting on a parent, @test.com accounts (except a test send
// with `only`), and anyone who turned off *Tips from VolunTrack*
// (push_prefs.tips = false), which stops them in the bell too.
import { query } from './db.js'
import { notify } from './notifications.js'
import { TIPS, WELCOME, COME_BACK, wordsFor } from './appNudgeContent.js'

export const WELCOME_DAYS = [1, 3]
export const WELCOME_WINDOW_DAYS = 14
export const TIP_EVERY_DAYS = 4
// The first tip waits until the welcome steps are over.
export const FIRST_TIP_AFTER_DAYS = 5
export const QUIET_DAYS = 21
export const MAX_PER_RUN = 2000

const DAY = 24 * 60 * 60 * 1000

/** The content group for a role, or null for roles that get none (admins). */
export function nudgeRole(role) {
  if (role === 'student' || role === 'volunteer' || role === 'parent' || role === 'org') return role
  if (role === 'school' || role === 'school_staff') return 'school'
  return null
}

const ageDays = (from, now) => (now - new Date(from).getTime()) / DAY

/**
 * One random tip for this kind of account that isn't in `seen`. When every
 * tip has been sent, start over (seen comes back empty plus this one).
 * @returns {{ entry, seen: string[] } | null}
 */
export function pickTip(group, seen = [], rand = Math.random) {
  const all = TIPS[group] || []
  if (!all.length) return null
  let fresh = all.filter((t) => !seen.includes(t.id))
  let kept = seen.filter((id) => all.some((t) => t.id === id))
  if (!fresh.length) { fresh = all; kept = [] }
  const entry = fresh[Math.min(fresh.length - 1, Math.floor(rand() * fresh.length))]
  return { entry, seen: [...kept, entry.id] }
}

/**
 * What (if anything) this person should get now. Pure, so it's tested.
 * user: { role, created_at, last_active_at, nudge_welcome_step,
 *         nudge_tip_at, nudge_tips_seen, nudge_comeback_at }
 * @returns {{ kind: 'welcome_step'|'tip'|'come_back', entry, step?, seen? } | null}
 */
export function decideNudge(user, now = Date.now(), rand = Math.random) {
  const group = nudgeRole(user.role)
  if (!group || !user.created_at) return null
  const age = ageDays(user.created_at, now)
  const lastUse = user.last_active_at || user.created_at
  const quiet = ageDays(lastUse, now)

  if (quiet >= QUIET_DAYS) {
    // Once per quiet spell: again only after they've come back since.
    const already = user.nudge_comeback_at && new Date(user.nudge_comeback_at) >= new Date(lastUse)
    if (COME_BACK[group] && !already) return { kind: 'come_back', entry: COME_BACK[group] }
    return null
  }

  const step = Number(user.nudge_welcome_step) || 0
  const steps = WELCOME[group] || []
  if (step < steps.length && age < WELCOME_WINDOW_DAYS && age >= WELCOME_DAYS[step]) {
    return { kind: 'welcome_step', entry: steps[step], step }
  }

  const lastTip = user.nudge_tip_at ? ageDays(user.nudge_tip_at, now) : Infinity
  if (age >= FIRST_TIP_AFTER_DAYS && lastTip >= TIP_EVERY_DAYS) {
    const picked = pickTip(group, user.nudge_tips_seen || [], rand)
    if (picked) return { kind: 'tip', entry: picked.entry, seen: picked.seen }
  }
  return null
}

/** The notice notify() stores, in the person's language. */
export function noticeFor(entry, kind, lang) {
  const [title, body] = wordsFor(entry, lang)
  return { kind, title, body, link: entry.link }
}

// People who might be due something; decideNudge() has the last word.
async function candidates({ only, limit }) {
  const { rows } = await query(
    `SELECT id, role, language, created_at, last_active_at, nudge_welcome_step,
            nudge_tip_at, nudge_tips_seen, nudge_comeback_at
       FROM users u
      WHERE u.role IN ('student', 'volunteer', 'parent', 'school', 'school_staff', 'org')
        AND u.paused_at IS NULL AND u.inactive_at IS NULL
        AND (u.parental_consent_status IS NULL OR u.parental_consent_status <> 'pending')
        AND COALESCE(u.push_prefs->>'tips', '') <> 'false'
        AND ($1::text[] IS NOT NULL OR u.email IS NULL OR u.email NOT ILIKE '%@test.com')
        AND ($1::text[] IS NULL OR u.id = ANY($1::text[]))
        AND u.created_at <= now() - interval '1 day'
        AND (
          (u.created_at > now() - make_interval(days => $3) AND u.nudge_welcome_step < 2)
          OR (COALESCE(u.last_active_at, u.created_at) > now() - make_interval(days => $4)
              AND (u.nudge_tip_at IS NULL OR u.nudge_tip_at <= now() - make_interval(days => $5)))
          OR (u.role <> 'student' AND COALESCE(u.last_active_at, u.created_at) <= now() - make_interval(days => $4)
              AND (u.nudge_comeback_at IS NULL OR u.nudge_comeback_at < COALESCE(u.last_active_at, u.created_at)))
        )
      ORDER BY u.created_at DESC
      LIMIT $2`,
    [only, limit, WELCOME_WINDOW_DAYS, QUIET_DAYS, TIP_EVERY_DAYS],
  )
  return rows
}

// Claims the notice for one person; false when another run got there first.
async function claim(userId, pick) {
  let sql
  let params
  if (pick.kind === 'welcome_step') {
    sql = 'UPDATE users SET nudge_welcome_step = $2 + 1 WHERE id = $1 AND nudge_welcome_step = $2 RETURNING id'
    params = [userId, pick.step]
  } else if (pick.kind === 'tip') {
    sql = `UPDATE users SET nudge_tip_at = now(), nudge_tips_seen = $2
            WHERE id = $1 AND (nudge_tip_at IS NULL OR nudge_tip_at <= now() - make_interval(days => $3)) RETURNING id`
    params = [userId, pick.seen, TIP_EVERY_DAYS]
  } else {
    sql = `UPDATE users SET nudge_comeback_at = now()
            WHERE id = $1 AND (nudge_comeback_at IS NULL OR nudge_comeback_at < COALESCE(last_active_at, created_at)) RETURNING id`
    params = [userId]
  }
  const { rows } = await query(sql, params)
  return rows.length > 0
}

/**
 * The daily run. Returns counts only (Actions logs are public).
 * @param {{ dryRun?: boolean, only?: string[]|null }} opts
 */
export async function runAppNudges({ dryRun = false, only = null } = {}) {
  const rows = await candidates({ only, limit: MAX_PER_RUN })
  const counts = { checked: rows.length, welcome_step: 0, tip: 0, come_back: 0 }
  const now = Date.now()
  for (const user of rows) {
    const pick = decideNudge(user, now)
    if (!pick) continue
    if (dryRun) { counts[pick.kind] += 1; continue }
    try {
      if (!(await claim(user.id, pick))) continue
      await notify(user.id, noticeFor(pick.entry, pick.kind, user.language))
      counts[pick.kind] += 1
    } catch (error) {
      console.error('app nudge failed:', error.message)
    }
  }
  return counts
}

/**
 * A test send for the admin's Test accounts card: a random notice of `kind`
 * for that kind of account. Changes none of the nudge columns.
 * @returns {{ kind, title, body, link } | null}
 */
export function sampleNotice(role, kind, lang = 'en', rand = Math.random) {
  const group = nudgeRole(role)
  if (!group) return null
  let entry = null
  if (kind === 'tip') entry = pickTip(group, [], rand)?.entry
  else if (kind === 'welcome_step') {
    const steps = WELCOME[group] || []
    entry = steps[Math.min(steps.length - 1, Math.floor(rand() * steps.length))]
  } else if (kind === 'come_back') entry = COME_BACK[group]
  return entry ? noticeFor(entry, kind, lang) : null
}
