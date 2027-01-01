import express from 'express'
import { optOutFooterHtml, optOutOneClickUrl } from '../customerOptOut.js'
import rateLimit from '../limiter.js'
import { query, hasDatabase } from '../db.js'
import { uid } from '../ids.js'
import { sameSideSql } from '../mainAdmin.js'
import { requireAuth } from '../auth.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { adminAccess } from '../adminPermissions.js'
import { sendEmail, emailFooterHtml } from '../email.js'
import { escapeHtml } from '../html.js'
import { et } from '../emailStrings.js'
import { langOfEmail } from '../recipientLang.js'
import { readBulkEmail, bulkRecipients, fillName } from '../invoiceReminders.js'
import { buildTimeline, activityPathPattern, TIMELINE_LIMIT } from '../customerTimeline.js'
import { readFilter, isEmptyFilter, MAX_FILTER_NAME, MAX_SAVED_FILTERS } from '../../src/lib/customerFilters.js'
import { readNote, readCustomerInfo, CUSTOMER_KINDS, TASK_SELECT, TODAY_SQL, taskJson, STAGE_LABEL } from '../adminTasks.js'

// Notes, follow-ups and stage for schools and organizations (#1266): the
// *Notes & follow-ups* button on each card in Admin → Schools and
// Organizations. Schools area (RULES: /admin/customers). Private to the team;
// never shown to the school or organization. Follow-ups are tasks
// (admin_tasks) pointing at the customer, made from here or the Tasks tab.
const router = express.Router()
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: EVERYDAY_MAX, keyGenerator: perPersonKey, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please try again later.' } })
const requireDb = (_req, res, next) => (hasDatabase() ? next() : res.status(503).json({ error: 'Server database is not configured.' }))
const admin = [limiter, requireDb, requireAuth('admin')]
const MAX_NOTES_PER = 200
const TABLE = { school: 'schools', organization: 'organizations' }

async function customer(kind, id) {
  if (!CUSTOMER_KINDS.includes(kind)) return null
  const { rows: [r] } = await query(`SELECT id, name, invoice_reminders_off FROM ${TABLE[kind]} WHERE id = $1`, [String(id)])
  return r || null
}

// ---- Bulk email (#1272) ----
// POST /api/admin/customers/bulk-email { targets: ["school:<id>", …], subject, message, dryRun? }
// Each customer gets their own email (never a shared thread, which would show
// the customer list). dryRun answers who'd get it and the first one's email,
// for the preview; a send answers at once and emails five at a time after.
// Each one ends with an unsubscribe link for that customer (#1641).
// The admin's own words stay as written; our greeting and footers are in the reader's language (#1851).
const bulkHtml = (name, message, kind, id, lang = 'en') => `<p>${et(lang, 'Hi {name},', { name: escapeHtml(name) })}</p><p>${escapeHtml(message).replace(/\n/g, '<br>')}</p>${emailFooterHtml(lang)}${kind ? optOutFooterHtml(kind, id, lang) : ''}`

