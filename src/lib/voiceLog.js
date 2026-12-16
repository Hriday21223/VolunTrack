// "Say it to log it" (#1524): one sentence, spoken or typed, turned into the
// Log Hours form's fields. Plain pattern matching on the device: no AI
// service and nothing sent anywhere. English sentences only; anything it
// can't read is simply left for the student to fill in.

const NUMBER_WORDS = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20,
  thirty: 30, forty: 40, 'forty-five': 45, fifty: 50, sixty: 60, ninety: 90,
}
const NUM = '(\\d+(?:\\.\\d+)?|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty-five|forty|fifty|sixty|ninety)'
const toNumber = (s) => {
  const t = String(s).toLowerCase()
  return /^\d/.test(t) ? Number(t) : NUMBER_WORDS[t]
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
const monthIndex = (s) => MONTHS.findIndex((m) => m.startsWith(s.toLowerCase().slice(0, 3)))

// Words that point to a category, checked in this order. Each category must
// also be one the student's school allows, or it's left alone.
const CATEGORY_WORDS = [
  ['Animal Welfare', /\b(animals?|dogs?|cats?|pets?|puppies|kittens|shelter animals|humane|horses?|wildlife|zoo)\b/],
  ['Environmental', /\b(parks?|clean ?ups?|cleaning up|litter|trash|trees?|planting|garden(?:ing)?|recycl\w*|beach|river|trail|nature|compost)\b/],
  ['Education & Tutoring', /\b(tutor\w*|teach\w*|homework|reading to|library|lessons?|mentor\w*|school supplies|math|literacy|class(?:room)?)\b/],
  ['Health & Wellness', /\b(hospital|clinic|nursing home|senior(?:s| center| home)|blood drive|health|patients?|red cross|care home|elderly)\b/],
  ['Disaster Relief', /\b(disaster|hurricane|flood|tornado|wildfire|relief|emergency)\b/],
  ['Sports & Coaching', /\b(coach\w*|referee\w*|sports?|soccer|basketball|baseball|football|tennis|swim\w*|little league|practice)\b/],
  ['Arts & Culture', /\b(museum|art|arts|paint\w*|mural|theat(?:er|re)|music|concert|choir|band|crafts?)\b/],
  ['Religious & Faith', /\b(church|temple|mosque|synagogue|gurdwara|parish|faith|youth group|ministry)\b/],
  ['Political & Advocacy', /\b(campaign\w*|voter|voting|election|petition|advocacy|rally)\b/],
  ['Community Service', /\b(food (?:bank|pantry|drive)|soup kitchen|meals?|sorting|donations?|clothing|coat drive|toy drive|homeless|shelter|community|neighbou?r\w*|packing)\b/],
]

// A word ending in -ing that is part of a name, not the start of what they did.
const ING_NOUNS = new Set(['building', 'spring', 'king', 'ring', 'wing', 'thing', 'morning', 'evening', 'boring', 'housing', 'clothing', 'learning', 'reading', 'nursing', 'living', 'giving', 'training', 'sterling', 'wellbeing', 'being'])

const pad = (n) => String(n).padStart(2, '0')
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const fromIso = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }

