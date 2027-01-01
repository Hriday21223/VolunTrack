// Picture key (Dec 31, 2026): a backup second step for when a passkey or the
// authenticator app doesn't work. The person picks KEY_LENGTH of the
// PICTURE_COUNT pictures in order (9 × 8 × 7 × 6 = 3,024 keys); after
// MAX_TRIES wrong tries it locks for LOCK_MINUTES. Only for accounts that
// already have a passkey or an authenticator. The pictures themselves live on
// the device (src/lib/pictureKey.js); the server sees only their numbers.
// Pure, so tests/pictureKey.test.js can check it.

export const PICTURE_COUNT = 9
export const KEY_LENGTH = 4
export const MAX_TRIES = 10
export const LOCK_MINUTES = 15

/** The picks as a string to hash ("3-0-7-5"), or null when not a valid key. */
export function readPicks(picks) {
  if (!Array.isArray(picks) || picks.length !== KEY_LENGTH) return null
  const nums = picks.map((p) => (typeof p === 'number' ? p : NaN))
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n >= PICTURE_COUNT)) return null
  if (new Set(nums).size !== nums.length) return null
  return nums.join('-')
}

/** Whether an account may use a picture key: it must back up a passkey or authenticator. */
export function pictureKeyUsable(row, hasPasskey) {
  return Boolean(row?.picture_key_hash) && Boolean(row?.totp_enabled || hasPasskey)
}
