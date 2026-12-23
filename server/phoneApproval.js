// Phone sign-in approval (Dec 22, 2026): pure helpers, tested in
// tests/phoneApproval.test.js. The computer shows a two-digit number; the
// phone app shows it among three and the person taps the same one, so a
// prompt they didn't expect can't be approved by a reflex tap.
import crypto from 'node:crypto'

export const APPROVAL_SECONDS = 120
export const STARTS_PER_15_MIN = 5

// Three different numbers from 10 to 99, the real one at a random place.
export function makeChoices(randomInt = crypto.randomInt) {
  const number = randomInt(10, 100)
  const choices = [number]
  while (choices.length < 3) {
    const n = randomInt(10, 100)
    if (!choices.includes(n)) choices.push(n)
  }
  for (let i = choices.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1)
    ;[choices[i], choices[j]] = [choices[j], choices[i]]
  }
  return { number, choices }
}

// What an answer from the phone means: 'approved' only for the right
// number; a wrong number counts as "No, it's not me" (a guess is a no).
export function judgeAnswer({ number, deny } = {}, expected) {
  if (deny === true) return 'denied'
  const n = Number(number)
  if (!Number.isInteger(n)) return null
  return n === Number(expected) ? 'approved' : 'denied'
}

// A sign-in's temp token may start a phone approval only when it came from
// the password step of a real sign-in, not a step-up for something else.
export function tokenCanUsePhone(payload) {
  return Boolean(payload && payload.signIn === true && !payload.forAction && !payload.syncEmail)
}

export function sha256(text) {
  return crypto.createHash('sha256').update(String(text)).digest('hex')
}
