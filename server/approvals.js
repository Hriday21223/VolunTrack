import { createHash } from 'crypto'
import { query } from './db.js'
import { uid } from './ids.js'
import { adminAccess, emailMainAdmin } from './adminPermissions.js'
import { escapeHtml } from './html.js'
import { et } from './emailStrings.js'
import { notifyMainAdmin, notifyAdmins } from './adminNotify.js'
import validator from 'validator'
import { readCouponRequest } from './coupons.js'
import { loadMergeUser, mergeProblem } from './accountMerge.js'

// The owner's OK for risky actions (#1166). The main admin (ADMIN_EMAIL) does
// them straight away. When a co-admin tries one, nothing happens yet: the
// request is saved, the main admin is told, and it runs only when the main
// admin approves it (their panel sends the same request again with
// `x-approval-id`, so it runs as them, through the same route and checks).
// They can also decline it, and the co-admin can cancel it. A request left
// waiting expires after EXPIRE_DAYS.

export const EXPIRE_DAYS = 3

// What can need the owner's OK. The main admin picks which ones do in Site
// settings (#1168, `owner_ok_actions`); `on` is the starting choice. `when`
// limits it (turning maintenance off is always fine); `check` refuses a
// request that couldn't work before it is queued, so the owner is never asked
// to approve something that would fail; `describe` says what it would do.
const userRow = async (req) => (await query('SELECT name, email, role, auth_provider, paused_at FROM users WHERE id = $1', [req.params.id])).rows[0]
const notAdmin = async (req) => {
  const u = await userRow(req)
  if (!u) return 'No account with that ID.'
  if (u.role === 'admin') return 'Admin accounts are managed in the Admin team card.'
  return null
}
const named = async (table, id) => (await query(`SELECT name FROM ${table} WHERE id = $1`, [id])).rows[0]?.name
const money = (v) => `$${Number(String(v).replace(/^\$/, '').replace(/,/g, '')).toFixed(2)}`
const PERIODS = { monthly: 'a month', yearly: 'a year', one_time: 'once' }