router.post('/bulk-email', ...admin, async (req, res) => {
  const b = readBulkEmail(req.body)
  if (b.error) return res.status(400).json({ error: b.error })
  try {
    const found = []
    const optedOut = []
    for (const kind of ['school', 'organization']) {
      const ids = b.targets.filter((t) => t.kind === kind).map((t) => t.id)
      if (!ids.length) continue
      const { rows } = await query(`SELECT id, name, contact_email, marketing_opt_out_at FROM ${TABLE[kind]} WHERE id = ANY($1::text[])`, [ids])
      for (const r of rows) {
        if (r.marketing_opt_out_at) { optedOut.push({ kind, id: r.id, name: r.name, reason: 'Unsubscribed from these emails' }); continue }
        found.push({ kind, id: r.id, name: r.name, email: r.contact_email })
      }
    }
    const order = new Map(b.targets.map((t, i) => [`${t.kind}:${t.id}`, i]))
    found.sort((x, y) => order.get(`${x.kind}:${x.id}`) - order.get(`${y.kind}:${y.id}`))
    const picked = bulkRecipients(found)
    const recipients = picked.recipients
    const skipped = [...picked.skipped, ...optedOut]
    if (req.body?.dryRun === true) {
      const first = recipients[0]
      return res.json({
        recipients, skipped,
        email: first ? { to: first.email, subject: fillName(b.subject, first.name), html: bulkHtml(first.name, fillName(b.message, first.name), first.kind, first.id), note: `This is ${first.name}’s copy. ${recipients.length} ${recipients.length === 1 ? 'customer gets' : 'customers each get'} their own email.` } : null,
      })
    }
    if (!recipients.length) return res.status(400).json({ error: 'None of them has a contact email.' })
    const id = uid('bulk')
    await query('INSERT INTO admin_bulk_emails (id, subject, message, sent_by, total) VALUES ($1, $2, $3, $4, $5)', [id, b.subject, b.message, req.auth.sub, recipients.length])
    res.status(202).json({ id, total: recipients.length, skipped })
    const sendOne = async (r) => {
      let ok
      if (/@test\.com$/i.test(r.email)) { console.log(`[bulk email] "${fillName(b.subject, r.name)}" -> ${r.email} (test address, not emailed)`); ok = true } else {
        ok = (await sendEmail({ to: r.email, subject: fillName(b.subject, r.name), html: bulkHtml(r.name, fillName(b.message, r.name), r.kind, r.id, await langOfEmail(r.email)), unsubscribeUrl: optOutOneClickUrl(r.kind, r.id) }).catch(() => ({ sent: false }))).sent
      }
      await query(`UPDATE admin_bulk_emails SET ${ok ? 'sent = sent + 1' : 'failed = failed + 1'} WHERE id = $1`, [id])
      if (ok) {
        await query('INSERT INTO admin_customer_notes (id, kind, entity_id, author_id, body) VALUES ($1, $2, $3, $4, $5)',
          [uid('cnote'), r.kind, r.id, req.auth.sub, `Bulk email sent: “${fillName(b.subject, r.name)}”`]).catch(() => {})
      }
    }
    for (let i = 0; i < recipients.length; i += 5) await Promise.all(recipients.slice(i, i + 5).map(sendOne))
  } catch (error) {
    console.error('bulk email failed:', error.message)
    if (!res.headersSent) res.status(500).json({ error: 'Could not send the emails.' })
  }
})

// GET /api/admin/customers/bulk-emails — the last 20 sends, with progress.
router.get('/bulk-emails', ...admin, async (_req, res) => {
  try {
    const { rows } = await query(
      `SELECT b.id, b.subject, b.total, b.sent, b.failed, b.created_at, u.name AS by FROM admin_bulk_emails b
         LEFT JOIN users u ON u.id = b.sent_by ORDER BY b.created_at DESC LIMIT 20`,
    )
    return res.json({ sends: rows.map((r) => ({ id: r.id, subject: r.subject, total: r.total, sent: r.sent, failed: r.failed, at: r.created_at, by: r.by })) })
  } catch (error) {
    console.error('bulk emails list failed:', error.message)
    return res.status(500).json({ error: 'Could not load the sends.' })
  }
})

// GET /api/admin/customers/summary — stage, last contact and the next
// follow-up for every school and organization that has any, for the cards.
router.get('/summary', ...admin, async (_req, res) => {
  try {
    const [{ rows: info }, { rows: tasks }, { rows: notes }] = await Promise.all([
      query(`SELECT kind, entity_id, stage, to_char(last_contact_on, 'YYYY-MM-DD') AS last FROM admin_customer_info`),
      query(
        `SELECT link_kind, link_id, COUNT(*)::int AS open, to_char(MIN(due_on), 'YYYY-MM-DD') AS next_due
           FROM admin_tasks WHERE done_at IS NULL AND link_kind IN ('school', 'organization') GROUP BY link_kind, link_id`,
      ),
      query(`SELECT kind, entity_id, COUNT(*)::int AS n FROM admin_customer_notes GROUP BY kind, entity_id`),
    ])
    const out = { school: {}, organization: {} }
    const at = (k, id) => (out[k][id] ||= { stage: null, lastContactOn: null, openFollowUps: 0, nextDue: null, notes: 0 })
    for (const r of info) Object.assign(at(r.kind, r.entity_id), { stage: r.stage, lastContactOn: r.last })
    for (const r of tasks) Object.assign(at(r.link_kind, r.link_id), { openFollowUps: r.open, nextDue: r.next_due })
    for (const r of notes) at(r.kind, r.entity_id).notes = r.n
    const { rows: [t] } = await query(`SELECT to_char(${TODAY_SQL}, 'YYYY-MM-DD') AS d`)
    return res.json({ ...out, today: t.d, stages: STAGE_LABEL })
  } catch (error) {
    console.error('customer summary failed:', error.message)
    return res.status(500).json({ error: 'Could not load the notes.' })
  }
})

