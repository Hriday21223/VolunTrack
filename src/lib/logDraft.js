// An unfinished Log Hours entry, kept on this device while the student types
// (#1795), so a closed tab, a dead battery or a phone call doesn't lose it.
// Only the typed fields are kept: never the proof file (too big for
// localStorage), signatures or anything about verification.

export const DRAFT_KEY = 'voluntrack:log-draft'
export const DRAFT_DAYS = 30

const KEPT = [
  'activity', 'taskId', 'category', 'date', 'startTime', 'endTime', 'location', 'latitude', 'longitude',
  'notes', 'reflection', 'skills', 'impact', 'orgName', 'orgAddress', 'orgPhone', 'supervisorName',
  'supervisorEmail', 'proofLink', 'customFields',
]
// Typing any of these makes the form worth keeping (the date and category
// are filled in from the start, so they don't count).
const TYPED = ['activity', 'startTime', 'endTime', 'location', 'notes', 'reflection', 'orgName', 'supervisorName', 'supervisorEmail', 'proofLink']

export function draftWorthKeeping(form) {
  if (!form) return false
  return TYPED.some((k) => typeof form[k] === 'string' && form[k].trim() !== '')
}

export function draftFields(form) {
  const out = {}
  for (const k of KEPT) if (form?.[k] !== undefined) out[k] = form[k]
  return out
}

// A stored draft, or null when there's none, it's broken, or it's older than
// DRAFT_DAYS.
export function parseDraft(raw, now = Date.now()) {
  try {
    const d = JSON.parse(raw)
    if (!d || typeof d !== 'object' || !d.form || !draftWorthKeeping(d.form)) return null
    const at = Date.parse(d.savedAt)
    if (!Number.isFinite(at) || now - at > DRAFT_DAYS * 86_400_000) return null
    return { form: draftFields(d.form), savedAt: d.savedAt }
  } catch {
    return null
  }
}

const store = () => { try { return globalThis.localStorage || null } catch { return null } }

export function readDraft(now = Date.now()) {
  const s = store()
  return s ? parseDraft(s.getItem(DRAFT_KEY), now) : null
}

// Saves the form, or clears the draft when nothing has been typed.
export function saveDraft(form, now = new Date()) {
  const s = store()
  if (!s) return
  try {
    if (draftWorthKeeping(form)) s.setItem(DRAFT_KEY, JSON.stringify({ form: draftFields(form), savedAt: now.toISOString() }))
    else s.removeItem(DRAFT_KEY)
  } catch { /* full or blocked: the draft just isn't kept */ }
}

export function clearDraft() {
  try { store()?.removeItem(DRAFT_KEY) } catch { /* nothing to clear */ }
}
