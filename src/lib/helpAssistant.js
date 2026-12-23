// The help assistant's search (#1122). Not an AI call and nothing leaves the
// device: it ranks the FAQ (src/lib/faqItems.js, in the app's language) by
// the words in a question. Words in an answer's question count more than
// words in its body, rare words count more than common ones (IDF), English
// words are trimmed to a rough stem, and a few everyday words are mapped to
// the words the FAQ uses. Chinese and Japanese have no spaces, so they are
// split into pairs of characters.

const STOP = new Set(('a an and are as at be but by can could do does did for from had has have how i if in into is it its me my of on or our so than that the their them then there these they this to too us was we were what when where which who why will with would you your am im ive dont cant i\'m i\'ve don\'t can\'t ' +
  'want need please help get got use using make way thing something anything').split(/\s+/))

// Everyday words → words the FAQ uses. Keys and values are stems.
const SYNONYMS = {
  login: ['sign'], logon: ['sign'], signin: ['sign'], log: ['log', 'hour'], password: ['password', 'sign'], pass: ['password'],
  hr: ['hour'], time: ['hour'], record: ['log'], add: ['log'], enter: ['log'], track: ['log', 'hour'],
  kid: ['child'], son: ['child'], daughter: ['child'], mom: ['parent'], dad: ['parent'], guardian: ['parent'], family: ['parent', 'family'],
  teacher: ['adviser', 'school'], advisor: ['adviser'], counselor: ['adviser', 'school'], principal: ['school'],
  delete: ['delete', 'remove'], remove: ['remove', 'delete'], erase: ['delete'], undo: ['delete', 'undo'],
  boss: ['supervisor'], manager: ['supervisor'], verify: ['supervisor', 'approve', 'verif'], confirm: ['approve', 'confirm'], signature: ['sign'], sign: ['sign'],
  phone: ['mobile', 'app'], iphone: ['app', 'mobile'], android: ['app', 'mobile'], download: ['download', 'pdf'],
  pdf: ['pdf', 'report'], print: ['pdf', 'print'], export: ['export', 'csv', 'pdf'], spreadsheet: ['csv'],
  cost: ['price', 'free'], price: ['price', 'cost', 'free'], pay: ['price', 'invoice', 'pay'], money: ['price'], free: ['free', 'price'],
  event: ['task', 'event'], opportunity: ['task', 'opportunit'], volunteer: ['volunteer', 'task'], shift: ['shift'],
  private: ['private', 'privacy'], safe: ['private', 'secure'], data: ['data', 'private'],
  college: ['college', 'application'], resume: ['portfolio', 'college'], language: ['language'], spanish: ['language', 'español'],
  badge: ['badge'], goal: ['goal'], streak: ['streak'], bug: ['bug'], broken: ['bug'],
  code: ['code', 'join'], charge: ['price'], expensive: ['price'], plan: ['plan', 'price'],
  approve: ['approve', 'supervisor', 'verif'], signed: ['sign', 'supervisor'], forgot: ['password', 'reset'], forget: ['password', 'reset'],
  // Newcomer questions (#1182).
  voluntrack: ['app'], permission: ['parent', '13', 'consent'], consent: ['parent', '13'],
  '8': ['13'], '9': ['13'], '10': ['13'], '11': ['13'], '12': ['13'], young: ['13'], age: ['13', 'age'],
  stop: ['turn', 'off'], unsubscribe: ['turn', 'off', 'email'], spam: ['email'],
  switch: ['mov', 'new', 'school'], transf: ['mov', 'new', 'school'],
  pvsa: ['president', 'award'], support: ['contact', 'help'], help: ['contact'],
  offline: ['internet', 'offline'], internet: ['internet', 'offline'], wifi: ['internet'],
  co: ['more', 'one', 'person', 'manage'], attendance: ['attendance', 'present', 'check'],
  info: ['data', 'private'], information: ['data', 'private'], secure: ['private', 'secure'],
  // The role is called Task Maker everywhere now (#1772); people still type the old words.
  organiz: ['task', 'mak'], organis: ['task', 'mak'], host: ['task', 'mak'], // stemmed, as tokens() gives them
}

// Who an answer is written for, from the words in its question (#1123).
// Answers for another kind of account are ranked lower unless the question
// itself is about them, so a student asking about their supervisor gets the
// student answer before the adviser one.
const AUDIENCE_WORDS = {
  school: /\b(advisers?|school account|as a school|co-?admins?|counselors?|principal|roster|whole class|our school|club assignments|partner nonprofits|district website|seniors)\b/i,
  organizer: /\b(task makers?|my volunteers|let volunteers|my tasks|organizer ask|run the same task|thank my volunteers|supervise many)\b/i,
  // Student-only wording, so "approve hours" from a school finds the adviser answer (#1182).
  student: /\b(get my hours approved|sign up as a student)\b/i,
  parent: /\bmy (young )?(child|kid|son|daughter)(ren|s|'s|s')?(?![a-z])/i,
}
export function audienceOf(question) {
  for (const [who, re] of Object.entries(AUDIENCE_WORDS)) if (re.test(question)) return who
  return null
}
// The viewer's account → the audience they are. Visitors and students read
// as students.
const VIEWER = { school: 'school', school_staff: 'school', org: 'school', admin: 'school', volunteer: 'organizer', parent: 'parent' }

