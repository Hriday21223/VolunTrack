// A profile picture (#1657): null/'' clears it (returns null); otherwise it
// must be a base64 JPEG, PNG or WebP data URL of at most AVATAR_MAX_CHARS.
// Anything else returns false. The app sends a 256 px JPEG of about 20 KB.
export const AVATAR_MAX_CHARS = 150_000
export function validateAvatar(value) {
  if (value === null || value === '') return null
  if (typeof value !== 'string' || value.length > AVATAR_MAX_CHARS) return false
  return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value) ? value : false
}
