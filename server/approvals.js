import { createHash } from 'crypto'
import { query } from './db.js'
import { uid } from './ids.js'
import { adminAccess, emailMainAdmin } from './adminPermissions.js'
import { escapeHtml } from './html.js'

// The owner's OK for risky actions (#1166). The main admin (ADMIN_EMAIL) does
// them straight away. When a co-admin tries one, nothing happens yet: the
// request is saved, the main admin is told, and it runs only when the main
// admin approves it (their panel sends the same request again with
// `x-approval-id`, so it runs as them, through the same route and checks).
// They can also decline it, and the co-admin can cancel it. A request left
// waiting expires after EXPIRE_DAYS.

export const EXPIRE_DAYS = 3

// What needs the owner's OK. `when` limits it (turning maintenance off is
// always fine); `describe` says what it would do, for the owner to read.
export const RISKY = {
  'school.delete': {
    label: 'Delete a school',
    describe: async (req) => {
      const { rows: [s] } = await query('SELECT name FROM schools WHERE id = $1', [req.params.id])
      return s ? `Delete the school “${s.name}”: its admin and co-admin logins are removed and its students unlinked.` : null
    },
  },
  'organization.delete': {
    label: 'Delete an organization',
    describe: async (req) => {
      const { rows: [o] } = await query('SELECT name FROM organizations WHERE id = $1', [req.params.id])
      return o ? `Delete the organization “${o.name}”: its login is removed and its schools unlinked.` : null
    },
  },
  'user.email': {
    label: 'Change someone’s email address',
    describe: async (req) => {
      const { rows: [u] } = await query('SELECT name, email FROM users WHERE id = $1', [req.params.id])
      return u ? `Change ${u.name}’s email from ${u.email} to ${String(req.body?.email || '').trim().toLowerCase()}.` : null
    },
  },
  'user.two-step-off': {
    label: 'Turn off someone’s two-step sign-in',
    describe: async (req) => {
      const { rows: [u] } = await query('SELECT name, email FROM users WHERE id = $1', [req.params.id])
      return u ? `Turn off two-step sign-in for ${u.name} (${u.email}) and sign them out everywhere.` : null
    },
  },
  'maintenance.on': {
    label: 'Turn on maintenance mode',
    when: (req) => req.body?.on === true,
    describe: async (req) => `Turn on maintenance mode${req.body?.message ? ` with the message “${String(req.body.message).slice(0, 300).replace(/[.!?]+$/, '')}”` : ''}. Nobody but admins can save anything until it’s off.`,
  },
}

// Same body → same fingerprint, whatever the key order.
export function bodyKey(body) {
  const sort = (v) => (Array.isArray(v) ? v.map(sort) : v && typeof v === 'object'
    ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sort(v[k])])) : v)
  return createHash('sha256').update(JSON.stringify(sort(body ?? {}))).digest('hex')
}

const pathOf = (req) => String(req.originalUrl || '').split('?')[0]

// Route middleware, after requireAuth('admin'): requireOwnerOk('user.email').
export function requireOwnerOk(kind) {
  const risky = RISKY[kind]
  return async (req, res, next) => {
    try {
      if (risky.when && !risky.when(req)) return next()
      const { isMain } = await adminAccess(req.auth.sub)
      const approvalId = req.get('x-approval-id')
      if (isMain && approvalId) return runApproved(req, res, next, approvalId)
      if (isMain) return next()

      const description = await risky.describe(req)
      if (!description) return res.status(404).json({ error: 'Not found.' })
      const path = pathOf(req)
      const key = bodyKey(req.body)
      // Asking twice for the same thing doesn't make a second request.
      const { rows: [same] } = await query(
        `SELECT id FROM admin_approvals WHERE status = 'pending' AND requested_by = $1 AND method = $2 AND path = $3 AND body_key = $4 AND expires_at > now()`,
        [req.auth.sub, req.method, path, key],
      )
      const id = same?.id || uid('apr')
      if (!same) {
        const reason = String(req.get('x-approval-reason') || '').trim().slice(0, 300) || null
        await query(
          `INSERT INTO admin_approvals (id, kind, method, path, body, body_key, description, reason, requested_by, expires_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now() + interval '${EXPIRE_DAYS} days')`,
          [id, kind, req.method, path, JSON.stringify(req.body ?? {}), key, description, reason, req.auth.sub],
        )
        tellOwner(req.auth.sub, risky.label, description)
      }
      return res.status(202).json({
        approvalNeeded: true,
        approvalId: id,
        message: 'Sent to the main admin to approve. It happens once they OK it; you’ll see it under Waiting for the owner’s OK.',
      })
    } catch (error) {
      console.error('owner approval check failed:', error.message)
      return res.status(500).json({ error: 'Could not check whether this needs approval.' })
    }
  }
}