// ---- Saved filters (#1339) ----
// Shared by the whole team: anyone with the schools area sees and uses them;
// whoever saved one or the main admin deletes it.
router.get('/filters', ...admin, async (_req, res) => {
  try {
    const { rows } = await query(
      `SELECT f.id, f.kind, f.name, f.filter, f.created_by, u.name AS created_by_name, f.created_at
         FROM admin_saved_filters f LEFT JOIN users u ON u.id = f.created_by ORDER BY lower(f.name)`,
    )
    return res.json({
      filters: rows.map((r) => ({ id: r.id, kind: r.kind, name: r.name, filter: readFilter(r.filter), createdBy: r.created_by, createdByName: r.created_by_name, createdAt: r.created_at })),
    })
  } catch (error) {
    console.error('saved filters failed:', error.message)
    return res.status(500).json({ error: 'Could not load the saved filters.' })
  }
})

router.post('/filters', ...admin, async (req, res) => {
  const kind = String(req.body?.kind || '')
  if (!CUSTOMER_KINDS.includes(kind)) return res.status(400).json({ error: 'Pick schools or organizations.' })
  const name = String(req.body?.name || '').trim().replace(/\s+/g, ' ')
  if (!name) return res.status(400).json({ error: 'Give the filter a name.' })
  if (name.length > MAX_FILTER_NAME) return res.status(400).json({ error: `Keep the name under ${MAX_FILTER_NAME} characters.` })
  const filter = readFilter(req.body?.filter || {})
  if (isEmptyFilter(filter)) return res.status(400).json({ error: 'Pick at least one filter to save.' })
  try {
    const { rows: [c] } = await query('SELECT COUNT(*)::int AS n FROM admin_saved_filters')
    if (c.n >= MAX_SAVED_FILTERS) return res.status(409).json({ error: `The team can keep up to ${MAX_SAVED_FILTERS} saved filters. Delete one first.` })
    const id = uid('flt')
    const { rowCount } = await query(
      `INSERT INTO admin_saved_filters (id, kind, name, filter, created_by) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (kind, lower(name)) DO NOTHING`,
      [id, kind, name, JSON.stringify(filter), req.auth.sub],
    )
    if (!rowCount) return res.status(409).json({ error: 'There is already a saved filter with that name.' })
    return res.status(201).json({ filter: { id, kind, name, filter, createdBy: req.auth.sub } })
  } catch (error) {
    console.error('save filter failed:', error.message)
    return res.status(500).json({ error: 'Could not save the filter.' })
  }
})

router.delete('/filters/:filterId', ...admin, async (req, res) => {
  try {
    const { rows: [f] } = await query('SELECT created_by FROM admin_saved_filters WHERE id = $1', [String(req.params.filterId)])
    if (!f) return res.status(404).json({ error: 'That filter is gone.' })
    const { isMain } = await adminAccess(req.auth.sub)
    if (!isMain && f.created_by !== req.auth.sub) return res.status(403).json({ error: 'Only whoever saved it or the main admin can delete it.' })
    await query('DELETE FROM admin_saved_filters WHERE id = $1', [String(req.params.filterId)])
    return res.status(204).end()
  } catch (error) {
    console.error('delete filter failed:', error.message)
    return res.status(500).json({ error: 'Could not delete the filter.' })
  }
})

// GET /api/admin/customers/:kind/:id — stage, notes and follow-ups.
router.get('/:kind/:id', ...admin, async (req, res) => {
  try {
    const c = await customer(req.params.kind, req.params.id)
    if (!c) return res.status(404).json({ error: 'Not found.' })
    const kind = req.params.kind
    const [{ rows: [info] }, { rows: notes }, { rows: tasks }, { rows: admins }, { rows: [t] }, { isMain }] = await Promise.all([
      query(
        `SELECT i.stage, to_char(i.last_contact_on, 'YYYY-MM-DD') AS last, i.updated_at, u.name AS by
           FROM admin_customer_info i LEFT JOIN users u ON u.id = i.updated_by WHERE i.kind = $1 AND i.entity_id = $2`,
        [kind, c.id],
      ),
      query(
        `SELECT n.id, n.body, n.created_at, n.author_id, u.name AS author FROM admin_customer_notes n LEFT JOIN users u ON u.id = n.author_id
          WHERE n.kind = $1 AND n.entity_id = $2 ORDER BY n.created_at DESC LIMIT ${MAX_NOTES_PER}`,
        [kind, c.id],
      ),
      query(`${TASK_SELECT} WHERE t.link_kind = $1 AND t.link_id = $2 AND (t.done_at IS NULL OR t.done_at > now() - interval '90 days')
              ORDER BY t.done_at IS NOT NULL, t.due_on ASC NULLS LAST, t.created_at DESC LIMIT 100`, [kind, c.id]),
      query(`SELECT u.id, COALESCE(u.name, u.email) AS name, u.admin_away_at IS NOT NULL AS away FROM users u WHERE u.role = 'admin' AND ${sameSideSql('u', '$1')} ORDER BY name`, [req.auth.sub]),
      query(`SELECT to_char(${TODAY_SQL}, 'YYYY-MM-DD') AS d`),
      adminAccess(req.auth.sub),
    ])
    return res.json({
      kind, id: c.id, name: c.name, invoiceReminders: !c.invoice_reminders_off, today: t.d, me: req.auth.sub, isMain, admins, stages: STAGE_LABEL,
      info: { stage: info?.stage || null, lastContactOn: info?.last || null, updatedBy: info?.by || null, updatedAt: info?.updated_at || null },
      notes: notes.map((n) => ({ id: n.id, body: n.body, at: n.created_at, authorId: n.author_id, author: n.author || 'A former admin' })),
      followUps: tasks.map(taskJson),
    })
  } catch (error) {
    console.error('customer read failed:', error.message)
    return res.status(500).json({ error: 'Could not load the notes.' })
  }
})

