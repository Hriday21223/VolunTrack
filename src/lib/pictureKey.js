// Picture key pictures. The server (server/pictureKey.js) sees only their
// numbers, so this list may only grow at the end: picture i is always
// PICTURES[i], and keys made with the first 9 (the old 3 × 3 grid) must keep
// working. Emoji, so screen readers name them in the person's own language;
// all are old enough (Unicode 11 or earlier) to show on any phone.
export const PICTURES = [
  '🐶', '🍎', '🚀', '🌸', '⚽', '🎸', '🌈', '🐢', '🍕',
  '🐱', '🦊', '🐼', '🐸', '🦁', '🐧', '🦋', '🐙', '🐝', '🦄',
  '🍌', '🍇', '🍓', '🍉', '🍩', '🍦', '🧁', '🥕', '🌽', '🍒',
  '🚗', '🚲', '🚁', '⛵', '🚂', '⭐', '🌙', '🌞', '⚡', '🔥',
  '🎈', '🎁', '🎨', '🎧', '📚', '🔑', '⏰', '💎', '🏀', '🎲', '🌵',
]
export const KEY_LENGTH = 4
export const SET_SIZE = 9

function randomInts(n) {
  const r = new Uint32Array(n)
  crypto.getRandomValues(r)
  return r
}

/** The same numbers in a new random order. */
export function shuffled(list) {
  const a = [...list]
  const rnd = randomInts(a.length)
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd[i] % (i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Set-up: SET_SIZE different pictures for each of the 4 steps, picked at random from all of them. */
export function newSteps() {
  const all = PICTURES.map((_, i) => i)
  return Array.from({ length: KEY_LENGTH }, () => shuffled(all).slice(0, SET_SIZE))
}
