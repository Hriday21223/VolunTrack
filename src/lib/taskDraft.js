// Draft autosave for My Tasks' "Post a task" form (#1796): what was typed is
// kept on this device (localStorage, per account) until it's posted or
// discarded, so closing the form or the tab loses nothing. The cover photo
// isn't kept (too big). Pure helpers, tested in tests/taskDraft.test.js.

export const DRAFT_PREFIX = 'voluntrack:task-draft:'
export const draftKey = (userId) => `${DRAFT_PREFIX}${userId || 'local'}`

// Fields that say someone actually started typing (the defaults don't).
const TYPED = ['title', 'description', 'location', 'date', 'time', 'phone', 'importantInfo', 'category', 'waiverText', 'meetingUrl']
export function draftHasContent(form) {
  if (!form || typeof form !== 'object') return false
  return TYPED.some((k) => typeof form[k] === 'string' && form[k].trim() !== '') || Array.isArray(form.shifts)
}

// The saved draft merged over the empty form, or null when there's none
// worth restoring. Only keys the empty form has are taken back.
export function readDraft(raw, empty) {
  if (!raw) return null
  let saved
  try { saved = JSON.parse(raw) } catch { return null }
  const form = saved?.form
  if (!form || typeof form !== 'object' || !draftHasContent(form)) return null
  const out = { ...empty }
  for (const k of Object.keys(empty)) if (k in form) out[k] = form[k]
  if ('shifts' in form) out.shifts = Array.isArray(form.shifts) ? form.shifts : null
  return { form: out, savedAt: typeof saved.savedAt === 'string' ? saved.savedAt : null }
}

export function writeDraft(form, now = new Date()) {
  return JSON.stringify({ form, savedAt: now.toISOString() })
}