export const RISKY = {
  'school.delete': {
    group: 'Schools and organizations',
    label: 'Delete a school',
    on: true,
    check: async (req) => ((await named('schools', req.params.id)) ? null : 'School not found.'),
    describe: async (req) => `Delete the school “${await named('schools', req.params.id)}”: its admin and co-admin logins are removed and its students unlinked.`,
  },
  'organization.delete': {
    group: 'Schools and organizations',
    label: 'Delete an organization',
    on: true,
    check: async (req) => ((await named('organizations', req.params.id)) ? null : 'Organization not found.'),
    describe: async (req) => `Delete the organization “${await named('organizations', req.params.id)}”: its login is removed and its schools unlinked.`,
  },
  'school.plan': {
    group: 'Schools and organizations',
    label: 'Switch a school between the free club and the paid plan',
    on: false,
    check: async (req) => {
      if (!['club', 'school'].includes(String(req.body?.plan || ''))) return 'Plan must be club or school.'
      return (await named('schools', req.params.id)) ? null : 'School not found.'
    },
    describe: async (req) => `Move “${await named('schools', req.params.id)}” to the ${req.body.plan === 'club' ? 'free club plan' : 'paid school plan (it’s locked until marked paid)'}.`,
  },
  'school.payment': {
    group: 'Billing',
    label: 'Mark a school paid or unpaid',
    on: true,
    when: (req) => ['paid', 'unpaid'].includes(req.body?.status),
    check: async (req) => ((await named('schools', req.params.id)) ? null : 'School not found.'),
    describe: async (req) => `Mark “${await named('schools', req.params.id)}” as ${req.body.status}${req.body.status === 'unpaid' ? ' (it’s locked until paid again)' : ''}.`,
  },
  'organization.payment': {
    group: 'Billing',
    label: 'Mark an organization paid or unpaid',
    on: true,
    check: async (req) => {
      if (!['paid', 'unpaid'].includes(req.body?.status)) return 'Status must be paid or unpaid.'
      return (await named('organizations', req.params.id)) ? null : 'Organization not found.'
    },
    describe: async (req) => `Mark the organization “${await named('organizations', req.params.id)}” as ${req.body.status}${req.body.status === 'unpaid' ? ' (its schools are locked until it’s paid again)' : ''}.`,
  },
  'price.change': {
    group: 'Billing',
    label: 'Change a school’s or organization’s price',
    on: false,
    check: async (req) => {
      const amount = String(req.body?.amount ?? '').trim().replace(/^\$/, '').replace(/,/g, '')
      if (amount && !/^\d{1,7}(\.\d{1,2})?$/.test(amount)) return 'Enter the price as an amount, like 499 or 499.00.'
      if (req.body?.period && !PERIODS[req.body.period]) return 'Invalid billing period.'
      const org = String(req.baseUrl).includes('/organization')
      return (await named(org ? 'organizations' : 'schools', req.params.id)) ? null : 'Not found.'
    },
    describe: async (req) => {
      const org = String(req.baseUrl).includes('/organization')
      const name = await named(org ? 'organizations' : 'schools', req.params.id)
      const amount = String(req.body?.amount ?? '').trim()
      if (!amount) return `Clear the price of “${name}”.`
      return `Set the price of “${name}” to ${money(amount)} ${PERIODS[req.body.period] || ''}${org && req.body.perSchool === true ? ' per school' : ''}.`.replace(/ \./, '.')
    },
  },
  'invoice.void': {
    group: 'Billing',
    label: 'Void an invoice',
    on: true,
    when: (req) => req.body?.status === 'void',
    check: async (req) => {
      const { rows: [i] } = await query('SELECT status FROM invoices WHERE id = $1', [req.params.id])
      if (!i) return 'Invoice not found.'
      return i.status === 'sent' ? null : 'This invoice has already been resolved.'
    },
    describe: async (req) => {
      const { rows: [i] } = await query(
        `SELECT i.invoice_number, i.amount, COALESCE(s.name, o.name) AS name FROM invoices i
           LEFT JOIN schools s ON i.entity_type = 'school' AND s.id = i.entity_id
           LEFT JOIN organizations o ON i.entity_type = 'organization' AND o.id = i.entity_id
          WHERE i.id = $1`,
        [req.params.id],
      )
      return `Void invoice ${i.invoice_number} for ${money(i.amount)}${i.name ? ` to “${i.name}”` : ''}.`
    },
  },
  'coupon.create': {
    group: 'Billing',
    label: 'Make a coupon',
    on: false,
    check: async (req) => {
      const table = { school: 'schools', organization: 'organizations' }[req.body?.entityType]
      if (!table) return 'Pick a school or organization.'
      const r = readCouponRequest(req.body)
      if (r.error) return r.error
      return (await named(table, String(req.body.entityId || ''))) ? null : 'Not found.'
    },
    describe: async (req) => {
      const table = req.body.entityType === 'school' ? 'schools' : 'organizations'
      const r = readCouponRequest(req.body)
      const what = r.kind === 'months' ? `${r.freeMonths} free month${r.freeMonths === 1 ? '' : 's'}` : `${r.percentOff}% off their next invoice`
      return `Make a coupon for “${await named(table, String(req.body.entityId))}”: ${what}. The code is shown to you when it’s made.`
    },
  },
  'user.email': {
    group: 'Accounts',
    label: 'Change someone’s email address',
    on: true,
    check: async (req) => {
      const raw = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
      if (!raw || raw.length > 254 || !validator.isEmail(raw)) return 'Enter a valid email address.'
      const problem = await notAdmin(req)
      if (problem) return problem
      const u = await userRow(req)
      if (u.auth_provider === 'sso') return "This account's email comes from their school's sign-in. Their school changes it."
      if (raw === String(u.email).toLowerCase()) return 'That is already their email address.'
      const { rows } = await query('SELECT 1 FROM users WHERE lower(email) = $1 AND id <> $2', [raw, req.params.id])
      return rows.length ? 'Another account already uses that email.' : null
    },
    describe: async (req) => {
      const u = await userRow(req)
      return `Change ${u.name}’s email from ${u.email} to ${String(req.body.email).trim().toLowerCase()}.`
    },
  },
  'user.two-step-off': {
    group: 'Accounts',
    label: 'Turn off someone’s two-step sign-in',
    on: true,
    check: notAdmin,
    describe: async (req) => {
      const u = await userRow(req)
      return `Turn off two-step sign-in for ${u.name} (${u.email}) and sign them out everywhere.`
    },
  },
  'user.pause': {
    group: 'Accounts',
    label: 'Pause someone’s account',
    on: true,
    check: async (req) => {
      if (!String(req.body?.reason || '').trim()) return 'Write why you’re pausing it, so other admins know.'
      const problem = await notAdmin(req)
      if (problem) return problem
      return (await userRow(req)).paused_at ? 'This account is already paused.' : null
    },
    describe: async (req) => {
      const u = await userRow(req)
      return `Pause ${u.name}’s account (${u.email}) and sign them out everywhere. Reason: “${String(req.body.reason).trim().slice(0, 300).replace(/[.!?]+$/, '')}”.`
    },
  },
  'user.merge': {
    group: 'Accounts',
    label: 'Merge two accounts into one',
    on: true,
    check: async (req) => {
      const into = await loadMergeUser(req.params.id)
      return mergeProblem(await loadMergeUser(req.body?.from), into)
    },
    describe: async (req) => {
      const into = await loadMergeUser(req.params.id)
      const from = await loadMergeUser(req.body.from)
      return `Merge ${from.name} (${from.email}) into ${into.name} (${into.email}): their hours and the rest move over, and ${from.email} is paused. It can be undone.`
    },
  },
  'report.suspend': {
    group: 'Accounts',
    label: 'Stop a Task Maker from posting (from a report)',
    on: false,
    when: (req) => req.body?.action === 'suspend',
    check: async (req) => {
      const { rows: [r] } = await query('SELECT 1 FROM content_reports WHERE id = $1', [req.params.id])
      return r ? null : 'Report not found.'
    },
    describe: async (req) => {
      const { rows: [r] } = await query(
        `SELECT u.name, u.email, t.title FROM content_reports c LEFT JOIN users u ON u.id = c.reported_user_id LEFT JOIN public_tasks t ON t.id = c.task_id WHERE c.id = $1`,
        [req.params.id],
      )
      return `Stop ${r.name || 'the organizer'}${r.email ? ` (${r.email})` : ''} from posting tasks and hide their open ones${r.title ? `, from the report about “${r.title}”` : ''}.`
    },
  },
  'announcement.send': {
    group: 'Messages',
    label: 'Send an announcement',
    on: false,
    check: async (req) => {
      const title = String(req.body?.title || '').trim()
      const message = String(req.body?.message || '').trim()
      if (!title || title.length > 120) return 'A title of up to 120 characters is required.'
      if (!message || message.length > 2000) return 'A message of up to 2000 characters is required.'
      return null
    },
    describe: async (req) => {
      const who = [['toSchools', 'schools'], ['toOrgs', 'organizations'], ['toStudents', 'students'], ['toParents', 'parents'], ['toVolunteers', 'Task Makers']]
        .filter(([k]) => req.body[k] === true).map(([, w]) => w)
      const at = req.body.sendAt ? new Date(req.body.sendAt) : null
      const when = at && Number.isFinite(at.getTime()) ? ` on ${at.toLocaleString('en-US', { timeZone: 'America/Chicago', dateStyle: 'medium', timeStyle: 'short' })} Central (or right away, if that time has passed)` : ''
      return `Send the announcement “${String(req.body.title).trim()}” to ${who.length ? who.join(', ') : 'nobody picked yet'}, by email and as a banner${when}.`
    },
  },
  'inbox.delete': {
    group: 'Messages',
    label: 'Delete an Inbox conversation',
    on: false,
    check: async (req) => {
      const { rows } = await query('SELECT 1 FROM contact_messages WHERE thread_id = $1 LIMIT 1', [req.params.id])
      return rows.length ? null : 'Conversation not found.'
    },
    describe: async (req) => {
      const { rows: [m] } = await query('SELECT name, email, subject FROM contact_messages WHERE thread_id = $1 ORDER BY created_at LIMIT 1', [req.params.id])
      return `Delete the Inbox conversation with ${m.name || m.email}${m.subject ? ` (“${m.subject}”)` : ''}. It can’t be brought back.`
    },
  },
  'maintenance.on': {
    group: 'Site',
    label: 'Turn on maintenance mode',
    on: true,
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

// Which actions need the owner's OK right now: the owner's choices in Site
// settings over each action's starting choice. Cached 30 s per instance.
const SETTINGS_KEY = 'owner_ok_actions'
let cached = null
let cachedAt = 0

export function resolveChoices(saved) {
  const out = {}
  for (const [kind, r] of Object.entries(RISKY)) out[kind] = typeof saved?.[kind] === 'boolean' ? saved[kind] : r.on
  return out
}

export async function ownerOkChoices() {
  if (cached && Date.now() - cachedAt < 30_000) return cached
  const { rows: [row] } = await query('SELECT value FROM site_settings WHERE key = $1', [SETTINGS_KEY])
  let saved = null
  try { saved = row ? JSON.parse(row.value) : null } catch { saved = null }
  cached = resolveChoices(saved)
  cachedAt = Date.now()
  return cached
}

// { kind: true|false } from the owner; unknown kinds are dropped.
export async function saveOwnerOkChoices(choices) {
  const clean = {}
  for (const kind of Object.keys(RISKY)) if (typeof choices?.[kind] === 'boolean') clean[kind] = choices[kind]
  await query(
    `INSERT INTO site_settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
    [SETTINGS_KEY, JSON.stringify(clean)],
  )
  cached = null
  return ownerOkChoices()
}

export const riskyList = (choices) => Object.entries(RISKY).map(([kind, r]) => ({ kind, group: r.group, label: r.label, on: choices[kind], startsOn: r.on }))

// Route middleware, after requireAuth('admin'): requireOwnerOk('user.email').
export function requireOwnerOk(kind) {
  const risky = RISKY[kind]
  if (!risky) throw new Error(`Unknown owner-OK action ${kind}`)
  return async (req, res, next) => {
    try {
      if (risky.when && !risky.when(req)) return next()
      // The test owner (#1702) is always a test session: its risky actions
      // wait for the real owner's OK like a co-admin's, and it can't approve.
      const isMain = (await adminAccess(req.auth.sub)).isMain && !req.auth?.testBy
      const approvalId = req.get('x-approval-id')
      // An approval already asked for runs even if the owner has since
      // turned the action off.
      if (isMain && approvalId) return runApproved(req, res, next, approvalId)
      if (isMain) return next()
      if (!(await ownerOkChoices())[kind]) return next()

      // Refuse now what the route would refuse later, so the owner isn't
      // asked to approve something that can't work.
      const problem = risky.check ? await risky.check(req) : null
      if (problem) return res.status(/not found|no account/i.test(problem) ? 404 : 400).json({ error: problem })
      const description = await risky.describe(req)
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
        query('SELECT name FROM users WHERE id = $1', [req.auth.sub]).then(({ rows: [u] }) => notifyMainAdmin({
          kind: 'admin_ok_request', title: `${u?.name || 'A co-admin'} needs your OK`, body: description, link: '/admin/today',
        }, req.auth.sub)).catch(() => {})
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
      RETURNING id, requested_by, description`,
    [String(approvalId), req.auth.sub, req.method, pathOf(req), bodyKey(req.body)],
  )
  if (!a) return res.status(409).json({ error: 'That request was already handled, has expired, or doesn’t match.' })
  res.on('finish', () => {
    const ok = res.statusCode < 400
    query(
      `UPDATE admin_approvals SET status = $2, result = $3 WHERE id = $1`,
      [a.id, ok ? 'approved' : 'pending', ok ? null : `The action failed (${res.statusCode}); try again or decline it.`],
    ).catch((e) => console.error('approval finish failed:', e.message))
    if (ok && a.requested_by !== req.auth.sub) {
      notifyAdmins([a.requested_by], { kind: 'admin_ok_answer', title: 'The main admin said yes', body: a.description, link: '/admin/today' })
    }
  })
  return next()
}

function tellOwner(requesterId, label, description) {
  query('SELECT name FROM users WHERE id = $1', [requesterId]).then(({ rows: [u] }) => {
    const site = process.env.FRONTEND_URL || 'https://volunteer-track-two.vercel.app'
    return emailMainAdmin((lang) => {
      const who = u?.name || et(lang, 'A co-admin')
      return {
        subject: et(lang, 'VolunTrack: {name} needs your OK ({action})', { name: who, action: label }),
        html: `<p>${et(lang, '{name} asked to do something that only happens with your OK:', { name: escapeHtml(who) })}</p>
<p><strong>${escapeHtml(description)}</strong></p>
<p>${et(lang, '{link} to approve or decline it. It expires in {n} days.', { link: `<a href="${escapeHtml(site)}/admin">${et(lang, 'Open the admin panel')}</a>`, n: EXPIRE_DAYS })}</p>`,
      }
    })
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
