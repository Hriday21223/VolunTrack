import { query, getPool } from './db.js'
import { uid } from './ids.js'

// Merging duplicate accounts (#1229): someone signed up twice (two emails,
// or a personal and a school address) and wants one record. An admin picks
// the account to keep; the other one's volunteer record moves onto it, and
// the other account is paused, not deleted. Every moved row is written down
// in account_merges.moved, so undoMerge() can put each one back.
//
// Only rows that are the person's own record move. A row that would clash
// with one the kept account already has (the same task signed up for twice,
// the same club) stays where it is and is counted as skipped.

// [table, the column naming the person, the other key columns]. Fixed names,
// never user input, so they are written into the SQL below.
export const MOVES = [
  ['logs', 'user_id', ['id'], 'hour entries'],
  ['log_events', 'student_id', ['id'], 'hour entry history'],
  ['pdf_uploads', 'user_id', ['id'], 'uploaded documents'],
  ['goals', 'user_id', ['id'], 'goals'],
  ['public_task_signups', 'user_id', ['id'], 'task sign-ups'],
  ['saved_tasks', 'user_id', ['task_id'], 'saved tasks'],
  ['task_ratings', 'user_id', ['task_id'], 'task ratings'],
  ['reminders', 'user_id', ['id'], 'reminders'],
  ['regular_shifts', 'user_id', ['id'], 'regular shifts'],
  ['requirement_completions', 'user_id', ['school_id'], 'requirements done'],
  ['reference_requests', 'user_id', ['id'], 'reference requests'],
  ['student_notes', 'student_id', ['id'], 'adviser notes'],
  ['club_members', 'user_id', ['club_id'], 'clubs'],
  ['parent_child_links', 'child_id', ['parent_id'], 'linked parents'],
  ['organizer_follows', 'user_id', ['organizer_id'], 'followed organizers'],
  ['public_tasks', 'created_by', ['id'], 'tasks they posted'],
  ['task_cohosts', 'user_id', ['task_id'], 'tasks they co-host'],
  ['challenge_badges', 'user_id', ['badge_id'], 'challenge badges'],
  ['kind_words_shown', 'user_id', ['kind', 'source_id'], 'notes shown on the portfolio'],
]

export const MERGEABLE_ROLES = ['student', 'volunteer']
export const MERGE_PAUSE_PREFIX = 'Merged into'

const userCols = 'id, name, email, role, school_id, grade, account_code, paused_at, paused_reason'

/** Why these two can't be merged, or null. `from` moves into `into`. Pure, for tests. */
export function mergeProblem(from, into) {
  if (!from || !into) return 'No account with that email or account ID.'
  if (from.id === into.id) return 'That’s the same account.'
  if (from.role === 'admin' || into.role === 'admin') return 'Admin accounts can’t be merged.'
  if (from.role !== into.role) return 'Both accounts need to be the same kind (both students, or both Task Makers).'
  if (!MERGEABLE_ROLES.includes(from.role)) return 'Only student and Task Maker accounts can be merged.'
  if (from.school_id && into.school_id && from.school_id !== into.school_id) {
    return 'They’re at different schools. Move one to the other school first (a school transfer), then merge.'
  }
  if (from.paused_at && String(from.paused_reason || '').startsWith(MERGE_PAUSE_PREFIX)) return 'That account was already merged into another one.'
  return null
}

export async function loadMergeUser(idOrEmailOrCode) {
  const v = String(idOrEmailOrCode || '').trim()
  if (!v || v.length > 254) return null
  const { rows } = await query(
    `SELECT ${userCols} FROM users WHERE id = $1 OR lower(email) = lower($1) OR account_code = upper($1) LIMIT 2`,
    [v],
  )
  return rows.length === 1 ? rows[0] : null
}

/** How many rows of each kind would move. */
export async function mergePreview(from) {
  const counts = await Promise.all(MOVES.map(async ([table, col, , label]) => {
    const { rows: [r] } = await query(`SELECT count(*)::int AS n FROM ${table} WHERE ${col} = $1`, [from.id])
    return { table, label, count: r.n }
  }))
  const { rows: [h] } = await query("SELECT COALESCE(sum(hours), 0)::float AS hours FROM logs WHERE user_id = $1", [from.id])
  return { counts: counts.filter((c) => c.count > 0), hours: h.hours }
}

const keyWhere = (keys, start) => keys.map((k, i) => `${k} = $${start + i}`).join(' AND ')

async function moveTable(client, [table, col, keys], fromId, intoId) {
  const sel = keys.join(', ')
  await client.query('SAVEPOINT mv')
  try {
    const { rows } = await client.query(`UPDATE ${table} SET ${col} = $2 WHERE ${col} = $1 RETURNING ${sel}`, [fromId, intoId])
    await client.query('RELEASE SAVEPOINT mv')
    return { moved: rows.map((r) => keys.map((k) => r[k])), skipped: 0 }
  } catch (error) {
    await client.query('ROLLBACK TO SAVEPOINT mv')
    if (error.code !== '23505') throw error
  }
  // Something clashes: move them one at a time and leave the clashing ones.
  const { rows } = await client.query(`SELECT ${sel} FROM ${table} WHERE ${col} = $1`, [fromId])
  const moved = []
  let skipped = 0
  for (const r of rows) {
    const vals = keys.map((k) => r[k])
    await client.query('SAVEPOINT one')
    try {
      await client.query(`UPDATE ${table} SET ${col} = $2 WHERE ${col} = $1 AND ${keyWhere(keys, 3)}`, [fromId, intoId, ...vals])
      await client.query('RELEASE SAVEPOINT one')
      moved.push(vals)
    } catch (error) {
      await client.query('ROLLBACK TO SAVEPOINT one')
      if (error.code !== '23505') throw error
      skipped += 1
    }
  }
  return { moved, skipped }
}

