// Our own site insights on the website (#1406), instead of a third-party tool
// like Microsoft Clarity: no recordings, no cookies, nothing per person.
// The server (server/routes/siteInsights.js) only adds to daily counts.
//
// What's sent, in small batches:
// - rage clicks (3+ quick clicks in one spot) and dead clicks (a click on a
//   button or link that changed nothing), with the page and the button's name.
//   For signed-in people the name is only the button's built-in label
//   (aria-label or data-insight), never text that could be someone's name.
// - on the public pages, for visitors who aren't signed in: how far down the
//   page they scrolled (25/50/75/100%) and which cell of a coarse grid each
//   click landed in, for the heat map.
// - once per visit, whether the visitor came from an AI assistant (ChatGPT,
//   Gemini, Perplexity, Copilot, Claude), from the referrer or utm_source.
// Never typed text, the query string, an account, or a device id. Skipped in
// the phone apps and when the browser sends Do Not Track or Global Privacy
// Control.

import { aiSourceFrom, normalizePath, isHeatmapPath, cleanLabel, trackingRefused, GRID_COLS, GRID_ROWS, ROW_PX, MAX_EVENTS } from './siteInsightsShared.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const MAX_PER_PAGE_LOAD = 400
const RAGE_CLICKS = 3
const RAGE_MS = 800
const RAGE_PX = 30
const DEAD_MS = 1000
const FLUSH_MS = 30_000
const CLICKABLE = 'a[href],button,[role="button"],[role="tab"],[role="link"],[role="menuitem"],summary,input[type="submit"],input[type="button"]'
const TYPING = 'input,textarea,select,[contenteditable=""],[contenteditable="true"]'

let queue = []
let sentTotal = 0
let view = null

const signedIn = () => {
  try { return Boolean(localStorage.getItem('voluntrack:auth_token')) } catch { return false }
}
const device = () => (window.innerWidth < 768 ? 'mobile' : 'desktop')

// A plain word for the element: h1–h6 would lose their digit to cleanLabel().
const kindOf = (el) => {
  const role = el.getAttribute?.('role')
  if (role) return role
  const tag = el.tagName?.toLowerCase() || 'element'
  return /^h[1-6]$/.test(tag) ? 'heading' : tag
}

export function labelFor(el, isSignedIn) {
  if (!el) return 'unlabelled'
  const tag = kindOf(el)
  const builtIn = cleanLabel(el.dataset?.insight || el.getAttribute?.('aria-label') || '')
  const text = isSignedIn ? '' : cleanLabel(el.innerText || el.textContent || el.value || '')
  const name = builtIn || text
  return name ? `${tag}: ${name}` : tag
}

function push(event) {
  if (sentTotal >= MAX_PER_PAGE_LOAD) return
  sentTotal += 1
  queue.push(event)
  if (queue.length >= MAX_EVENTS) flush()
}

export function flush() {
  if (!queue.length) return
  const events = queue.slice(0, MAX_EVENTS)
  queue = queue.slice(MAX_EVENTS)
  try {
    fetch(`${apiUrl}/insights`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events }),
      keepalive: true,
    }).catch(() => {})
  } catch {
    // Insights must never cause an error of their own.
  }
  if (queue.length) flush()
}

// ---- page views: scroll depth on the public pages ----

function depthNow() {
  const doc = document.documentElement
  const height = Math.max(doc.scrollHeight, document.body?.scrollHeight || 0)
  if (!height) return 0
  return Math.min(1, (window.scrollY + window.innerHeight) / height)
}

// Each depth is counted once per view, when it's first known to be reached
// and the tab is hidden or the page changes.
function reportDepth() {
  if (!view) return
  for (const depth of [25, 50, 75, 100]) {
    if (!view.reported.has(depth) && view.maxDepth >= depth / 100 - 0.01) {
      view.reported.add(depth)
      push({ kind: 'scroll', path: view.path, device: view.device, depth })
    }
  }
}

function endView() {
  reportDepth()
  view = null
}

function startView() {
  endView()
  const path = normalizePath(window.location.pathname)
  if (!isHeatmapPath(path) || signedIn()) return
  view = { path, device: device(), maxDepth: 0, reported: new Set() }
  push({ kind: 'scroll', path, device: view.device, depth: 0 })
  // The page may still be drawing; measure once it has.
  setTimeout(() => { if (view) view.maxDepth = Math.max(view.maxDepth, depthNow()) }, 1500)
}

