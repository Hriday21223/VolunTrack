// Picture key pictures (server/pictureKey.js checks only their numbers, so
// the order here must never change: picture i is always PICTURES[i]). Emoji,
// so screen readers name them in the person's own language.
export const PICTURES = ['🐶', '🍎', '🚀', '🌸', '⚽', '🎸', '🌈', '🐢', '🍕']
export const KEY_LENGTH = 4

/** A new random order to show the pictures in (at sign-in), so a key isn't a pattern of places. */
export function shuffledOrder() {
  const a = PICTURES.map((_, i) => i)
  const rnd = new Uint32Array(a.length)
  crypto.getRandomValues(rnd)
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd[i] % (i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
