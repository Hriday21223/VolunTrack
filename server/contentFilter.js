// Objectionable-text filter for what people post to each other (#1649, App
// Store guideline 1.2): event group messages, volunteer tasks and organizer
// profiles. It refuses a post containing profanity, slurs, sexual words or
// "kill yourself"-style abuse, before anything is saved. Reports, blocking and
// admin review still catch what a word list can't.
//
// The lists are base64 so the slurs aren't spelled out in this public repo.
// Matching is per word (so "Scunthorpe", "class" or "cocktail" pass), after
// undoing common tricks: case, l33t letters, repeated letters ("fuuuck"),
// spaced letters ("f u c k") and punctuation inside a word ("f.u.c.k").

const decode = (s) => Buffer.from(s, 'base64').toString('utf8').split(',')
const WORDS = new Set(decode('ZnVjayxmdWssZmNrLHNoaXQsYml0Y2gsY3VudCxkaWNrLGNvY2sscHVzc3ksYXNzaG9sZSxiYXN0YXJkLHdob3JlLHNsdXQscG9ybixwb3JubyxudWRlcyxuaWdnZXIsbmlnZ2EsZmFnZ290LGZhZyxyZXRhcmQsa2lrZSxzcGljLGNoaW5rLHRyYW5ueSxyYXBlLHJhcGlzdCxkaWxkbyxqaXp6LGN1bSxtb3RoZXJmdWNrZXIsYnVsbHNoaXQsdHdhdCx3YW5rLHdhbmtlcixmdWNrZXIsZnVja2luLHNoaXR0eSxiaXRjaHk='))
const PHRASES = decode('a2lsbCB5b3Vyc2VsZixreXMsZ28gZGll')

const LEET = { '0': 'o', '1': 'i', '!': 'i', '3': 'e', '4': 'a', '@': 'a', '5': 's', '$': 's', '7': 't', '+': 't' }
const SUFFIXES = ['', 's', 'es', 'd', 'ing', 'ed']
const squeeze = (w) => w.replace(/(.)\1+/g, '$1')
const SQUEEZED = new Set([...WORDS].map(squeeze))

function normalize(text) {
  let s = String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  s = s.replace(/[0134@57$!+]/g, (c) => LEET[c] || c)
  // "f.u.c.k" / "f-u-c-k" → "fuck"
  s = s.replace(/\b(?:[a-z][.\-_*]){2,}[a-z]\b/g, (m) => m.replace(/[.\-_*]/g, ''))
  // "f u c k" → "fuck" (runs of single letters)
  s = s.replace(/\b(?:[a-z] ){2,}[a-z]\b/g, (m) => m.replace(/ /g, ''))
  return s
}

function badWord(word) {
  for (const suf of SUFFIXES) {
    if (suf && !word.endsWith(suf)) continue
    const stem = suf ? word.slice(0, -suf.length) : word
    if (!stem) continue
    if (WORDS.has(stem) || SQUEEZED.has(squeeze(stem))) return true
  }
  return false
}

/** True when the text has a word or phrase people shouldn't send each other. */
export function isObjectionable(text) {
  const s = normalize(text)
  const words = s.split(/[^a-z]+/).filter(Boolean)
  if (words.some(badWord)) return true
  const joined = ` ${words.join(' ')} `
  return PHRASES.some((p) => joined.includes(` ${p} `))
}

export const OBJECTIONABLE_MESSAGE = 'Please keep it kind: that has words we don\'t allow. Change it and try again.'
