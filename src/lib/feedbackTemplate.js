// Public title and summary for a bug report or feature request (#1065),
// written from a template by reading the message: not an AI call, like
// inboxDraft.js. Used by the Approve form in Admin → Bugs & requests; the
// admin edits it before approving, since it goes on the public /status page
// and a public GitHub issue. Nothing that looks like contact details is kept.

// Where in the app, first match wins (more specific first).
const AREAS = [
  [/\bscan(ning)?\b|paper log/i, 'Scan a paper log'],
  [/\bmap\b/i, 'The map'],
  [/log(ging)? (my )?hours|log hours|add(ing)? hours|\bentry\b|\bentries\b/i, 'Log Hours'],
  [/sign(ing)?[ -]?in|log(ging)?[ -]?in\b|password|two[- ]step|2fa|passkey|verification code/i, 'Sign-in'],
  [/sign(ing)?[ -]?up|register|create (an )?account/i, 'Sign-up'],
  [/calendar/i, 'The calendar'],
  [/\bpdf\b|report|certificate|transcript|download/i, 'Reports and downloads'],
  [/opportunit|\bevents?\b|\btasks?\b|my tasks/i, 'Opportunities and events'],
  [/notification|\bbell\b|reminder/i, 'Notifications'],
  [/\bemails?\b/i, 'Emails'],
  [/setting/i, 'Settings'],
  [/dashboard/i, 'The dashboard'],
  [/home ?page|landing page|front page/i, 'The home page'],
  [/contact (page|form)/i, 'The Contact page'],
  [/parent|family/i, 'The family dashboard'],
  [/school|adviser|advisor|club/i, 'The school dashboard'],
  [/badge|achievement|streak/i, 'Badges'],
  [/language|translat|spanish|español/i, 'Translations'],
  [/dark mode|light mode|theme|colou?r/i, 'The look of the app'],
  [/\bwidget\b/i, 'The home-screen widget'],
  [/\bapp\b/i, 'The app'],
]

const DEVICES = [
  [/\biphone\b|\bios\b/i, 'iPhone'],
  [/\bipad\b/i, 'iPad'],
  [/android/i, 'Android'],
  [/safari/i, 'Safari'],
  [/firefox/i, 'Firefox'],
  [/\bedge\b/i, 'Edge'],
  [/chrome(?!book)/i, 'Chrome'],
  [/chromebook/i, 'Chromebook'],
  [/\bmac\b|macbook|macos/i, 'Mac'],
  [/windows/i, 'Windows'],
]