let scrollQueued = false
function onScroll() {
  if (scrollQueued || !view) return
  scrollQueued = true
  requestAnimationFrame(() => {
    scrollQueued = false
    if (view) view.maxDepth = Math.max(view.maxDepth, depthNow())
  })
}

// ---- clicks: heat map, rage clicks, dead clicks ----

let recent = []

function onClick(e) {
  if (!e.isTrusted || e.detail === 0) return // keyboard "clicks" have detail 0
  const target = e.target instanceof Element ? e.target : null
  if (!target || target.closest(TYPING)) return
  const path = window.location.pathname
  const now = Date.now()

  if (view) {
    const col = Math.min(GRID_COLS - 1, Math.max(0, Math.floor((e.clientX / window.innerWidth) * GRID_COLS)))
    const row = Math.floor((e.clientY + window.scrollY) / ROW_PX)
    if (row >= 0 && row < GRID_ROWS) push({ kind: 'click', path, device: view.device, col, row })
  }

  const clickable = target.closest(CLICKABLE) || (getComputedStyle(target).cursor === 'pointer' ? target : null)

  recent = recent.filter((c) => now - c.t < RAGE_MS && Math.hypot(c.x - e.clientX, c.y - e.clientY) < RAGE_PX)
  recent.push({ t: now, x: e.clientX, y: e.clientY })
  if (recent.length >= RAGE_CLICKS) {
    recent = []
    // Text that isn't a button (a heading, a paragraph) is named by its tag only.
    push({ kind: 'rage', path, target: clickable ? labelFor(clickable, signedIn()) : kindOf(target) })
    return
  }

  if (clickable && recent.length === 1) watchForDeadClick(clickable, path)
}

function leavesPage(el) {
  if (el.tagName !== 'A') return false
  if (el.target === '_blank' || el.hasAttribute('download')) return true
  try { return new URL(el.href, window.location.href).origin !== window.location.origin } catch { return false }
}

function watchForDeadClick(el, path) {
  if (leavesPage(el) || el.disabled || el.getAttribute('aria-disabled') === 'true') return
  const startUrl = window.location.href
  let changed = false
  const observer = new MutationObserver((mutations) => {
    // The button's own press styling (classes, transforms) doesn't count.
    if (mutations.some((m) => !(m.type === 'attributes' && (m.target === el || el.contains(m.target))))) {
      changed = true
      observer.disconnect()
    }
  })
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
  setTimeout(() => {
    observer.disconnect()
    if (!changed && window.location.href === startUrl && document.visibilityState === 'visible') {
      push({ kind: 'dead', path, target: labelFor(el, signedIn()) })
    }
  }, DEAD_MS)
}

// ---- AI visitors ----

function noteAiVisit() {
  try {
    if (sessionStorage.getItem('voluntrack:ai-visit')) return
    const params = new URLSearchParams(window.location.search)
    const source = aiSourceFrom(document.referrer, params.get('utm_source'))
    if (!source) return
    sessionStorage.setItem('voluntrack:ai-visit', '1')
    push({ kind: 'ai', path: window.location.pathname, target: source })
  } catch {
    // sessionStorage can be blocked; then we just don't count it.
  }
}

export function installSiteInsights() {
  if (typeof window === 'undefined' || window.__voluntrackInsights || trackingRefused()) return
  window.__voluntrackInsights = true
  noteAiVisit()
  startView()

  // Single-page navigation: React Router uses pushState/replaceState.
  let lastPath = window.location.pathname
  const onNavigate = () => {
    if (window.location.pathname === lastPath) return
    lastPath = window.location.pathname
    startView()
  }
  for (const method of ['pushState', 'replaceState']) {
    const original = history[method]
    history[method] = function (...args) {
      const result = original.apply(this, args)
      onNavigate()
      return result
    }
  }
  window.addEventListener('popstate', onNavigate)
  window.addEventListener('scroll', onScroll, { passive: true })
  document.addEventListener('click', onClick, true)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      reportDepth()
      flush()
    }
  })
  window.addEventListener('pagehide', () => { endView(); flush() })
  setInterval(flush, FLUSH_MS)
}