// The owner approving: claim the request (pending → running) only if it is
// exactly this request, then let the route run; afterwards it's done, or back
// to pending if the route refused it, so it can be looked at again.
async function runApproved(req, res, next, approvalId) {
  const { rows: [a] } = await query(
    `UPDATE admin_approvals SET status = 'running', decided_by = $2, decided_at = now()
      WHERE id = $1 AND status = 'pending' AND expires_at > now() AND method = $3 AND path = $4 AND body_key = $5
      RETURNING id`,
    [String(approvalId), req.auth.sub, req.method, pathOf(req), bodyKey(req.body)],
  )
  if (!a) return res.status(409).json({ error: 'That request was already handled, has expired, or doesn’t match.' })
  res.on('finish', () => {
    const ok = res.statusCode < 400
    query(
      `UPDATE admin_approvals SET status = $2, result = $3 WHERE id = $1`,
      [a.id, ok ? 'approved' : 'pending', ok ? null : `The action failed (${res.statusCode}); try again or decline it.`],
    ).catch((e) => console.error('approval finish failed:', e.message))
  })
  return next()
}

function tellOwner(requesterId, label, description) {
  query('SELECT name FROM users WHERE id = $1', [requesterId]).then(({ rows: [u] }) => {
    const site = process.env.FRONTEND_URL || 'https://volunteer-track-two.vercel.app'
    return emailMainAdmin(
      `VolunTrack: ${u?.name || 'A co-admin'} needs your OK (${label})`,
      `<p>${escapeHtml(u?.name || 'A co-admin')} asked to do something only happens with your OK:</p>
<p><strong>${escapeHtml(description)}</strong></p>
<p><a href="${escapeHtml(site)}/admin">Open the admin panel</a> to approve or decline it. It expires in ${EXPIRE_DAYS} days.</p>`,
    )
  }).catch((e) => console.error('approval email failed:', e.message))
}

// The owner sees everything waiting; a co-admin sees their own requests.
export async function listApprovals(adminId, isMain) {
  await query(`UPDATE admin_approvals SET status = 'expired' WHERE status = 'pending' AND expires_at <= now()`)
  const { rows } = await query(
    `SELECT a.id, a.kind, a.method, a.path, a.body, a.description, a.reason, a.status, a.result, a.created_at, a.decided_at, a.expires_at,
            a.requested_by, r.name AS requested_by_name, d.name AS decided_by_name
       FROM admin_approvals a
       LEFT JOIN users r ON r.id = a.requested_by
       LEFT JOIN users d ON d.id = a.decided_by
      WHERE ($1 OR a.requested_by = $2) AND (a.status = 'pending' OR a.created_at > now() - interval '14 days')
      ORDER BY (a.status = 'pending') DESC, a.created_at DESC LIMIT 50`,
    [isMain, adminId],
  )
  return rows.map((a) => ({
    id: a.id,
    kind: a.kind,
    label: RISKY[a.kind]?.label || a.kind,
    description: a.description,
    reason: a.reason,
    status: a.status,
    result: a.result,
    requestedBy: a.requested_by_name || 'A removed admin',
    mine: a.requested_by === adminId,
    decidedBy: a.decided_by_name || null,
    createdAt: a.created_at,
    decidedAt: a.decided_at,
    expiresAt: a.expires_at,
    // Only the owner gets what's needed to run it.
    ...(isMain && a.status === 'pending' ? { request: { method: a.method, path: a.path, body: a.body } } : {}),
  }))
}

export async function countWaitingForOwner() {
  const { rows: [r] } = await query(`SELECT COUNT(*)::int AS n FROM admin_approvals WHERE status = 'pending' AND expires_at > now()`)
  return r.n
}
