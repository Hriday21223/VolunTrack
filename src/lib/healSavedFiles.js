// A visitor whose browser asked for one of the site's code files while an
// update was going out could be handed the home page instead (the site's
// fallback for unknown addresses) and keep it as that file, in the offline
// copy or the browser's own cache. Every screen needing the file then showed
// "Something went wrong", reload or not. vercel.json now answers 404 for a
// missing file, and lets files under /assets/ be kept only briefly, because its
// headers go on the 404 too; this repairs copies already saved that way.
const isWrong = (r) => Boolean(r) && (!r.ok || /text\/html/i.test(r.headers.get('content-type') || ''))

/** Drops saved code files that are really a web page or a "not found", and fetches them again. → their addresses */
export async function healSavedFiles({ caches = globalThis.caches, fetch = globalThis.fetch, preloads = [] } = {}) {
  const wrong = new Set()
  for (const name of (await caches?.keys()) || []) {
    const cache = await caches.open(name)
    for (const req of await cache.keys()) {
      if (!/\/assets\/[^/]+\.(js|css)$/.test(new URL(req.url).pathname)) continue
      if (isWrong(await cache.match(req))) { await cache.delete(req); wrong.add(req.url) }
    }
  }
  // Files this page asked for that only the browser's own cache holds.
  await Promise.all(preloads.filter((u) => !wrong.has(u)).map(async (u) => { if (isWrong(await fetch(u).catch(() => null))) wrong.add(u) }))
  await Promise.all([...wrong].map((u) => fetch(u, { cache: 'reload' }).catch(() => {})))
  return [...wrong]
}