// GET /api/admin/customers/:kind/:id/timeline (#1337): everything that
// happened with this customer in one list, newest first.
router.get('/:kind/:id/timeline', ...admin, async (req, res) => {
  try {
    const c = await customer(req.params.kind, req.params.id)
    if (!c) return res.status(404).json({ error: 'Not found.' })
    const kind = req.params.kind
    const [events, reminders, notes, tasks, activity, coupons, notices] = await Promise.all([
      query(
        `SELECT e.id, e.event_type, e.amount, e.notes, e.created_at, i.invoice_number
           FROM payment_events e LEFT JOIN invoices i ON i.id = e.invoice_id
          WHERE e.entity_type = $1 AND e.entity_id = $2 ORDER BY e.created_at DESC LIMIT ${TIMELINE_LIMIT}`,
        [kind, c.id],
      ),
      query(
        `SELECT i.invoice_number, r.stage, r.sent_at, r.sent_to, r.status
           FROM invoice_reminders r JOIN invoices i ON i.id = r.invoice_id
          WHERE i.entity_type = $1 AND i.entity_id = $2 ORDER BY r.sent_at DESC LIMIT ${TIMELINE_LIMIT}`,
        [kind, c.id],
      ),
      query(
        `SELECT n.id, n.body, n.created_at, COALESCE(u.name, 'A former admin') AS author
           FROM admin_customer_notes n LEFT JOIN users u ON u.id = n.author_id
          WHERE n.kind = $1 AND n.entity_id = $2 ORDER BY n.created_at DESC LIMIT ${TIMELINE_LIMIT}`,
        [kind, c.id],
      ),
      query(
        `SELECT t.id, t.title, t.created_at, t.done_at, cu.name AS created_by_name, du.name AS done_by_name, au.name AS assigned_name
           FROM admin_tasks t LEFT JOIN users cu ON cu.id = t.created_by LEFT JOIN users du ON du.id = t.done_by LEFT JOIN users au ON au.id = t.assigned_to
          WHERE t.link_kind = $1 AND t.link_id = $2 ORDER BY t.created_at DESC LIMIT ${TIMELINE_LIMIT}`,
        [kind, c.id],
      ),
      query(
        `SELECT a.id, a.method, a.path, a.status, a.created_at, COALESCE(u.name, 'A former admin') AS admin
           FROM admin_activity a LEFT JOIN users u ON u.id = a.admin_id
          WHERE a.method <> 'GET' AND a.path ~ $1 ORDER BY a.created_at DESC LIMIT ${TIMELINE_LIMIT}`,
        [activityPathPattern(kind, c.id)],
      ),
      query(
        `SELECT id, kind, percent_off, free_months, code_hint, created_at, redeemed_at, status
           FROM customer_coupons WHERE entity_type = $1 AND entity_id = $2 ORDER BY created_at DESC LIMIT 100`,
        [kind, c.id],
      ),
      query(
        `SELECT id, message, created_at FROM admin_notifications WHERE ${kind === 'school' ? 'school_id' : 'organization_id'} = $1
          ORDER BY created_at DESC LIMIT 100`,
        [c.id],
      ),
    ])
    const items = buildTimeline({
      events: events.rows, reminders: reminders.rows, notes: notes.rows, tasks: tasks.rows,
      activity: activity.rows, coupons: coupons.rows, notices: notices.rows,
    })
    return res.json({ items, limit: TIMELINE_LIMIT })
  } catch (error) {
    console.error('customer timeline failed:', error.message)
    return res.status(500).json({ error: 'Could not load the timeline.' })
  }
})

