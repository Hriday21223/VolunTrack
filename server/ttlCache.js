// A small in-memory cache with a time limit per entry (#1821), for reads that
// rarely change and are the same for everyone who asks (an organization's
// partner list, the public founding clubs). Never put one person's private
// data in it: a key must not depend on who is asking.
//
// Each server process keeps its own copy, so a write elsewhere shows up here
// within `ttlMs` at most; writers in this process call delete()/clear() so
// their own change shows at once.

export function ttlCache({ ttlMs, max = 500, now = () => Date.now() }) {
  const entries = new Map()
  return {
    get(key) {
      const hit = entries.get(key)
      if (!hit) return undefined
      if (hit.expires <= now()) {
        entries.delete(key)
        return undefined
      }
      return hit.value
    },
    set(key, value) {
      // Oldest first out when full (Map keeps insertion order).
      if (!entries.has(key) && entries.size >= max) entries.delete(entries.keys().next().value)
      entries.delete(key)
      entries.set(key, { value, expires: now() + ttlMs })
      return value
    },
    delete(key) { entries.delete(key) },
    clear() { entries.clear() },
    get size() { return entries.size },
    // Read through: the cached value, else load() once and keep it. A failed
    // load is not cached, so the next caller tries again.
    async wrap(key, load) {
      const hit = this.get(key)
      if (hit !== undefined) return hit
      return this.set(key, await load())
    },
  }
}
