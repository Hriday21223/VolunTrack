// A guest who opens the link more than this long before the call sees only the
// countdown; after that, their camera and name too.
export const SOON_MS = 10 * 60 * 1000
/** Milliseconds left → { days, clock: 'HH:MM:SS' }, or null once it's time. Pure. */
export function countdown(ms) {
  if (!(ms > 0)) return null
  const s = Math.ceil(ms / 1000)
  const two = (n) => String(n).padStart(2, '0')
  return { days: Math.floor(s / 86400), clock: [Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60].map(two).join(':') }
}
