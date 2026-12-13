// Founding clubs (#1461): the first FOUNDING_CLUB_LIMIT clubs and schools to
// join get a numbered Founding club badge on their dashboard, and may choose
// to have their name on the public /founding-clubs page (off until they
// turn it on). Schools inside an organization and the @test.com fixtures
// don't count. Numbers go to the earliest unnumbered schools first, so the
// boot run and each registration give the same answer.

import { query } from './db.js'

export const FOUNDING_CLUB_LIMIT = 50

// Who can be a founding club. Kept as SQL so the boot run and a
// registration agree.
export const FOUNDING_ELIGIBLE_SQL = `organization_id IS NULL
  AND lower(coalesce(contact_email, '')) NOT LIKE '%@test.com'`

/** "Founding club #7" style label; pure, for the tests. */
export function foundingLabel(n) {
  const num = Number(n)
  return Number.isInteger(num) && num > 0 && num <= FOUNDING_CLUB_LIMIT ? `Founding club #${num}` : null
}

/**
 * Hands out numbers to the earliest eligible schools without one until
 * FOUNDING_CLUB_LIMIT are numbered. One statement, so a second run changes
 * nothing; a clash with a registration at the same instant (the unique
 * index) is retried.
 */
export async function fillFoundingNumbers() {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const { rowCount } = await query(
        `WITH taken AS (
           SELECT COUNT(*)::int AS n, COALESCE(MAX(founding_number), 0) AS top FROM schools WHERE founding_number IS NOT NULL
         ), next AS (
           SELECT s.id, ROW_NUMBER() OVER (ORDER BY s.created_at, s.id) AS k
             FROM schools s
            WHERE s.founding_number IS NULL AND ${FOUNDING_ELIGIBLE_SQL}
            ORDER BY s.created_at, s.id
            LIMIT GREATEST(0, $1 - (SELECT n FROM taken))
         )
         UPDATE schools s SET founding_number = (SELECT top FROM taken) + next.k
           FROM next WHERE s.id = next.id`,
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

/** The founding clubs that chose to be listed, by number. */
export async function listedFoundingClubs() {
  const { rows } = await query(
    `SELECT name, founding_number FROM schools
      WHERE founding_number IS NOT NULL AND founding_listed = true
      ORDER BY founding_number`,
  )
  return rows.map((r) => ({ name: r.name, number: r.founding_number }))
}
