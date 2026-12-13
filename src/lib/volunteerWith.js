// "Volunteer with me" (#1445). A student who is going to a volunteer task
// shares /with/<their invite code>/<task id>; a friend who opens it sees the
// student's first name and the task, and signs up for it. The invite code is
// the student's personal one from Invite a friend (#493), so a friend who
// makes an account through the link is credited to them too.
//
// The link is kept on the friend's device until they sign up for that task
// (or 30 days pass), so it survives making an account or signing in first.
import { isNativeApp } from '@/lib/platform.js'
import { cleanInviteCode } from '@/lib/invite.js'

const KEY = 'voluntrack:volunteer-with'
const TTL_MS = 30 * 24 * 60 * 60 * 1000
const TASK_RE = /^[A-Za-z0-9_-]{1,100}$/

// Links made in the phone app point at the public site, not its localhost.
const SITE = ((isNativeApp && import.meta.env.VITE_SITE_URL) || window.location.origin).replace(/\/$/, '')

export function cleanTaskId(raw) {
  const id = String(raw || '').trim()
  return TASK_RE.test(id) ? id : ''
}

export function volunteerWithUrl(code, taskId) {
  return `${SITE}/with/${encodeURIComponent(code)}/${encodeURIComponent(taskId)}`
}

// Where the friend signs up: the task on Opportunities, carrying the code.
export function volunteerWithPath(code, taskId) {
  return `/opportunities?task=${encodeURIComponent(taskId)}&with=${encodeURIComponent(code)}`
}

export function rememberVolunteerWith({ code, taskId, name = '', title = '' }) {
  const c = cleanInviteCode(code)
  const t = cleanTaskId(taskId)
  if (!c || !t) return
  try {
    localStorage.setItem(KEY, JSON.stringify({
      code: c, taskId: t, name: String(name).slice(0, 30), title: String(title).slice(0, 120), at: Date.now(),
    }))
  } catch { /* storage blocked */ }
}

export function readVolunteerWith() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (!saved || Date.now() - Number(saved.at || 0) > TTL_MS) return null
    const code = cleanInviteCode(saved.code)
    const taskId = cleanTaskId(saved.taskId)
    if (!code || !taskId) return null
    return { code, taskId, name: String(saved.name || ''), title: String(saved.title || '') }
  } catch {
    return null
  }
}

// Once they've signed up for that task (or dismissed it), forget it.
export function clearVolunteerWith(taskId) {
  try {
    if (taskId) {
      const saved = readVolunteerWith()
      if (saved && saved.taskId !== taskId) return
    }
    localStorage.removeItem(KEY)
  } catch { /* storage blocked */ }
}
