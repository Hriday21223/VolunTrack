// The activity description writer (#1459, /tools/activity-description): turns
// a student's own notes into Common App-style activity descriptions of at
// most 150 characters. A template, not an AI call: it only reorders, trims
// and shortens the words the student typed. Pure, so it's tested
// (tests/activityWriter.test.js). Nothing is stored or sent.

// Common App's limits, the same as LIMITS in collegeActivities.js (that file
// imports app modules, so the tests can't load it).
export const LIMITS = { position: 50, organization: 100, description: 150 }

// Cut to `max` characters on a word boundary where possible.
function clip(text, max) {
  const t = String(text || '').replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.–-]+$/, '')}…`
}

// Filler that costs characters and says nothing.
const FILLER = [
  [/\b(really|very|basically|actually|just)\s+/gi, ''],
  [/\ba lot of\b/gi, 'many'],
  [/\bhelped to\b/gi, 'helped'],
  [/\bin order to\b/gi, 'to'],
  [/\bwas responsible for\b/gi, 'led'],
  [/\bapproximately\b/gi, '~'],
  [/\bover\s+(\d[\d,]*)/gi, '$1+'],
]
// Shorter forms Common App readers expect, used only when it doesn't fit.
const SHORTER = [
  [/\s+and\s+/gi, ' & '],
  [/\bevery week\b/gi, 'weekly'],
  [/\bevery month\b/gi, 'monthly'],
  [/\bper week\b/gi, '/wk'],
  [/\bhundreds of\b/gi, '100s of'],
  [/\bthousands of\b/gi, '1000s of'],
]

const squash = (s) => String(s || '').replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim()

// One task as typed: "I sorted donations." → "sorted donations".
export function cleanItem(raw) {
  let s = squash(raw)
    .replace(/^[-•*\d.)\s]+/, '')
    .replace(/^(i|we)\s+/i, '')
    .replace(/[.;,!]+$/, '')
  for (const [re, to] of FILLER) s = s.replace(re, to)
  s = squash(s)
  if (!s) return ''
  // Keep acronyms (NHS, ESL), lower-case an ordinary first word.
  return /^[A-Z]{2,}/.test(s) ? s : s[0].toLowerCase() + s.slice(1)
}

// The notes may be one item per line or separated by commas / semicolons.
export function splitItems(text) {
  const raw = String(text || '')
  const parts = raw.includes('\n') ? raw.split(/\n+/) : raw.split(/[;,]+/)
  const seen = new Set()
  return parts.map(cleanItem).filter((s) => {
    const k = s.toLowerCase()
    if (!s || seen.has(k)) return false
    seen.add(k)
    return true
  })
}

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s)

function joinList(items) {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} & ${items[items.length - 1]}`
}

function shorten(s) {
  let t = s
  for (const [re, to] of SHORTER) t = t.replace(re, to)
  return squash(t)
}

// Build with as many tasks as fit, then the shorter forms, then clip.
function fit(build, items, max) {
  for (let n = items.length; n >= 1; n--) {
    const text = squash(build(items.slice(0, n)))
    if (text.length <= max) return text
  }
  for (let n = items.length; n >= 1; n--) {
    const text = shorten(build(items.slice(0, n)))
    if (text.length <= max) return text
  }
  return clip(shorten(build(items.slice(0, 1))), max)
}

/**
 * Up to three different drafts, each at most `max` (150) characters.
 * input: { tasks: text, impact: text, skills: text }
 */
export function draftDescriptions({ tasks = '', impact = '', skills = '' } = {}, max = LIMITS.description) {
  const items = splitItems(tasks)
  const result = cleanItem(impact)
  const learned = splitItems(skills).slice(0, 3)
  if (items.length === 0 && !result) return []

  const drafts = []
  const add = (text) => {
    const t = squash(text)
    if (t && t.length <= max && !drafts.includes(t)) drafts.push(t)
  }
  const list = items.length ? items : [result]
  const end = (s) => (/[.!?…]$/.test(s) ? s : `${s}.`)

  // 1. What you did, then what came of it.
  add(fit((xs) => end(cap(joinList(xs)) + (result && items.length ? `; ${result}` : '')), list, max))
  // 2. What came of it first.
  if (result && items.length) add(fit((xs) => end(`${cap(result)}: ${joinList(xs)}`), items, max))
  // 3. Short sentences, with what you learned.
  add(fit((xs) => end(xs.map(cap).join('. ')) + (learned.length ? ` Built ${joinList(learned)} skills.` : (result && items.length ? ` ${end(cap(result))}` : '')), list, max))
  return drafts
}

/** Position line: trimmed and cut to the form's 50 characters. */
export function fitPosition(text) {
  return clip(squash(text), LIMITS.position)
}
