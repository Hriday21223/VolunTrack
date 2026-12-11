import { tr } from '@/lib/i18n.js'

// What Log Hours says under the proof-link box (#955, #1354), from the school's
// log rules: share with anyone who has the link (the default), or only with
// people at the school, plus an optional school account and the school's own
// note. Returns the lines to show, in order. The note is the school's words
// and isn't translated.
export function proofLinkHint(rules = {}) {
  const lines = []
  if (rules.proofLinkSharing === 'school') {
    const group = String(rules.proofLinkGroup || '').trim()
    lines.push(group
      ? tr('From Google Drive, OneDrive, Dropbox, iCloud or Box. In Share, set General access to “{group}” so only people at your school can open it. Your school opens it while signed in to their school account.', { group })
      : tr('From Google Drive, OneDrive, Dropbox, iCloud or Box. In Share, set General access to your school’s name (not “Restricted”) so only people at your school can open it. Your school opens it while signed in to their school account.'))
  } else {
    lines.push(tr('From Google Drive, OneDrive, Dropbox, iCloud or Box. In Share, set General access to “Anyone with the link” so it says “Anyone on the internet with the link can view”. Otherwise your school can’t open it.'))
  }
  const domain = String(rules.proofLinkDomain || '').trim()
  if (domain) lines.push(tr('Use a file in your school account (your @{domain} email), not a personal one.', { domain }))
  const note = String(rules.proofLinkNote || '').trim()
  if (note) lines.push(note)
  return lines
}
