// Customers at risk (#1335): a paying school or organization (not a free
// club, a trial, a school its organization pays for, or a test account) that
// has been with us at least QUIET_DAYS and in the last QUIET_DAYS had no
// hours logged, nobody signed in and no new students. One SQL rule for the
// Today card and list and the Schools / Organizations "At risk" filter.

export const QUIET_DAYS = 30
const SINCE = `now() - interval '${QUIET_DAYS} days'`

// The users who belong to the account: a school's own people, or an
// organization's own accounts and everyone at its schools.
function membersSql(alias, entityType) {
  return entityType === 'school'
    ? `u.school_id = ${alias}.id`
    : `(u.organization_id = ${alias}.id OR u.school_id IN (SELECT xs.id FROM schools xs WHERE xs.organization_id = ${alias}.id))`
}

/** Boolean SQL: the account is paying and has gone quiet. */
export function atRiskSql(alias, entityType) {
  if (!['s', 'o'].includes(alias) || !['school', 'organization'].includes(entityType)) throw new Error('bad atRiskSql args')
  const members = membersSql(alias, entityType)
  const paying = entityType === 'school'
    ? `${alias}.payment_status = 'paid' AND ${alias}.plan IS DISTINCT FROM 'club' AND ${alias}.organization_id IS NULL`
    : `${alias}.payment_status = 'paid'`
  return `(${paying} AND ${alias}.trial_ends_at IS NULL
    AND ${alias}.created_at < ${SINCE}
    AND COALESCE(${alias}.contact_email, '') NOT ILIKE '%@test.com'
    AND NOT EXISTS (SELECT 1 FROM logs l JOIN users u ON u.id = l.user_id WHERE ${members} AND l.created_at > ${SINCE})
    AND NOT EXISTS (SELECT 1 FROM users u WHERE ${members} AND u.last_active_at > ${SINCE})
    AND NOT EXISTS (SELECT 1 FROM users u WHERE ${members} AND u.role = 'student' AND u.created_at > ${SINCE}))`
}

/** SQL for the last time anyone at the account was active (or NULL). */
export function lastActiveSql(alias, entityType) {
  if (!['s', 'o'].includes(alias) || !['school', 'organization'].includes(entityType)) throw new Error('bad lastActiveSql args')
  return `(SELECT MAX(u.last_active_at) FROM users u WHERE ${membersSql(alias, entityType)})`
}
