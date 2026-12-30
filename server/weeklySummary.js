import { query } from './db.js'
import { escapeHtml } from './html.js'
import { goalsForMonth } from './adminGoals.js'
import { et } from './emailStrings.js'
import { etn } from './adminEmailLang.js'
import { emailFooterHtml } from './email.js'

// The main admin's Monday email (#1160): one look at how the past week went.
// Counts and totals only, never a person's name or email. Admin accounts and
// the @test.com fixtures are left out of sign-ups and hours, as everywhere.

const REAL_USER = `u.role <> 'admin' AND u.email NOT ILIKE '%@test.com'`

// The co-admins' week (#1235), for the main admin: what each one did, from
// the activity log (method and path only), the help desk and approvals.
// Counts only. The main admin (ADMIN_EMAIL) is left out: it's their email.
export async function teamSummary(mainEmail = process.env.ADMIN_EMAIL) {
  const { rows } = await query(
    `SELECT u.id, u.name,
            (SELECT COUNT(*)::int FROM admin_activity a WHERE a.admin_id = u.id AND a.created_at > now() - interval '7 days'
                AND a.path NOT LIKE '/api/admin/team/seen/%') AS actions,
            (SELECT COUNT(*)::int FROM admin_activity a WHERE a.admin_id = u.id AND a.created_at > now() - interval '7 days'
                AND a.status = 403) AS refused,
            (SELECT COUNT(*)::int FROM admin_activity a WHERE a.admin_id = u.id AND a.created_at > now() - interval '7 days'
                AND a.method = 'POST' AND a.path ~ '^/api/contact/admin/threads/[^/]+/reply$' AND a.status < 400) AS inbox_replies,
            (SELECT COUNT(DISTINCT m.chat_id)::int FROM help_chat_messages m WHERE m.admin_id = u.id AND m.sender = 'admin'
                AND m.created_at > now() - interval '7 days') AS help_chats,
            (SELECT COUNT(*)::int FROM admin_approvals p WHERE p.requested_by = u.id AND p.created_at > now() - interval '7 days') AS approvals_asked,
            (SELECT COUNT(*)::int FROM admin_approvals p WHERE p.requested_by = u.id AND p.created_at > now() - interval '7 days'
                AND p.status = 'declined') AS approvals_declined
       FROM users u
      WHERE u.role = 'admin' AND LOWER(u.email) <> LOWER($1) AND u.email NOT ILIKE '%@test.com'
      ORDER BY u.name`,
    [String(mainEmail || '').trim()],
  )
  return rows.map((r) => ({
    name: r.name, actions: r.actions, refused: r.refused, inboxReplies: r.inbox_replies,
    helpChats: r.help_chats, approvalsAsked: r.approvals_asked, approvalsDeclined: r.approvals_declined,
  }))
}

export async function weeklySummary() {
  const [signups, hours, chats, errors, invoices, team, goals] = await Promise.all([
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
    teamSummary(),
    goalsForMonth(),
  ])
  const byRole = signups.rows.map((r) => ({ role: r.role, n: r.n }))
  return {
    signups: { total: byRole.reduce((s, r) => s + r.n, 0), byRole },
    hours: { hours: Math.round(hours.rows[0].hours * 100) / 100, entries: hours.rows[0].entries, people: hours.rows[0].people },
    chats: chats.rows[0],
    errors: { groups: errors.rows[0].groups, newGroups: errors.rows[0].new_groups },
    unpaid: { count: invoices.rows[0].n, total: Math.round(invoices.rows[0].total * 100) / 100, overdue: invoices.rows[0].overdue },
    team,
    goals: goals.goals,
  }
}

