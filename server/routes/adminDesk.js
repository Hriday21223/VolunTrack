import express from 'express'
import { chatLink } from '../adminNotify.js'
import rateLimit from 'express-rate-limit'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { adminAccess } from '../adminPermissions.js'
import { EFFECTIVE_STATUS_SQL } from './contact.js'
import { noteRecent, recentFor } from '../adminRecent.js'
import { goAway, comeBack, leaveFor, requestLeave, decideLeave, cancelLeave } from '../adminLeave.js'
import { requireMainAdmin } from './adminTeam.js'
import { TASK_SELECT, TODAY_SQL, taskJson } from '../adminTasks.js'
import { forViewer } from './adminTasks.js'

// Each admin's own desk (#1236), for every admin whatever their areas (no
// RULES entry): My work (what's waiting on me), away mode, and the team's
// handover note. Everything is kept on the server, never on the device.
const router = express.Router()

const limiter = rateLimit({ keyGenerator: perPersonKey, windowMs: 15 * 60 * 1000, max: EVERYDAY_MAX, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please try again later.' } })
const requireDb = (_req, res, next) => (hasDatabase() ? next() : res.status(503).json({ error: 'Server database is not configured.' }))
const admin = [limiter, requireDb, requireAuth('admin')]

export const NOTE_KEY = 'admin_handover_note'
export const MAX_NOTE = 1000
export const MAX_AWAY_NOTE = 200

async function readNote() {
  const { rows: [r] } = await query('SELECT value FROM site_settings WHERE key = $1', [NOTE_KEY])
  if (!r) return { text: '', by: null, at: null }
  try {
    const v = JSON.parse(r.value)
    return { text: String(v.text || ''), by: v.by || null, at: v.at || null }
  } catch { return { text: '', by: null, at: null } }
}

// GET /api/admin/desk/mine — Inbox conversations assigned to me that still
// need us (only with the Inbox area), the help chats I'm in, my requests
// waiting for the owner's OK, whether I'm away, and the handover note.
router.get('/mine', ...admin, async (req, res) => {
  const me = req.auth.sub
  try {
    const { permissions, isMain } = await adminAccess(me)
    const inbox = permissions.includes('inbox')
      ? (await query(
        `SELECT first.thread_id, first.name, first.subject, latest.created_at, ${EFFECTIVE_STATUS_SQL} AS state
           FROM contact_thread_state st
           JOIN LATERAL (SELECT thread_id, name, subject FROM contact_messages WHERE thread_id = st.thread_id ORDER BY created_at ASC LIMIT 1) first ON true
           JOIN LATERAL (SELECT direction, created_at FROM contact_messages WHERE thread_id = st.thread_id ORDER BY created_at DESC LIMIT 1) latest ON true
          WHERE st.assigned_to = $1
          ORDER BY latest.created_at DESC LIMIT 50`,
        [me],
      )).rows.filter((r) => r.state !== 'done')
      : []
    const { rows: chats } = await query(
      `SELECT id, name, updated_at FROM help_chats WHERE claimed_by = $1 AND status = 'open' ORDER BY updated_at DESC LIMIT 20`,
      [me],
    )
    const { rows: approvals } = await query(
      `SELECT id, description, created_at FROM admin_approvals WHERE requested_by = $1 AND status = 'pending' AND expires_at > now() ORDER BY created_at DESC LIMIT 20`,
      [me],
    )
    const { rows: [u] } = await query('SELECT admin_away_at, admin_away_note FROM users WHERE id = $1', [me])
    // My next meeting (#1251): on now or starting in the next 24 hours.
    const { rows: [next] } = await query(
      `SELECT m.id, m.title, m.starts_at, m.ends_at, m.link FROM admin_meetings m
         JOIN admin_meeting_attendees a ON a.meeting_id = m.id AND a.user_id = $1
        WHERE m.ends_at > now() AND m.starts_at < now() + interval '24 hours'
        ORDER BY m.starts_at LIMIT 1`,
      [me],
    )
    // Time off (#1243): requests waiting for the main admin; my own coming up.
    const { rows: [lv] } = await query(
      `SELECT (SELECT COUNT(*)::int FROM admin_leave_requests WHERE $2 AND status = 'pending' AND ends_on >= (now() AT TIME ZONE 'America/Chicago')::date) AS waiting,
              (SELECT COUNT(*)::int FROM admin_leave_requests WHERE admin_id = $1 AND status IN ('pending', 'approved') AND ends_on >= (now() AT TIME ZONE 'America/Chicago')::date) AS mine`,
      [me, isMain === true],
    )
    // The team's to-do list (#1267): my open tasks, soonest due first.
    const { rows: tasks } = await query(
      `${TASK_SELECT} WHERE t.done_at IS NULL AND (t.assigned_to = $1 OR (t.assigned_to IS NULL AND t.created_by = $1))
        ORDER BY t.due_on ASC NULLS LAST, t.created_at DESC LIMIT 30`,
      [me],
    )
    // @mentions in Team chat (#1271) I haven't opened yet, last 14 days.
    const { rows: mentions } = await query(
      `SELECT mm.message_id, mm.room_key, mm.created_at, m.body, s.name AS sender
         FROM admin_chat_mentions mm
         JOIN admin_chat_messages m ON m.id = mm.message_id AND m.deleted_at IS NULL
         LEFT JOIN users s ON s.id = m.sender_id
        WHERE mm.user_id = $1 AND mm.seen_at IS NULL AND mm.created_at > now() - interval '14 days'
        ORDER BY mm.created_at DESC LIMIT 20`,
      [me],
    )
    const { rows: [td] } = await query(`SELECT to_char(${TODAY_SQL}, 'YYYY-MM-DD') AS d`)
    return res.json({
      today: td.d,
      tasks: tasks.map(taskJson).map((t) => forViewer(t, permissions)),
      mentions: mentions.map((r) => ({ id: r.message_id, from: r.sender || 'An admin', body: String(r.body || '').slice(0, 140), at: r.created_at, to: chatLink(r.room_key) })),
      inbox: inbox.map((r) => ({ threadId: r.thread_id, name: r.name, subject: r.subject, at: r.created_at, state: r.state })),
      helpChats: chats.map((c) => ({ id: c.id, name: c.name, at: c.updated_at })),
      approvals: approvals.map((a) => ({ id: a.id, description: a.description, at: a.created_at })),
      away: u?.admin_away_at ? { since: u.admin_away_at, note: u.admin_away_note || '' } : null,
      note: await readNote(),
      leave: { waiting: lv.waiting, mine: lv.mine },
      nextMeeting: next ? { id: next.id, title: next.title, startsAt: next.starts_at, endsAt: next.ends_at, link: next.link } : null,
    })
  } catch (error) {
    console.error('admin desk mine failed:', error.message)
    return res.status(500).json({ error: 'Could not load your work.' })
  }
})

// PUT /api/admin/desk/away { away, note? } — going away hands my open Inbox
// conversations back to nobody and switches me off the help desk; nobody
// else can assign me new work until I'm back. Chats I'm in stay mine, so I
// can end or transfer them.
router.put('/away', ...admin, async (req, res) => {
  const away = req.body?.away === true
  const note = String(req.body?.note || '').replace(/\s+/g, ' ').trim().slice(0, MAX_AWAY_NOTE)
  const me = req.auth.sub
  try {
    if (!away) {
      await comeBack(me)
      return res.json({ away: null, handedBack: 0 })
    }
    const r = await goAway(me, note)
    return res.json({ away: { since: r.since, note }, handedBack: r.handedBack })
  } catch (error) {
    console.error('admin away failed:', error.message)
    return res.status(500).json({ error: 'Could not update.' })
  }
})

// GET|PUT /api/admin/desk/note — the handover note at the top of the admin
// panel. Any admin edits it; `baseAt` (when they started editing) stops one
// admin from writing over another's change without seeing it.
router.get('/note', ...admin, async (_req, res) => {
  try { return res.json({ note: await readNote() }) } catch (error) {
    console.error('handover note read failed:', error.message)
    return res.status(500).json({ error: 'Could not load the note.' })
  }
})

router.put('/note', ...admin, async (req, res) => {
  const text = String(req.body?.text ?? '').replace(/\r\n/g, '\n').trim()
  if (text.length > MAX_NOTE) return res.status(400).json({ error: `Keep the note under ${MAX_NOTE} characters.` })
  try {
    const cur = await readNote()
    const baseAt = req.body?.baseAt || null
    if ((cur.at || null) !== baseAt) return res.status(409).json({ error: 'Someone changed the note while you were typing. Here’s theirs; add yours to it.', note: cur })
    const { rows: [u] } = await query('SELECT name FROM users WHERE id = $1', [req.auth.sub])
    const note = { text, by: u?.name || 'An admin', at: new Date().toISOString() }
    await query(
      `INSERT INTO site_settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
      [NOTE_KEY, JSON.stringify(note)],
    )
    return res.json({ note })
  } catch (error) {
    console.error('handover note save failed:', error.message)
    return res.status(500).json({ error: 'Could not save the note.' })
  }
})

// Recently viewed (#1237): GET the list, POST one the admin opened from the
// search box, DELETE to clear it. People opened in Find a user are noted by
// the server itself (GET /api/admin/users/:id).
router.get('/recent', ...admin, async (req, res) => {
  try {
    const { permissions } = await adminAccess(req.auth.sub)
    return res.json({ recent: await recentFor(req.auth.sub, permissions) })
  } catch (error) {
    console.error('recent views read failed:', error.message)
    return res.status(500).json({ error: 'Could not load what you viewed.' })
  }
})

router.post('/recent', ...admin, async (req, res) => {
  await noteRecent(req.auth.sub, req.body)
  return res.status(204).end()
})

router.delete('/recent', ...admin, async (req, res) => {
  try {
    await query('DELETE FROM admin_recent_views WHERE admin_id = $1', [req.auth.sub])
    return res.json({ ok: true })
  } catch (error) {
    console.error('recent views clear failed:', error.message)
    return res.status(500).json({ error: 'Could not clear the list.' })
  }
})

// Time off (#1243). GET the desk's view; POST asks (the main admin's own is
// approved at once); the main admin approves or declines; the requester
// cancels.
const site = () => (process.env.FRONTEND_URL || 'https://volunteer-track-two.vercel.app').split(',')[0].trim().replace(/\/$/, '')
const answer = (res, out, ok = 200) => (out.error ? res.status(out.status || 400).json({ error: out.error }) : res.status(ok).json(out))

router.get('/leave', ...admin, async (req, res) => {
  try { return res.json(await leaveFor(req.auth.sub)) } catch (error) {
    console.error('time off read failed:', error.message)
    return res.status(500).json({ error: 'Could not load time off.' })
  }
})

router.post('/leave', ...admin, async (req, res) => {
  try { return answer(res, await requestLeave(req.auth.sub, req.body, site()), 201) } catch (error) {
    console.error('time off request failed:', error.message)
    return res.status(500).json({ error: 'Could not send the request.' })
  }
})

router.post('/leave/:id/approve', ...admin, requireMainAdmin, async (req, res) => {
  try { return answer(res, await decideLeave(String(req.params.id), req.auth.sub, true)) } catch (error) {
    console.error('time off approve failed:', error.message)
    return res.status(500).json({ error: 'Could not approve it.' })
  }
})

router.post('/leave/:id/decline', ...admin, requireMainAdmin, async (req, res) => {
  try { return answer(res, await decideLeave(String(req.params.id), req.auth.sub, false, req.body?.note)) } catch (error) {
    console.error('time off decline failed:', error.message)
    return res.status(500).json({ error: 'Could not decline it.' })
  }
})

router.post('/leave/:id/cancel', ...admin, async (req, res) => {
  try { return answer(res, await cancelLeave(String(req.params.id), req.auth.sub)) } catch (error) {
    console.error('time off cancel failed:', error.message)
    return res.status(500).json({ error: 'Could not cancel it.' })
  }
})

export default router
