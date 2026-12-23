#!/usr/bin/env node
// Runs as "postbuild" (after `vite build`) to snapshot public marketing pages
// to static HTML. This is a client-rendered SPA — dist/index.html ships an
// empty `<div id="root">` — so crawlers that don't execute JS (several SEO
// tools, social-preview bots) see zero content, no headings, no links. This
// script serves the built dist/ locally, drives a headless Chromium to each
// public route (useSeo() has already set the right <title>/meta/canonical by
// the time we snapshot), and writes the fully-rendered DOM back to disk.
//
// Output paths use extensionless files (e.g. dist/about.html) rather than
// dist/about/index.html, matching vercel.json's `cleanUrls: true` and
// the usual static-host pretty-URL behavior — both serve `<path>.html` for a
// request to `<path>` before falling back to the SPA rewrite.
//
// Keep ROUTES in sync with SITEMAP_ENTRIES in seo-pages.mjs (plus
// /about, /terms, /privacy, which are crawlable but intentionally excluded
// from the sitemap — see comments there).
import { createServer } from 'http'
import { readFile, writeFile, mkdir, realpath, stat } from 'fs/promises'
import { fileURLToPath } from 'url'
import { dirname, extname, isAbsolute, join, normalize, resolve, sep } from 'path'
import puppeteer from 'puppeteer'
import { GUIDES } from '../src/lib/guides.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const DIST_DIR = resolve(__dirname, '../dist')

const ROUTES = [
  '/',
  '/about',
  '/login',
  '/register',
  '/register/student',
  '/register/parent',
  '/register/organizer',
  '/register/task-maker',
  '/school/register',
  '/organization/register',
  '/contact',
  '/help',
  '/status',
  // The status tabs are real URLs (see TABS in src/pages/Status.jsx). Without
  // their own prerendered files, a hard load or a shared link hits the host's
  // 404 instead of the SPA on static hosts that serve files before falling
  // back to index.html.
  '/status/incidents',
  '/status/system',
  '/terms',
  '/refunds',
  '/privacy',
  // Search-facing guides (src/lib/guides.js): they only rank if crawlers get
  // the article as HTML.
  '/guides',
  // The adviser-facing page (#491).
  '/for-schools',
  '/for-nhs-advisers',
  // Student privacy and data safety for schools (#1774).
  '/school-privacy',
  // Press and launch kit (#1455).
  '/press',
  // The sample dashboard anyone can try (#1438).
  '/demo',
  // Free tools that work without an account (#1434).
  '/tools',
  '/tools/volunteer-hours-calculator',
  '/tools/pvsa-checker',
  '/tools/activity-description',
  // The public API docs (#622).
  '/developers',
  // Open opportunities anyone can browse (the list loads in the browser).
  '/volunteer-opportunities',
  ...GUIDES.map((g) => `/guides/${g.slug}`),
]

const MIME_TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ico': 'image/x-icon',
}

// Resolves a request path to a real file confined to DIST_DIR, resolving
// symlinks and rejecting anything that escapes it (e.g. "../"). Returns null
// for anything outside DIST_DIR, a directory, or a path that doesn't exist,
// so callers fall back to the SPA's index.html rather than ever passing
// tainted input to readFile.
async function resolveWithinDist(urlPath) {
  // Normalize to a relative path under DIST_DIR and reject NUL bytes, "../"
  // traversal, and absolute paths *before* anything reaches the filesystem,
  // so tainted input never flows into realpath().
  if (urlPath.includes('\0')) return null
  const rel = normalize(urlPath.replace(/^\/+/, ''))
  if (rel.startsWith('..') || isAbsolute(rel)) return null
  const candidate = join(DIST_DIR, rel)
  let target
  try {
    target = await realpath(candidate)
  } catch {
    return null
  }
  // Re-check after realpath in case a symlink inside dist/ points outside it.
  if (target !== DIST_DIR && !target.startsWith(DIST_DIR + sep)) return null
  const info = await stat(target).catch(() => null)
  if (!info?.isFile()) return null
  return target
}