// English keys for "{n} student" / "{n} students" and so on, translated by et().
const ROLE_NAMES = { student: ['{n} student', '{n} students'], volunteer: ['{n} Volunteer Task Maker', '{n} Volunteer Task Makers'], parent: ['{n} parent', '{n} parents'], school: ['{n} school', '{n} schools'], school_staff: ['{n} school co-admin', '{n} school co-admins'], org: ['{n} organization', '{n} organizations'] }
const money = (n) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** The Monday email, in `lang` (the main admin's users.language). Pure, for tests. */
export function weeklySummaryEmail(s, site = process.env.FRONTEND_URL || 'https://volunteer-track-two.vercel.app', lang = 'en') {
  const t = (key, vars) => et(lang, key, vars)
  const tn = (n, one, many, vars) => etn(lang, n, one, many, vars)
  const link = (path, text) => `<a href="${escapeHtml(site + path)}">${escapeHtml(t(text))}</a>`
  const roles = s.signups.byRole.map((r) => (ROLE_NAMES[r.role] ? tn(r.n, ...ROLE_NAMES[r.role]) : `${r.n} ${r.role}`)).join(', ')
  const none = t('None')
  const rows = [
    ['New sign-ups', s.signups.total ? `${s.signups.total} (${roles})` : none, link('/admin/signup-stats', 'Sign-up stats')],
    ['Hours logged', t('{hours} hours in {entries} by {people}', { hours: s.hours.hours, entries: tn(s.hours.entries, '{n} entry', '{n} entries'), people: tn(s.hours.people, '{n} person', '{n} people') }), ''],
    ['Help desk chats', `${t('{started} started; {open} still open', { started: s.chats.started, open: s.chats.still_open })}${s.chats.waiting ? t(', {n} waiting for someone', { n: s.chats.waiting }) : ''}`, link('/admin/help-desk', 'Help desk')],
    ['App errors', s.errors.groups ? t('{kinds} seen ({n} new)', { kinds: tn(s.errors.groups, '{n} kind', '{n} kinds'), n: s.errors.newGroups }) : none, link('/admin/incidents', 'Incidents')],
    ['Unpaid invoices', s.unpaid.count ? `${t('{n} for {amount}', { n: s.unpaid.count, amount: money(s.unpaid.total) })}${s.unpaid.overdue ? t(' ({n} past due)', { n: s.unpaid.overdue }) : ''}` : none, link('/admin/schools', 'Schools')],
  ]
  const cell = 'padding:6px 12px 6px 0;vertical-align:top;border-bottom:1px solid #eee'
  // Your team (#1235): one line per co-admin.
  const team = (s.team || []).map((m) => {
    const did = [
      tn(m.actions, '{n} change', '{n} changes'),
      m.inboxReplies && tn(m.inboxReplies, '{n} Inbox reply', '{n} Inbox replies'),
      m.helpChats && tn(m.helpChats, 'helped in {n} chat', 'helped in {n} chats'),
      m.approvalsAsked && `${tn(m.approvalsAsked, 'asked for your OK once', 'asked for your OK {n} times')}${m.approvalsDeclined ? t(' ({n} declined)', { n: m.approvalsDeclined }) : ''}`,
      m.refused && tn(m.refused, 'refused once for a part they can’t use', 'refused {n} times for a part they can’t use'),
    ].filter(Boolean).join(', ')
    return [m.name, m.actions || m.helpChats || m.approvalsAsked ? did : t('Nothing this week')]
  })
  const teamHtml = team.length ? `<h3 style="font-size:15px;margin:20px 0 6px">${t('Your team')}</h3>
<table style="border-collapse:collapse;font-size:14px">${team.map(([k, v]) =>
    `<tr><td style="${cell};font-weight:600">${escapeHtml(k)}</td><td style="${cell}">${escapeHtml(v)}</td></tr>`).join('')}</table>
<p style="color:#666;font-size:13px">${t('{link} has every step.', { link: link('/admin/admin-team', 'What admins did') })}</p>` : ''
  // This month's goals (#1270), when the main admin has set some.
  const goalsHtml = (s.goals || []).length ? `<h3 style="font-size:15px;margin:20px 0 6px">${t('This month’s goals')}</h3>
<table style="border-collapse:collapse;font-size:14px">${s.goals.map((g) =>
    `<tr><td style="${cell};font-weight:600">${escapeHtml(t(g.label))}</td><td style="${cell}">${escapeHtml(t('{done} of {target} ({percent}%)', { done: g.done.toLocaleString('en-US'), target: g.target.toLocaleString('en-US'), percent: g.percent }))}</td></tr>`).join('')}</table>
<p style="color:#666;font-size:13px">${t('{link} shows them as they move.', { link: link('/admin/today', 'Today') })}</p>` : ''
  return {
    subject: t('VolunTrack this week: {signups}, {hours} hours logged', { signups: tn(s.signups.total, '{n} sign-up', '{n} sign-ups'), hours: s.hours.hours }),
    html: `<p>${t('Here’s how VolunTrack’s past 7 days went.')}</p>
<table style="border-collapse:collapse;font-size:14px">${rows.map(([k, v, l]) =>
      `<tr><td style="${cell};font-weight:600">${escapeHtml(t(k))}</td><td style="${cell}">${escapeHtml(v)}</td><td style="${cell}">${l}</td></tr>`).join('')}</table>
${goalsHtml}
${teamHtml}
<p style="color:#666;font-size:13px">${t('Test accounts and admins are left out of sign-ups and hours. This goes to the main admin every Monday.')}</p>${emailFooterHtml(lang)}`,
  }
}