/**
 * Moves `from`'s record onto `into` and pauses `from`, in one transaction.
 * → { id, moved: { table: n }, skipped: { table: n } }
 */
export async function mergeAccounts(from, into, adminId) {
  const client = await getPool().connect()
  try {
    await client.query('BEGIN')
    // Lock both rows so two merges can't cross.
    const { rows: locked } = await client.query(`SELECT ${userCols} FROM users WHERE id = ANY($1) FOR UPDATE`, [[from.id, into.id]])
    const f = locked.find((r) => r.id === from.id)
    const t = locked.find((r) => r.id === into.id)
    const problem = mergeProblem(f, t)
    if (problem) { await client.query('ROLLBACK'); return { error: problem } }

    const moved = {}
    const counts = {}
    const skipped = {}
    for (const m of MOVES) {
      const r = await moveTable(client, m, f.id, t.id)
      if (r.moved.length) { moved[m[0]] = r.moved; counts[m[0]] = r.moved.length }
      if (r.skipped) skipped[m[0]] = r.skipped
    }
    // A kept account with no school takes the other one's school and grade.
    let school = null
    if (!t.school_id && f.school_id) {
      school = { schoolId: f.school_id, grade: t.grade ?? null }
      await client.query('UPDATE users SET school_id = $2, grade = COALESCE(grade, $3) WHERE id = $1', [t.id, f.school_id, f.grade])
    }
    const reason = `${MERGE_PAUSE_PREFIX} ${t.name || t.email}${t.account_code ? ` (${t.account_code})` : ''}.`
    await client.query('UPDATE users SET paused_at = now(), paused_reason = $2, paused_by = $3 WHERE id = $1', [f.id, reason, adminId])
    const id = uid('mrg')
    await client.query(
      `INSERT INTO account_merges (id, from_user_id, into_user_id, moved, school, was_paused, merged_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, f.id, t.id, JSON.stringify(moved), school ? JSON.stringify(school) : null, f.paused_at ? JSON.stringify({ reason: f.paused_reason }) : null, adminId],
    )
    await client.query('COMMIT')
    return { id, moved: counts, skipped }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    client.release()
  }
}

/** Puts every moved row back and un-pauses the merged account. */
export async function undoMerge(mergeId, adminId) {
  const client = await getPool().connect()
  try {
    await client.query('BEGIN')
    const { rows: [m] } = await client.query('SELECT * FROM account_merges WHERE id = $1 FOR UPDATE', [mergeId])
    if (!m) { await client.query('ROLLBACK'); return { error: 'No such merge.', status: 404 } }
    if (m.undone_at) { await client.query('ROLLBACK'); return { error: 'This merge was already undone.', status: 409 } }
    if (!m.from_user_id || !m.into_user_id) { await client.query('ROLLBACK'); return { error: 'One of the two accounts was deleted, so this can’t be undone.', status: 409 } }
    const back = {}
    for (const [table, col, keys] of MOVES) {
      const rows = m.moved?.[table] || []
      let n = 0
      for (const vals of rows) {
        const r = await client.query(
          `UPDATE ${table} SET ${col} = $1 WHERE ${col} = $2 AND ${keyWhere(keys, 3)}`,
          [m.from_user_id, m.into_user_id, ...vals],
        )
        n += r.rowCount
      }
      if (n) back[table] = n
    }
    if (m.school?.schoolId) {
      await client.query('UPDATE users SET school_id = NULL, grade = $3 WHERE id = $1 AND school_id = $2', [m.into_user_id, m.school.schoolId, m.school.grade])
    }
    await client.query(
      'UPDATE users SET paused_at = CASE WHEN $2::text IS NULL THEN NULL ELSE paused_at END, paused_reason = $2, paused_by = CASE WHEN $2::text IS NULL THEN NULL ELSE paused_by END WHERE id = $1',
      [m.from_user_id, m.was_paused?.reason ?? null],
    )
    await client.query('UPDATE account_merges SET undone_at = now(), undone_by = $2 WHERE id = $1', [mergeId, adminId])
    await client.query('COMMIT')
    return { ok: true, fromUserId: m.from_user_id, intoUserId: m.into_user_id, back }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    client.release()
  }
}

/** Merges that touched this account, newest first. */
export async function mergesFor(userId) {
  const { rows } = await query(
    `SELECT m.id, m.from_user_id, m.into_user_id, m.merged_at, m.undone_at, m.moved,
            f.name AS from_name, f.email AS from_email, t.name AS into_name, t.email AS into_email, a.name AS by_name
       FROM account_merges m
       LEFT JOIN users f ON f.id = m.from_user_id
       LEFT JOIN users t ON t.id = m.into_user_id
       LEFT JOIN users a ON a.id = m.merged_by
      WHERE m.from_user_id = $1 OR m.into_user_id = $1
      ORDER BY m.merged_at DESC LIMIT 20`,
    [userId],
  )
  return rows.map((r) => ({
    id: r.id,
    from: { id: r.from_user_id, name: r.from_name, email: r.from_email },
    into: { id: r.into_user_id, name: r.into_name, email: r.into_email },
    at: r.merged_at,
    by: r.by_name || null,
    undoneAt: r.undone_at,
    rows: Object.values(r.moved || {}).reduce((n, list) => n + list.length, 0),
  }))
}
