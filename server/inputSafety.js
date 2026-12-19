// Request bodies lose any "__proto__", "constructor" or "prototype" key
// (#1398). JSON.parse keeps them as plain keys, but a later Object.assign,
// spread into a class or deep merge could turn one into a change to every
// object's prototype. No VolunTrack field uses those names.
const BLOCKED = new Set(['__proto__', 'constructor', 'prototype'])

export function dropPrototypeKeys(key, value) {
  return BLOCKED.has(key) ? undefined : value
}

// An email address in plain printable ASCII (#1398). Lower-casing turns some
// other letters into plain ones (the Kelvin sign K into k, the Angstrom sign
// into å), so a look-alike address can find someone else's account.
// The @test.com fixtures (local and live test accounts) are never emailed:
// test.com is someone else's domain.
export const isTestAddress = (to) => /@test\.com\s*$/i.test(String(to || ''))

export const asciiAddress = (to) => typeof to === 'string' && /^[\x20-\x7E]+$/.test(to.trim()) && to.trim() !== ''
