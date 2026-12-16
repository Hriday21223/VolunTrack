// Founding clubs (#1461): the first FOUNDING_CLUB_LIMIT clubs and schools to
// join get a numbered Founding club badge on their dashboard, and may choose
// to have their name on the public /founding-clubs page (off until they
// turn it on). Schools inside an organization and the @test.com fixtures
// don't count, nor a school an admin took out (`founding_excluded`, #1482).
// The earliest unnumbered schools get the lowest free numbers, so a number
// freed that way goes to the next real club and none goes past the limit.

import { query } from './db.js'

export const FOUNDING_CLUB_LIMIT = 50

// Who can be a founding club. Kept as SQL so the boot run and a
// registration agree.
export const FOUNDING_ELIGIBLE_SQL = `organization_id IS NULL
  AND NOT founding_excluded
  AND lower(coalesce(contact_email, '')) NOT LIKE '%@test.com'`

/** "Founding club #7" style label; pure, for the tests. */
export function foundingLabel(n) {
  const num = Number(n)
  return Number.isInteger(num) && num > 0 && num <= FOUNDING_CLUB_LIMIT ? `Founding club #${num}` : null
}

/**
 * Hands out the lowest free numbers (1 to FOUNDING_CLUB_LIMIT) to the
 * earliest eligible schools without one. One statement, so a second run changes
 * nothing; a clash with a registration at the same instant (the unique
 * index) is retried.
 */
export async function fillFoundingNumbers() {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const { rowCount } = await query(
        `WITH free AS (
           SELECT g.n, ROW_NUMBER() OVER (ORDER BY g.n) AS k
             FROM generate_series(1, $1::int) AS g(n)
            WHERE NOT EXISTS (SELECT 1 FROM schools t WHERE t.founding_number = g.n)
         ), next AS (
           SELECT s.id, ROW_NUMBER() OVER (ORDER BY s.created_at, s.id) AS k
             FROM schools s
            WHERE s.founding_number IS NULL AND ${FOUNDING_ELIGIBLE_SQL}
            ORDER BY s.created_at, s.id
            LIMIT (SELECT COUNT(*) FROM free)
         )
         UPDATE schools s SET founding_number = free.n
           FROM next JOIN free ON free.k = next.k
          WHERE s.id = next.id`,
        [FOUNDING_CLUB_LIMIT],
      )
      return rowCount
    } catch (e) {
      if (e.code !== '23505') throw e // unique_violation: someone else numbered at the same time
    }
  }
  return 0
}

/** Whether founding spots are still open (a yes/no only: no count is published). */
export async function foundingOpen() {
  const { rows } = await query('SELECT COUNT(*)::int AS n FROM schools WHERE founding_number IS NOT NULL')
  return rows[0].n < FOUNDING_CLUB_LIMIT
}

// Only logos the branding route accepts (https, or a small data image) and
// plain hex colours reach the public page (#1494).
export function publicLogo(url) {
  const u = String(url || '')
  return /^(https:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(u) ? u : null
}
export function publicColor(c) {
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(c || '')) ? c : null
}

/** The founding clubs that chose to be listed, by number, with their logo. */
export async function listedFoundingClubs() {
  const { rows } = await query(
    `SELECT name, founding_number, brand_logo_url, brand_color FROM schools
      WHERE founding_number IS NOT NULL AND founding_listed = true
      ORDER BY founding_number`,
  )
  return rows.map((r) => ({ name: r.name, number: r.founding_number, logo: publicLogo(r.brand_logo_url), color: publicColor(r.brand_color) }))
}

/**
 * Takes a school out of the founding clubs (a practice school) or puts it
 * back (#1482). Taking it out frees its number, which the next eligible
 * school gets; putting it back gives it a number if one is free. Returns the
 * school's number afterwards, or undefined when there's no such school.
 */
export async function setFoundingExcluded(schoolId, excluded) {
  const { rowCount } = await query(
    `UPDATE schools SET founding_excluded = $1,
            founding_number = CASE WHEN $1 THEN NULL ELSE founding_number END,
            founding_listed = CASE WHEN $1 THEN false ELSE founding_listed END
      WHERE id = $2`,
    [excluded, schoolId],
  )
  if (!rowCount) return undefined
  await fillFoundingNumbers()
  const { rows } = await query('SELECT founding_number FROM schools WHERE id = $1', [schoolId])
  return rows[0]?.founding_number ?? null
}
