import { query } from './db.js'
import { escapeHtml } from './html.js'

// The main admin's Monday email (#1160): one look at how the past week went.
// Counts and totals only, never a person's name or email. Admin accounts and
// the @test.com fixtures are left out of sign-ups and hours, as everywhere.

const REAL_USER = `u.role <> 'admin' AND u.email NOT ILIKE '%@test.com'`

export async function weeklySummary() {
  const [signups, hours, chats, errors, invoices] = await Promise.all([
    query(
      `SELECT u.role, COUNT(*)::int AS n FROM users u
        WHERE u.created_at > now() - interval '7 days' AND ${REAL_USER}
        GROUP BY u.role ORDER BY n DESC`,
    ),
    query(
      `SELECT COALESCE(SUM(l.hours), 0)::float AS hours, COUNT(*)::int AS entries, COUNT(DISTINCT l.user_id)::int AS people
         FROM logs l JOIN users u ON u.id = l.user_id
        WHERE l.created_at > now() - interval '7 days' AND l.verification_status <> 'rejected' AND ${REAL_USER}`,
    ),
    query(
      `SELECT COUNT(*) FILTER (WHERE created_at > now() - interval '7 days')::int AS started,
              COUNT(*) FILTER (WHERE status = 'open')::int AS still_open,
              COUNT(*) FILTER (WHERE status = 'open' AND claimed_by IS NULL)::int AS waiting
         FROM help_chats`,
    ),
    query(
      `SELECT COUNT(*) FILTER (WHERE last_seen > now() - interval '7 days')::int AS groups,
              COUNT(*) FILTER (WHERE first_seen > now() - interval '7 days')::int AS new_groups
         FROM client_errors`,
    ),
    query(
      `SELECT COUNT(*)::int AS n, COALESCE(SUM(amount), 0)::float AS total,
              COUNT(*) FILTER (WHERE due_date < CURRENT_DATE)::int AS overdue
         FROM invoices WHERE status NOT IN ('paid', 'void')`,
    ),
  ])
  const byRole = signups.rows.map((r) => ({ role: r.role, n: r.n }))
  return {
    signups: { total: byRole.reduce((s, r) => s + r.n, 0), byRole },
    hours: { hours: Math.round(hours.rows[0].hours * 100) / 100, entries: hours.rows[0].entries, people: hours.rows[0].people },
    chats: chats.rows[0],
    errors: { groups: errors.rows[0].groups, newGroups: errors.rows[0].new_groups },
    unpaid: { count: invoices.rows[0].n, total: Math.round(invoices.rows[0].total * 100) / 100, overdue: invoices.rows[0].overdue },
  }
}

const ROLE_NAMES = { student: ['student', 'students'], volunteer: ['Volunteer Task Maker', 'Volunteer Task Makers'], parent: ['parent', 'parents'], school: ['school', 'schools'], school_staff: ['school co-admin', 'school co-admins'], org: ['organization', 'organizations'] }
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const money = (n) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export function weeklySummaryEmail(s, site = process.env.FRONTEND_URL || 'https://volunteer-track-two.vercel.app') {
  const link = (path, text) => `<a href="${escapeHtml(site + path)}">${escapeHtml(text)}</a>`
  const roles = s.signups.byRole.map((r) => (ROLE_NAMES[r.role] ? plural(r.n, ...ROLE_NAMES[r.role]) : `${r.n} ${r.role}`)).join(', ')
  const rows = [
    ['New sign-ups', s.signups.total ? `${s.signups.total} (${roles})` : 'None', link('/admin/users', 'Users')],
    ['Hours logged', `${s.hours.hours} hours in ${plural(s.hours.entries, 'entry', 'entries')} by ${plural(s.hours.people, 'person', 'people')}`, ''],
    ['Help desk chats', `${s.chats.started} started; ${s.chats.still_open} still open${s.chats.waiting ? `, ${s.chats.waiting} waiting for someone` : ''}`, link('/admin/helpdesk', 'Help desk')],
    ['App errors', s.errors.groups ? `${plural(s.errors.groups, 'kind')} seen (${s.errors.newGroups} new)` : 'None', link('/admin/incidents', 'Incidents')],
    ['Unpaid invoices', s.unpaid.count ? `${s.unpaid.count} for ${money(s.unpaid.total)}${s.unpaid.overdue ? ` (${s.unpaid.overdue} past due)` : ''}` : 'None', link('/admin/schools', 'Schools')],
  ]
  const cell = 'padding:6px 12px 6px 0;vertical-align:top;border-bottom:1px solid #eee'
  return {
    subject: `VolunTrack this week: ${plural(s.signups.total, 'sign-up')}, ${s.hours.hours} hours logged`,
    html: `<p>Here's how VolunTrack's past 7 days went.</p>
<table style="border-collapse:collapse;font-size:14px">${rows.map(([k, v, l]) =>
      `<tr><td style="${cell};font-weight:600">${escapeHtml(k)}</td><td style="${cell}">${escapeHtml(v)}</td><td style="${cell}">${l}</td></tr>`).join('')}</table>
<p style="color:#666;font-size:13px">Test accounts and admins are left out. This goes to the main admin every Monday.</p>`,
  }
}