// Minimal static server with SPA fallback, mirroring vercel.json's
// catch-all rewrite to index.html so client-side routing works when
// Puppeteer navigates straight to e.g. /about. Only ever reached by our own
// Puppeteer instance on 127.0.0.1, but confine resolved paths to DIST_DIR
// regardless, since req.url is attacker-controllable input in general.
function startServer() {
  return new Promise((resolvePromise) => {
    const server = createServer(async (req, res) => {
      const urlPath = decodeURIComponent(req.url.split('?')[0])
      const filePath = (await resolveWithinDist(urlPath)) ?? join(DIST_DIR, 'index.html')
      try {
        const body = await readFile(filePath)
        res.writeHead(200, { 'Content-Type': MIME_TYPES[extname(filePath)] || 'application/octet-stream' })
        res.end(body)
      } catch {
        res.writeHead(404)
        res.end()
      }
    })
    server.listen(0, () => resolvePromise(server))
  })
}

function outputPathFor(route) {
  if (route === '/') return join(DIST_DIR, 'index.html')
  return join(DIST_DIR, `${route.replace(/^\//, '')}.html`)
}

async function main() {
  const server = await startServer()
  const port = server.address().port
  // --no-sandbox is required in CI containers (GitHub Actions, Docker, most
  // build environments) where Chromium's setuid sandbox can't get the
  // privileges it needs and otherwise crashes with "No usable sandbox!".
  // Safe here since this only renders our own trusted build output, not
  // untrusted/remote content.
  let browser
  try {
    browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    })
  } catch (err) {
    // Vercel's and Cloudflare's build images are missing shared libraries
    // Puppeteer's Chrome needs (e.g. libnspr4.so), so launch() throws there.
    // Leaving `server` open past this point hangs the whole build
    // indefinitely — its listening socket keeps the event loop alive with
    // nothing left to close it — until the platform's build-time ceiling
    // kills the deployment. Close it and degrade to a plain
    // (non-prerendered) SPA build on those platforms; keep failing hard
    // everywhere else (local/CI), where Chrome does launch and
    // prerendering is expected to work.
    server.close()
    // VERCEL: Vercel. CF_PAGES: classic Cloudflare Pages. WORKERS_CI: Cloudflare
    // Workers Builds (the CI/CD path for the Workers Static Assets deploy target).
    if (process.env.VERCEL || process.env.CF_PAGES || process.env.WORKERS_CI) {
      console.warn(`[prerender] skipped (no usable Chromium): ${err.message}`)
      return
    }
    throw err
  }

  // Renders are buffered and written only once every route is done. Writing
  // as we go corrupts the run: outputPathFor('/') overwrites dist/index.html,
  // which is also what the server falls back to for a route with no file of
  // its own, so /about would be served the already-rendered home page. That
  // HTML carries an h1, so the wait below resolves instantly and page.content()
  // captures the home page before React re-renders for the new URL — every
  // route after the first came out a copy of '/'.
  const rendered = []
  try {
    for (const route of ROUTES) {
      const url = `http://127.0.0.1:${port}${route}`
      // 'networkidle0' has intermittently hung past its 30s default on slower
      // build machines, likely due to the PWA's own service-worker
      // registration/analytics keeping a connection open past the idle
      // window. 'domcontentloaded' is faster and avoids that hang; one retry
      // absorbs any remaining transient navigation timeout. The h1 wait is
      // still best-effort only — not every route (e.g. /help) has one.
      let html
      for (let attempt = 1; ; attempt++) {
        const page = await browser.newPage()
        try {
          await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 })
          await page.waitForSelector('h1', { timeout: 8000 }).catch(() => {})
          // Vite's preload helper writes absolute <link rel="modulepreload">
          // URLs into the DOM, so the snapshot carried this throwaway server's
          // origin — dead links on the live site that the CSP also blocks.
          // Root-relative, they preload the same deployed assets.
          html = (await page.content()).split(`http://127.0.0.1:${port}/`).join('/')
          break
        } catch (err) {
          if (attempt >= 2) throw err
          console.warn(`[prerender] ${route} attempt ${attempt} failed (${err.message}), retrying`)
        } finally {
          await page.close()
        }
      }

      rendered.push({ route, html, outPath: outputPathFor(route) })
    }

    for (const { route, html, outPath } of rendered) {
      await mkdir(dirname(outPath), { recursive: true })
      await writeFile(outPath, html)
      console.log(`[prerender] ${route} -> ${outPath.replace(DIST_DIR, 'dist')}`)
    }
  } finally {
    await browser.close()
    server.close()
  }
}

main().catch((err) => {
  console.error('[prerender] failed:', err)
  process.exit(1)
})