// PUT /api/admin/customers/:kind/:id { stage?, lastContactOn? }
router.put('/:kind/:id', ...admin, async (req, res) => {
  try {
    const c = await customer(req.params.kind, req.params.id)
    if (!c) return res.status(404).json({ error: 'Not found.' })
    const { rows: [t] } = await query(`SELECT to_char(${TODAY_SQL}, 'YYYY-MM-DD') AS d`)
    // Invoice reminders on or off for this customer (#1269).
    if (typeof req.body?.invoiceReminders === 'boolean') {
      await query(`UPDATE ${TABLE[req.params.kind]} SET invoice_reminders_off = $2 WHERE id = $1`, [c.id, !req.body.invoiceReminders])
      if (req.body.stage === undefined && req.body.lastContactOn === undefined) return res.json({ ok: true })
    }
    const r = readCustomerInfo(req.body, t.d)
    if (r.error) return res.status(400).json({ error: r.error })
    if (r.stage === undefined && r.lastContactOn === undefined) return res.status(400).json({ error: 'Nothing to change.' })
    await query(
      `INSERT INTO admin_customer_info (kind, entity_id, stage, last_contact_on, updated_by) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (kind, entity_id) DO UPDATE SET
         stage = CASE WHEN $6 THEN $3 ELSE admin_customer_info.stage END,
         last_contact_on = CASE WHEN $7 THEN $4::date ELSE admin_customer_info.last_contact_on END,
         updated_by = $5, updated_at = now()`,
      [req.params.kind, c.id, r.stage ?? null, r.lastContactOn ?? null, req.auth.sub, r.stage !== undefined, r.lastContactOn !== undefined],
    )
    return res.json({ ok: true })
  } catch (error) {
    console.error('customer info failed:', error.message)
    return res.status(500).json({ error: 'Could not save.' })
  }
})

// POST /api/admin/customers/:kind/:id/notes { body } — also counts as contact
// only when the admin ticks it (contacted: true).
router.post('/:kind/:id/notes', ...admin, async (req, res) => {
  try {
    const c = await customer(req.params.kind, req.params.id)
    if (!c) return res.status(404).json({ error: 'Not found.' })
    const n = readNote(req.body)
    if (n.error) return res.status(400).json({ error: n.error })
    const { rows: [{ count }] } = await query('SELECT COUNT(*)::int AS count FROM admin_customer_notes WHERE kind = $1 AND entity_id = $2', [req.params.kind, c.id])
    if (count >= MAX_NOTES_PER) return res.status(429).json({ error: `There are ${MAX_NOTES_PER} notes already. Delete old ones first.` })
    const id = uid('cnote')
    await query('INSERT INTO admin_customer_notes (id, kind, entity_id, author_id, body) VALUES ($1, $2, $3, $4, $5)', [id, req.params.kind, c.id, req.auth.sub, n.text])
    if (req.body?.contacted === true) {
      await query(
        `INSERT INTO admin_customer_info (kind, entity_id, last_contact_on, updated_by) VALUES ($1, $2, ${TODAY_SQL}, $3)
         ON CONFLICT (kind, entity_id) DO UPDATE SET last_contact_on = ${TODAY_SQL}, updated_by = $3, updated_at = now()`,
        [req.params.kind, c.id, req.auth.sub],
      )
    }
    return res.status(201).json({ id })
  } catch (error) {
    console.error('customer note failed:', error.message)
    return res.status(500).json({ error: 'Could not save the note.' })
  }
})

// DELETE /api/admin/customers/notes/:noteId — whoever wrote it or the main admin.
router.delete('/notes/:noteId', ...admin, async (req, res) => {
  try {
    const { rows: [n] } = await query('SELECT author_id FROM admin_customer_notes WHERE id = $1', [String(req.params.noteId)])
    if (!n) return res.status(404).json({ error: 'That note is gone.' })
    const { isMain } = await adminAccess(req.auth.sub)
    if (!isMain && n.author_id !== req.auth.sub) return res.status(403).json({ error: 'Only whoever wrote it or the main admin can delete it.' })
    await query('DELETE FROM admin_customer_notes WHERE id = $1', [String(req.params.noteId)])
    return res.status(204).end()
  } catch (error) {
    console.error('customer note delete failed:', error.message)
    return res.status(500).json({ error: 'Could not delete the note.' })
  }
})

export default router
