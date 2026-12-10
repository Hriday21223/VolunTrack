// Read receipts for the admin team chat. Pure, for tests.
// reads: [{ userId, name, readAt }] for everyone else in the room.

/** Who has and hasn't seen a message sent at createdAt. */
export function seenBy(createdAt, reads) {
  const at = new Date(createdAt).getTime()
  const seen = []
  const notYet = []
  for (const r of reads || []) {
    if (r.readAt && new Date(r.readAt).getTime() >= at) seen.push(r.name)
    else notYet.push(r.name)
  }
  return { seen, notYet, all: seen.length > 0 && notYet.length === 0 }
}

/** "A", "A and B", "A, B and C", "A, B, C and 4 others". */
export function nameList(names, max = 3) {
  if (names.length <= 1) return names[0] || ''
  if (names.length <= max) return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
  const rest = names.length - max
  return `${names.slice(0, max).join(', ')} and ${rest} other${rest === 1 ? '' : 's'}`
}

/** The line under my newest message. */
export function receiptLine(createdAt, reads, kind) {
  const { seen, all } = seenBy(createdAt, reads)
  if (kind === 'dm') return seen.length ? 'Seen' : 'Not seen yet'
  if (!seen.length) return 'Not seen yet'
  if (all && seen.length > 1) return 'Seen by everyone'
  return `Seen by ${nameList(seen)}`
}

/** The tooltip on each of my messages' ticks. */
export function receiptTitle(createdAt, reads, kind) {
  const { seen, notYet } = seenBy(createdAt, reads)
  if (kind === 'dm') return seen.length ? 'Seen' : 'Sent, not seen yet'
  const parts = []
  if (seen.length) parts.push(`Seen by ${seen.join(', ')}`)
  if (notYet.length) parts.push(`Not seen yet: ${notYet.join(', ')}`)
  return parts.join(' · ') || 'Sent'
}

/** "Casey is typing…", "Casey and Robin are typing…" (#1302). */
export function typingText(names) {
  if (!names?.length) return ''
  if (names.length > 3) return 'Several people are typing…'
  return `${nameList(names)} ${names.length === 1 ? 'is' : 'are'} typing…`
}