const GREETINGS = new Set(['hi', 'hello', 'hey', 'hola', 'bonjour', 'olá', 'ola', 'xin', 'chào', 'chao', 'привет', 'नमस्ते', 'مرحبا', 'নমস্কার', 'こんにちは', '你好'])
const THANKS = new Set(['thanks', 'thank', 'thx', 'ty', 'gracias', 'merci', 'obrigado', 'obrigada', 'спасибо', 'धन्यवाद', 'شكرا', 'ধন্যবাদ', 'ありがとう', '谢谢', 'cảm', 'cam'])

const CJK = /[぀-ヿ㐀-鿿豈-﫿]/

function stem(w) {
  if (!/^[a-z]+$/.test(w) || w.length <= 4) return w
  for (const end of ['ations', 'ation', 'ings', 'ing', 'ies', 'ied', 'ers', 'er', 'es', 'ed', 'ly', 's']) {
    if (w.endsWith(end) && w.length - end.length >= 3) return end === 'ies' || end === 'ied' ? `${w.slice(0, -3)}y` : w.slice(0, -end.length)
  }
  return w
}

// Words of a text, lower-case, accents off for Latin letters, stopwords out,
// stemmed; Chinese/Japanese runs become character pairs.
export function tokens(text) {
  const clean = String(text || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC')
  const out = []
  for (const raw of clean.match(/[\p{L}\p{N}\p{M}']+/gu) || []) {
    const word = raw.replace(/'/g, '')
    if (!word) continue
    if (CJK.test(word)) {
      const chars = [...word]
      if (chars.length === 1) out.push(word)
      for (let i = 0; i < chars.length - 1; i += 1) out.push(chars[i] + chars[i + 1])
      continue
    }
    if (STOP.has(word) || STOP.has(raw)) continue
    out.push(stem(word))
  }
  return out
}

// One-time index of the FAQ: each item's question and answer words, and how
// many items each word appears in.
export function buildIndex(items) {
  const docs = items.map((item) => ({ item, q: new Set(tokens(item.q)), a: new Set(tokens(item.a)), audience: audienceOf(item.q) }))
  const df = new Map()
  for (const d of docs) for (const t of new Set([...d.q, ...d.a])) df.set(t, (df.get(t) || 0) + 1)
  return { docs, df, n: docs.length }
}

function expand(words) {
  const out = new Map()
  for (const w of words) {
    out.set(w, Math.max(out.get(w) || 0, 1))
    for (const s of SYNONYMS[w] || []) if (!out.has(s)) out.set(s, 0.6)
  }
  return out
}

// How a word in the question matches a set of FAQ words: the same word, or
// (5+ letters) one starting with it, so "verif" finds "verification".
function hit(set, w) {
  if (set.has(w)) return 1
  if (w.length >= 5) for (const t of set) if (t.startsWith(w) || w.startsWith(t) && t.length >= 5) return 0.7
  return 0
}

// { kind: 'greeting' | 'thanks' | 'answers' | 'none', answers: [{ q, a }] }
// role: the viewer's account type (undefined for a visitor).
export function ask(index, question, { role } = {}) {
  const rawWords = String(question || '').toLowerCase().match(/[\p{L}\p{N}']+/gu) || []
  const words = tokens(question)
  if (rawWords.length && rawWords.length <= 3 && rawWords.some((w) => THANKS.has(w))) return { kind: 'thanks', answers: [] }
  if (!words.length || (rawWords.length <= 2 && rawWords.every((w) => GREETINGS.has(w)))) {
    return { kind: rawWords.some((w) => GREETINGS.has(w)) ? 'greeting' : 'none', answers: [] }
  }
  const query = expand(words)
  const idf = (t) => Math.log(1 + index.n / (1 + (index.df.get(t) || 0)))
  const viewer = VIEWER[role] || 'student'
  const asked = audienceOf(question)
  const typed = [...new Set(words)]
  const scored = []
  for (const d of index.docs) {
    let score = 0
    let matched = 0
    for (const [w, weight] of query) {
      const inQ = hit(d.q, w)
      const inA = hit(d.a, w)
      if (!inQ && !inA) continue
      matched += weight
      score += weight * idf(w) * (3 * inQ + inA)
    }
    if (score <= 0) continue
    // How much of what was typed (or its synonyms) is in the answer's own
    // question: a title that says what was asked beats a long answer that
    // only mentions it.
    const covered = typed.filter((w) => hit(d.q, w) || (SYNONYMS[w] || []).some((x) => hit(d.q, x))).length / typed.length
    // One rare word buried in a long answer isn't an answer ("can my dog
    // come…" found "a code can come with a free trial", #1180): with nothing
    // in the answer's own question, at least two of the typed words must match.
    if (!covered && typed.filter((w) => hit(d.a, w) || (SYNONYMS[w] || []).some((x) => hit(d.a, x))).length < 2) continue
    score *= 1 + covered
    // …and the other way: how much of that question was asked. A short title
    // asked word for word ("What is VolunTrack?") beats a long one that only
    // shares a word with it (#1182).
    const asks = [...d.q].filter((t) => query.has(t)).length / (d.q.size || 1)
    score *= 1 + asks / 2
    // Written for another kind of account, and the question isn't about them.
    if (d.audience && d.audience !== viewer && d.audience !== asked) score *= 0.6
    scored.push({ item: d.item, score, matched })
  }
  scored.sort((x, y) => y.score - x.score)
  const best = scored[0]
  // Too weak to be an answer: one common word, or very little matched.
  if (!best || best.score < 2.5) return { kind: 'none', answers: [] }
  const answers = scored.filter((s, i) => i === 0 || s.score >= best.score * 0.55).slice(0, 3).map((s) => s.item)
  return { kind: 'answers', answers }
}
