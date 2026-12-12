import { query } from './db.js'

// Recently viewed (#1237): the last RECENT_MAX people, schools, organizations
// and events each admin opened, kept on the server (admin_recent_views),
// never on the device. Shown under the admin search box.
export const RECENT_MAX = 10
// Kind → the area needed to see it again, as in admin search (KIND_AREA).
export const RECENT_KIND_AREA = { person: 'users', school: 'schools', organization: 'schools', event: 'events', event_code: 'events', volunteer_event: 'users' }

const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n)

/** The item to store, or null when it isn't one we keep. Pure, for tests. */
export function readRecent(item) {
  const kind = String(item?.kind || '')
  const id = clip(item?.id, 100)
  const title = clip(item?.title, 200)
  const to = String(item?.to || '')
  if (!RECENT_KIND_AREA[kind] || !id || !title) return null
  // Only a page in the admin panel, never somewhere else.
  // Length first, so the pattern never runs on a huge string (#1398).
  if (to.length > 300 || !/^\/admin\/[a-z-]+(\?[\w=%.@+-]*(&[\w=%.@+-]*)*)?$/i.test(to)) return null
  return { kind, id, title, detail: clip(item?.detail, 200), to }
}

/** Remembers one, newest first; keeps the last RECENT_MAX. Never throws. */
export async function noteRecent(adminId, item) {
  const r = readRecent(item)
  if (!adminId || !r) return
  try {
    await query(
      `INSERT INTO admin_recent_views (admin_id, kind, item_id, title, detail, link)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (admin_id, kind, item_id) DO UPDATE SET title = $4, detail = $5, link = $6, viewed_at = now()`,
      [adminId, r.kind, r.id, r.title, r.detail, r.to],
    )
    await query(
      `DELETE FROM admin_recent_views WHERE admin_id = $1 AND (kind, item_id) NOT IN (
         SELECT kind, item_id FROM admin_recent_views WHERE admin_id = $1 ORDER BY viewed_at DESC LIMIT $2)`,
      [adminId, RECENT_MAX],
    )
  } catch (e) { console.error('recent view write failed:', e.message) }
}

/** This admin's list, only kinds in their areas, dropping deleted people, schools and organizations. */
export async function recentFor(adminId, permissions) {
  const { rows } = await query(
    `SELECT r.kind, r.item_id, r.title, r.detail, r.link, r.viewed_at
       FROM admin_recent_views r
      WHERE r.admin_id = $1
        AND NOT (r.kind = 'person' AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = r.item_id))
        AND NOT (r.kind = 'school' AND NOT EXISTS (SELECT 1 FROM schools s WHERE s.id = r.item_id))
        AND NOT (r.kind = 'organization' AND NOT EXISTS (SELECT 1 FROM organizations o WHERE o.id = r.item_id))
      ORDER BY r.viewed_at DESC LIMIT $2`,
    [adminId, RECENT_MAX],
  )
  return rows
    .filter((r) => permissions.includes(RECENT_KIND_AREA[r.kind]))
    .map((r) => ({ kind: r.kind, id: r.item_id, title: r.title, detail: r.detail, to: r.link, at: r.viewed_at }))
}
