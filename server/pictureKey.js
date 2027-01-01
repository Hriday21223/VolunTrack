// Picture key (Dec 31, 2026): unlocks VolunTrack after time away (any account),
// and is a backup second step for when a passkey or the authenticator app
// doesn't work (only accounts that have one). Four steps; each shows SET_SIZE pictures
// from the PICTURE_COUNT in src/lib/pictureKey.js and the person taps one
// (9 ^ 4 = 6,561 keys; the same picture may come up in more than one step).
// Each step's pictures are chosen once, at set-up, and kept (picture_key_sets)
// so every sign-in shows the same ones: if they changed, someone watching a
// few sign-ins could spot the one picture that is always there. Keys made
// before the 4 steps (one 3 × 3 grid, pictures 0–8, 4 different ones) still
// work: their steps are all LEGACY_SET. After MAX_TRIES wrong tries it locks
// for LOCK_MINUTES. The server sees only numbers. Pure, so
// tests/pictureKey.test.js can check it.

export const PICTURE_COUNT = 50
export const SET_SIZE = 9
export const KEY_LENGTH = 4
export const MAX_TRIES = 10
export const LOCK_MINUTES = 15
export const LEGACY_SET = [0, 1, 2, 3, 4, 5, 6, 7, 8]

const isPicture = (n) => Number.isInteger(n) && n >= 0 && n < PICTURE_COUNT

/** The picks as a string to hash ("3-0-7-5"), or null when not 4 pictures. */
export function readPicks(picks) {
  if (!Array.isArray(picks) || picks.length !== KEY_LENGTH) return null
  if (!picks.every((p) => typeof p === 'number' && isPicture(p))) return null
  return picks.join('-')
}

/** Four steps of SET_SIZE different pictures each, or null. */
export function readSets(sets) {
  if (!Array.isArray(sets) || sets.length !== KEY_LENGTH) return null
  for (const s of sets) {
    if (!Array.isArray(s) || s.length !== SET_SIZE) return null
    if (!s.every((p) => typeof p === 'number' && isPicture(p))) return null
    if (new Set(s).size !== SET_SIZE) return null
  }
  return sets.map((s) => [...s])
}

/**
 * A new key from the set-up screen → { key, sets } or null. `sets` is null
 * for an app too old to send steps: then it's the old kind (4 different
 * pictures from LEGACY_SET).
 */
export function readNewKey(picks, sets) {
  const key = readPicks(picks)
  if (!key) return null
  if (sets == null) {
    if (!picks.every((p) => LEGACY_SET.includes(p)) || new Set(picks).size !== KEY_LENGTH) return null
    return { key, sets: null }
  }
  const s = readSets(sets)
  if (!s || !picks.every((p, i) => s[i].includes(p))) return null
  return { key, sets: s }
}

/** The pictures each step shows for this account. */
export function stepsFor(row) {
  let s = row?.picture_key_sets
  if (typeof s === 'string') { try { s = JSON.parse(s) } catch { s = null } }
  return readSets(s) || Array.from({ length: KEY_LENGTH }, () => [...LEGACY_SET])
}

/** Whether it opens a lock screen: any account that set one, like the unlock PIN. */
export const pictureKeyUnlocks = (row) => Boolean(row?.picture_key_hash)

/** Whether it works at sign-in: only to back up a passkey or authenticator, never on its own. */
export function pictureKeyUsable(row, hasPasskey) {
  return Boolean(row?.picture_key_hash) && Boolean(row?.totp_enabled || hasPasskey)
}