// "9", "9:30", "9 am", "9:30 p.m.", "noon", "midnight" → minutes past midnight,
// with whether the meridiem was said.
const TIME = '(noon|midnight|\\d{1,2}(?::\\d{2})?\\s*(?:a\\.?\\s?m\\.?|p\\.?\\s?m\\.?)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:\\s*o\'?clock)?'
function readTime(raw) {
  const t = raw.toLowerCase().replace(/o'?clock/, '').trim()
  if (t === 'noon') return { minutes: 12 * 60, sure: true }
  if (t === 'midnight') return { minutes: 0, sure: true }
  const m = t.match(/^(\d{1,2}|[a-z]+)(?::(\d{2}))?\s*(a\.?\s?m\.?|p\.?\s?m\.?)?$/)
  if (!m) return null
  let h = /^\d/.test(m[1]) ? Number(m[1]) : NUMBER_WORDS[m[1]]
  const min = m[2] ? Number(m[2]) : 0
  if (h == null || h > 23 || min > 59) return null
  const mer = m[3] ? (m[3][0] === 'p' ? 'pm' : 'am') : null
  if (mer === 'pm' && h < 12) h += 12
  if (mer === 'am' && h === 12) h = 0
  return { minutes: h * 60 + min, sure: Boolean(mer) || h > 12 || h === 0 }
}
// No am/pm said: volunteering mostly happens between 7 am and 7 pm.
const guessHalf = (minutes) => (minutes < 7 * 60 ? minutes + 12 * 60 : minutes)
const clock = (minutes) => { const m = ((minutes % 1440) + 1440) % 1440; return `${pad(Math.floor(m / 60))}:${pad(m % 60)}` }

function cut(text, match) {
  return (text.slice(0, match.index) + ' ' + text.slice(match.index + match[0].length)).replace(/\s+/g, ' ')
}

function titleIfLower(s) {
  if (s !== s.toLowerCase()) return s
  return s.replace(/\b([a-z])/g, (c) => c.toUpperCase()).replace(/\b(And|Of|For|The|At|In|On)\b/g, (w, _x, i) => (i === 0 ? w : w.toLowerCase()))
}

/**
 * Read one sentence about volunteering.
 * @param {string} sentence what the student said or typed
 * @param {{ today: string, categories?: string[] }} opts today as yyyy-MM-dd
 * @returns {{ activity?, category?, date?, startTime?, endTime?, hours?, orgName?, found: string[] }}
 */
export function parseSpokenEntry(sentence, { today, categories = [] } = {}) {
  const out = { found: [] }
  let text = ` ${String(sentence || '').replace(/[“”"]/g, '').replace(/\s+/g, ' ').trim()} `
  if (!text.trim()) return out
  const lower = () => text.toLowerCase()
  const now = fromIso(today || iso(new Date()))

  // Times: "from 9 to noon", "9:30 am - 12 pm", then a lone "at 3 pm".
  let start = null
  let end = null
  let m = lower().match(new RegExp(`\\b(?:from\\s+|between\\s+)?${TIME}\\s*(?:to|until|till|through|-|–|and)\\s*${TIME}(?!\\s*(?:hours?|hrs?|minutes?|mins?|days?|people|kids|dogs)\\b)`))
  if (m && (/\d|noon|midnight/.test(m[1]) || /from|between/.test(m[0]))) {
    const a = readTime(m[1])
    const b = readTime(m[2])
    if (a && b) {
      let s = a.minutes
      let e = b.minutes
      if (!b.sure) e = guessHalf(e)
      if (!a.sure) {
        s = guessHalf(s)
        if (s >= e && s - 12 * 60 >= 0 && s - 12 * 60 < e) s -= 12 * 60
        if (s >= e && e + 12 * 60 < 24 * 60 && !b.sure) e += 12 * 60
      }
      start = s
      end = e
      text = cut(text, { index: m.index, 0: m[0] })
    }
  }
  if (start == null) {
    m = lower().match(new RegExp(`\\b(?:at|starting at|from)\\s+(noon|\\d{1,2}(?::\\d{2})?\\s*(?:a\\.?\\s?m\\.?|p\\.?\\s?m\\.?)?)(?:\\s*o'?clock)?(?![\\w])`))
    if (m) {
      const a = readTime(m[1])
      if (a) { start = a.sure ? a.minutes : guessHalf(a.minutes); text = cut(text, m) }
    }
  }

  // How long: "half an hour", "2 and a half hours", "an hour and a half",
  // "3 hours 30 minutes", "90 minutes".
  let hours = null
  m = lower().match(/\b(?:for\s+)?half an? hour\b/)
  if (m) { hours = 0.5; text = cut(text, m) }
  if (hours == null) {
    m = lower().match(new RegExp(`\\b(?:for\\s+)?(?:about\\s+|around\\s+)?${NUM}(\\s+and\\s+a\\s+half)?\\s*(?:hours?|hrs?|h)\\b(\\s+and\\s+a\\s+half)?(?:\\s*(?:and\\s+)?${NUM}\\s*(?:minutes?|mins?))?`))
    if (m) {
      hours = toNumber(m[1]) + (m[2] || m[3] ? 0.5 : 0) + (m[4] ? toNumber(m[4]) / 60 : 0)
      text = cut(text, m)
    }
  }
  if (hours == null) {
    m = lower().match(new RegExp(`\\b(?:for\\s+)?(?:about\\s+|around\\s+)?${NUM}\\s*(?:minutes?|mins?)\\b`))
    if (m) { hours = toNumber(m[1]) / 60; text = cut(text, m) }
  }
  if (hours != null && !(hours > 0 && hours <= 24)) hours = null

  // When: today, yesterday, (last) Saturday, 3 days ago, December 12, 12/12.
  let date = null
  if ((m = lower().match(/\b(?:earlier\s+)?(?:today|this (?:morning|afternoon|evening)|tonight)\b/))) {
    date = now; text = cut(text, m)
  } else if ((m = lower().match(/\b(?:yesterday|last night)\b/))) {
    date = addDays(now, -1); text = cut(text, m)
  } else if ((m = lower().match(new RegExp(`\\b${NUM}\\s+days?\\s+ago\\b`)))) {
    date = addDays(now, -toNumber(m[1])); text = cut(text, m)
  } else if ((m = lower().match(/\b(?:on\s+)?(last|this past|past)?\s*(sunday|monday|tuesday|wednesday|thursday|friday|saturday)(?:\s+(?:morning|afternoon|evening|night))?\b/))) {
    const want = WEEKDAYS.indexOf(m[2])
    let back = (now.getDay() - want + 7) % 7
    if (back === 0 && m[1]) back = 7
    date = addDays(now, -back); text = cut(text, m)
  } else if ((m = lower().match(new RegExp(`\\b(?:on\\s+)?(?:(?:${MONTH_RE}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?)|(?:(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+of\\s+${MONTH_RE}))(?:,?\\s+(20\\d\\d))?\\b`)))) {
    const month = monthIndex(m[1] || m[4])
    const day = Number(m[2] || m[3])
    let year = m[5] ? Number(m[5]) : now.getFullYear()
    let d = new Date(year, month, day)
    if (!m[5] && d > now) d = new Date(year - 1, month, day)
    if (d.getMonth() === month) { date = d; text = cut(text, m) }
  } else if ((m = lower().match(/\b(?:on\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/))) {
    const month = Number(m[1]) - 1
    const day = Number(m[2])
    let year = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : now.getFullYear()
    let d = new Date(year, month, day)
    if (!m[3] && d > now) d = new Date(year - 1, month, day)
    if (month >= 0 && month < 12 && d.getMonth() === month) { date = d; text = cut(text, m) }
  }
  if (date) { out.date = iso(date); out.found.push('date') }

  // Times and length together.
  if (start != null && end != null) {
    out.startTime = clock(start)
    out.endTime = clock(end)
    out.found.push('times')
  } else if (start != null) {
    out.startTime = clock(start)
    out.found.push('times')
    if (hours != null) out.endTime = clock(start + Math.round(hours * 60))
  }
  if (hours != null && !(start != null && end != null)) { out.hours = Math.round(hours * 100) / 100; out.found.push('hours') }

  // Where: "at the food bank", "for Habitat for Humanity".
  const stops = '(?=\\s+(?:on|from|to|for|and|with|by|in|after|before|during|since|where|because|then|so)\\b|[,.!?;]|\\s*$)'
  m = text.match(new RegExp(`\\b(?:at|for)\\s+(?:the\\s+)?((?:[A-Za-z0-9'&.-]+)(?:\\s+(?!(?:on|from|to|for|and|with|by|in|after|before|during|since|where|because|then|so)\\b)[A-Za-z0-9'&.-]+){0,6}?)${stops}`, 'i'))
  if (m && !/^(?:my|me|him|her|them|us|it|a|an|some|free|fun|home|least|first|once|all|work|school)$/i.test(m[1].split(' ')[0])) {
    // Stop before the first word that starts what they did ("…shelter walking dogs").
    const words = m[1].split(' ')
    const cutAt = words.findIndex((w, i) => i > 0 && /ing$/i.test(w) && !ING_NOUNS.has(w.toLowerCase()))
    const kept = cutAt > 0 ? words.slice(0, cutAt) : words
    let tail = cutAt > 0 ? '' : text.slice(m.index + m[0].length)
    let joined = ''
    // A capitalised name can carry "for"/"and" ("Habitat for Humanity").
    const more = cutAt < 0 && /^[A-Z]/.test(kept[0]) && tail.match(/^\s+(for|and|&)\s+([A-Z][\w'&.-]*(?:\s+[A-Z][\w'&.-]*)*)/)
    if (more) { joined = ` ${more[1]} ${more[2]}`; tail = tail.slice(more[0].length) }
    const org = (kept.join(' ') + joined).replace(/[.'-]+$/, '').trim()
    if (org && org.length <= 80) {
      out.orgName = titleIfLower(org)
      out.found.push('place')
      text = text.slice(0, m.index) + ' ' + (cutAt > 0 ? words.slice(cutAt).join(' ') + ' ' + text.slice(m.index + m[0].length) : tail)
    }
  }

  // What: whatever is left, without "I volunteered", "I spent" and the like.
  let activity = text.replace(/\s+/g, ' ').trim()
    .replace(/^[,.;:!? -]+|[,.;:!? -]+$/g, '')
  for (let i = 0; i < 4; i += 1) {
    activity = activity
      .replace(/^(?:so|ok|okay|um|uh|well|today|then|and)\b[\s,]*/i, '')
      .replace(/^(?:i|we)(?:'ve|'m| have| had| was| were| am| did| just)?\s+/i, '')
      .replace(/^(?:just|also|have|had|was|were|went|been)\s+/i, '')
      .replace(/^(?:volunteered|volunteering|volunteer|spent|did|done|worked|working)(?:\s+(?:by|to|as|in|on|some|time|my time))?\b\s*/i, '')
      .replace(/^(?:for|on|to|the|some|time)\s+/i, '')
      .replace(/\s+(?:and|for|on|to|the|with|by|in|at)$/i, '')
      .trim()
  }
  activity = activity.replace(/\s+([,.!?])/g, '$1').replace(/[,.;:!? -]+$/g, '')
  if (activity && activity.length >= 3 && !/^(?:volunteer\w*|work|time|hours?|stuff|things?)$/i.test(activity)) {
    out.activity = (activity[0].toUpperCase() + activity.slice(1)).slice(0, 120)
    out.found.push('activity')
  } else if (out.orgName) {
    out.activity = `Volunteering at ${out.orgName}`
    out.found.push('activity')
  }

  // Category from the words used.
  const all = String(sentence).toLowerCase()
  for (const [cat, re] of CATEGORY_WORDS) {
    if (re.test(all) && (categories.length === 0 || categories.includes(cat))) {
      out.category = cat
      out.found.push('category')
      break
    }
  }
  return out
}

// End time from a start time and a number of hours, for when they said how
// long but not when (they pick the start; the end fills itself).
export function endFromStart(startTime, hours) {
  if (!/^\d{2}:\d{2}$/.test(startTime || '') || !(hours > 0)) return ''
  const [h, mi] = startTime.split(':').map(Number)
  return clock(h * 60 + mi + Math.round(hours * 60))
}

// The browser's speech recognition, if it has one. Chrome sends the audio to
// Google and Safari to Apple to be turned into text; we only get the text.
export function speechRecognitionClass() {
  if (typeof window === 'undefined') return null
  return window.SpeechRecognition || window.webkitSpeechRecognition || null
}