// What goes wrong, first match wins.
const SYMPTOMS = [
  [/crash|closes (by )?itself|force clos/i, 'crashes'],
  [/(won'?t|doesn'?t|does not|not|isn'?t|never) (load|show|open|appear)|blank|grey|gray|white screen|stuck|spinn|loading forever/i, "doesn't load"],
  [/(won'?t|doesn'?t|does not|can'?t|cannot|unable to) (save|submit|send)/i, "doesn't save"],
  [/(can'?t|cannot|unable to|won'?t let me) (sign|log) ?in/i, "won't let people sign in"],
  [/\berror\b|went wrong|500|404/i, 'shows an error'],
  [/slow|lag|takes (a long|forever)/i, 'is slow'],
  [/wrong|incorrect|doesn'?t add up|miscount|missing hours|hours (are|were) off/i, 'shows the wrong numbers'],
  [/disappear|gone|deleted|lost/i, 'loses information'],
  [/button|click|tap|press/i, "has a button that doesn't work"],
  [/overlap|cut off|layout|too small|too big|off ?screen/i, 'looks broken'],
]

// How people ask for a feature; the capture is the idea itself.
const ASKS = [
  /(?:can|could|would) you (?:please |pls |plz )?(?:add|make|let|have|build|put)\s+(.+)/i,
  /(?:please|pls|plz) (?:add|make|let|build|put)\s+(.+)/i,
  /it would be (?:nice|great|cool|good|helpful|awesome) (?:if|to)\s+(.+)/i,
  /i (?:wish|want|would like|'d like|'d love|would love)\s+(?:there (?:was|were) |to |it )?(.+)/i,
  /(?:an? )?(?:option|way|ability|setting|button) to\s+(.+)/i,
  /(?:add|need)\s+(?:an? |the )?(.+)/i,
]

const GREETING = /^\s*(hi|hello|hey|yo|dear [\w ]+|good (morning|afternoon|evening))\b[\s,!.:-]*(there|team|voluntrack|guys|all)?[\s,!.:-]*/i
const SIGNOFF = /\b(thanks?( you)?|thx|ty|pls fix|please fix|plz fix|best|regards|sincerely|cheers)\b[\s\S]*$/i

// Removes emails, links and phone numbers.
export function scrubPublicText(text, max = 1000) {
  return String(text || '')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '')
    .replace(/https?:\/\/\S+|www\.\S+/g, '')
    .replace(/\+?\(?\d[\d\s().-]{7,}\d/g, '')
    .replace(/\b(my name is|i am|i'm|this is)\s+[A-Z][a-z]+(\s+[A-Z][a-z]+)?/g, '')
    .replace(/\s+([,.!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

function cleanMessage(message) {
  return scrubPublicText(String(message || '').replace(GREETING, '').replace(SIGNOFF, ''), 2000)
}

function firstSentence(text) {
  const s = (text.split(/(?<=[.!?])\s+|\n/).find((x) => x.trim().length > 3) || text).trim()
  return s.replace(/[.!?\s]+$/, '')
}

function capitalize(s) {
  return s ? s[0].toUpperCase() + s.slice(1) : s
}

function clip(s, max) {
  if (s.length <= max) return s
  const cut = s.slice(0, max - 1)
  return `${cut.slice(0, cut.lastIndexOf(' ') > max / 2 ? cut.lastIndexOf(' ') : cut.length)}…`
}

// An area as it reads mid-sentence: "the map", "badges", but "Log Hours".
function inSentence(area) {
  if (!area) return 'the app'
  if (/^The /.test(area)) return area.replace(/^The /, 'the ')
  if (/^(Log Hours|Sign-in|Sign-up|Scan a paper log|Settings)$/.test(area)) return area
  return area[0].toLowerCase() + area.slice(1)
}

function find(list, text) {
  return list.find(([re]) => re.test(text))?.[1] || null
}

function devicesIn(text) {
  const found = []
  for (const [re, name] of DEVICES) if (re.test(text) && !found.includes(name)) found.push(name)
  return found.slice(0, 2)
}

// { title, summary } for the Approve form. `kind` is 'bug' or 'feature'.
export function feedbackTemplate({ kind, message }) {
  const text = cleanMessage(message)
  const area = find(AREAS, text)
  const devices = devicesIn(text)
  const on = devices.length ? ` on ${devices.join(' and ')}` : ''

  if (kind === 'bug') {
    const symptom = find(SYMPTOMS, text)
    if (symptom === "won't let people sign in") {
      return {
        title: clip(`People can't sign in${on}`, 100),
        summary: `Someone reported that they can't sign in${on}. We're checking it and will mark it fixed here when it's done.`,
      }
    }
    if (area && symptom) {
      return {
        title: clip(`${area} ${symptom}${on}`, 100),
        summary: `Someone reported that ${inSentence(area)} ${symptom}${on}. We're checking it and will mark it fixed here when it's done.`,
      }
    }
    const first = firstSentence(text)
    const usable = first.split(/\s+/).length >= 3
    return {
      title: clip(area ? `${area} isn't working as expected${on}` : usable ? `${capitalize(first)}${on}` : `A problem reported in the app${on}`, 100),
      summary: `Someone reported a problem with ${inSentence(area)}${on}. We're checking it and will mark it fixed here when it's done.`,
    }
  }

  // Feature request.
  let idea = null
  for (const re of ASKS) {
    const m = re.exec(text)
    if (m && m[1] && m[1].trim().length > 2) { idea = firstSentence(m[1]); break }
  }
  if (idea) {
    idea = idea.replace(/^(a|an|the)\s+/i, '').replace(/\s+(to|for) the app$/i, '')
    // "a way to share my portfolio" → "share my portfolio" (then "let people …")
    const wayTo = /^(?:way|option|ability|setting|button|place|spot) to (.+)$/i.exec(idea)
    if (wayTo) idea = `people could ${wayTo[1]}`
    // "parents could see the calendar" → "let parents see the calendar"
    const who = /^(\w+(?: \w+)?) (?:could|can|would be able to|were able to|be able to) (.+)$/i.exec(idea)
    // Already starts with a verb ("see my hours on the map") → no "add".
    const person = who && /^(i|we|me|us|you|they|students?|users?)$/i.test(who[1]) ? 'people' : who?.[1]
    const action0 = who ? `let ${person} ${who[2]}` : /^(see|show|let|make|change|export|share|print|sort|filter|turn|choose|pick|log|send|get|edit|delete|remove|use|have|keep)\b/i.test(idea) ? idea : `add ${idea}`
    // Written for everyone, not the one sender: "my hours" → "their hours".
    const action = action0.replace(/\b(my|our)\b/gi, 'their').replace(/\b(me|us)\b/gi, 'them')
    return {
      title: clip(capitalize(action), 100),
      summary: `A request to ${action}. We'll update it here as it moves along.`,
    }
  }
  const first = clip(firstSentence(text), 80)
  return {
    title: first ? capitalize(first) : `An idea for ${inSentence(area)}`,
    summary: `A feature idea for ${inSentence(area)}. We'll update it here as it moves along.`,
  }
}
