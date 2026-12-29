import { Capacitor } from '@capacitor/core'
import { isNativeApp, APP_BACK_EVENT } from '@/lib/platform.js'
import { tr } from '@/lib/i18n.js'

// App-only touches that make the phone app feel like an app (#1549): light
// haptics on taps, dialogs that behave like bottom sheets (swipe down or
// Android Back to close) and a swipe from the left edge to go back. Nothing
// here runs on the website.

// The pages a tab in the app's tab bar opens (and the dashboards' own
// sections), where there is nothing to go back to. A Settings section opened
// on its own (?section=) goes back to the list.
const TAB_ROOTS = ['/', '/opportunities', '/profile', '/my-tasks', '/parent']
const TAB_SECTIONS = ['/school/dashboard', '/organization/dashboard', '/admin']
export function isTabRoot(pathname, search = '') {
  if (new URLSearchParams(search).has('section')) return false
  return TAB_ROOTS.includes(pathname) || TAB_SECTIONS.some((p) => pathname === p || pathname.startsWith(p + '/'))
}

export const SWIPE_BACK_EVENT = 'voluntrack:swipe-back'

let hapticsMod = null
let lastBuzz = 0
async function buzz(style = 'Light') {
  const now = Date.now()
  if (now - lastBuzz < 60) return
  lastBuzz = now
  try {
    hapticsMod = hapticsMod || await import('@capacitor/haptics')
    await hapticsMod.Haptics.impact({ style: hapticsMod.ImpactStyle[style] })
  } catch { /* haptics are optional */ }
}

/** A light tap, e.g. when a tab or switch changes. No-op on the website. */
export function hapticTap() {
  if (isNativeApp) buzz('Light')
}

// The overlays that hold a dialog: a fixed, full-screen layer with a dimmed
// background (bg-black/…). In the app CSS turns them into bottom sheets.
const SHEET_SELECTOR = '.fixed.inset-0[class*="bg-black/"]'

function topSheet() {
  const all = document.querySelectorAll(`${SHEET_SELECTOR}:not(.sheet-exit):not(.is-closing)`)
  return all.length ? all[all.length - 1] : null
}

// Closing a sheet the way the dialog itself closes: a tap on its dimmed
// background, else its own Close / Cancel button, else Escape. Dialogs that
// mustn't close (like the Terms notice) have none of these, so nothing
// happens. Resolves to whether it went away.
// A sheet that animates its own exit (data-presence) counts as gone once it
// is closing.
const gone = (el) => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(!el.isConnected || el.classList.contains('is-closing')))))
async function tryClose(overlay) {
  overlay.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  if (await gone(overlay)) return true
  const words = [tr('Close'), tr('Cancel'), 'Close', 'Cancel']
  const btn = [...overlay.querySelectorAll('button')].find((b) => words.includes(b.getAttribute('aria-label')) || words.includes(b.textContent.trim()))
  if (btn) { btn.click(); if (await gone(overlay)) return true }
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  return gone(overlay)
}

function installSheetSwipe() {
  let drag = null
  document.addEventListener('touchstart', (e) => {
    const overlay = e.target.closest?.(SHEET_SELECTOR)
    if (!overlay || e.touches.length !== 1) return
    const panel = [...overlay.children].find((c) => c.contains(e.target))
    if (!panel) return
    // Only from the top of the sheet: inside a scrolled list a pull scrolls.
    let el = e.target
    while (el && el !== overlay) {
      if (el.scrollTop > 0) return
      el = el.parentElement
    }
    drag = { overlay, panel, y0: e.touches[0].clientY, x0: e.touches[0].clientX, dy: 0, live: false }
  }, { passive: true })
  document.addEventListener('touchmove', (e) => {
    if (!drag) return
    const dy = e.touches[0].clientY - drag.y0
    const dx = e.touches[0].clientX - drag.x0
    if (!drag.live) {
      if (Math.abs(dx) > Math.abs(dy) || dy < 8) { if (dy < -4 || Math.abs(dx) > 10) drag = null; return }
      drag.live = true
      drag.panel.style.transition = 'none'
    }
    drag.dy = Math.max(0, dy)
    drag.panel.style.transform = `translateY(${drag.dy}px)`
  }, { passive: true })
  document.addEventListener('touchend', async () => {
    if (!drag) return
    const { panel, overlay, dy, live } = drag
    drag = null
    if (!live) return
    panel.style.transition = 'transform 220ms ease-out'
    if (dy > 110) {
      panel.style.transform = 'translateY(100%)'
      hapticTap()
      if (await tryClose(overlay)) return
    }
    panel.style.transform = ''
    setTimeout(() => { panel.style.transition = '' }, 240)
  })

  // Android's Back closes the top sheet first.
  window.addEventListener(APP_BACK_EVENT, (e) => {
    const overlay = topSheet()
    if (!overlay) return
    e.preventDefault()
    tryClose(overlay)
  })
}

// Sheets close in about 150 ms (#1822). Every dialog closes by React taking
// it off the page, which would make it vanish at once; so when a sheet goes,
// a copy of it is put back for its exit animation (inert, hidden from screen
// readers, not clickable) and removed when that ends. A sheet that animates
// its own exit (usePresence) carries data-presence and is left alone.
const EXIT_MS = 150
function installSheetExit() {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  const observer = new MutationObserver((records) => {
    if (reduced?.matches) return
    for (const rec of records) {
      for (const node of rec.removedNodes) {
        if (node.nodeType !== 1) continue
        const sheets = node.matches(SHEET_SELECTOR) ? [node] : [...node.querySelectorAll(SHEET_SELECTOR)]
        for (const sheet of sheets) {
          if (sheet.hasAttribute('data-presence') || sheet.classList.contains('sheet-exit')) continue
          const ghost = sheet.cloneNode(true)
          ghost.classList.add('sheet-exit')
          ghost.setAttribute('aria-hidden', 'true')
          ghost.setAttribute('inert', '')
          ghost.removeAttribute('id')
          ghost.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'))
          document.body.appendChild(ghost)
          setTimeout(() => ghost.remove(), EXIT_MS + 30)
        }
      }
    }
  })
  observer.observe(document.body, { childList: true, subtree: true })
}

// iPhone: a swipe that starts at the left edge goes back a page, as in other
// apps. Android has its own Back gesture, so this is iOS only.
function installEdgeSwipe() {
  let start = null
  document.addEventListener('touchstart', (e) => {
    const t = e.touches[0]
    start = e.touches.length === 1 && t.clientX < 24 && !topSheet() ? { x: t.clientX, y: t.clientY } : null
  }, { passive: true })
  document.addEventListener('touchend', (e) => {
    if (!start) return
    const t = e.changedTouches[0]
    const dx = t.clientX - start.x
    const dy = Math.abs(t.clientY - start.y)
    start = null
    if (dx > 80 && dy < dx / 2) window.dispatchEvent(new Event(SWIPE_BACK_EVENT))
  }, { passive: true })
}

// A light tap for the controls people expect to feel: buttons, tabs,
// switches, check boxes and the tab bar.
function installTapHaptics() {
  document.addEventListener('click', (e) => {
    const el = e.target.closest?.('button, [role="tab"], [role="switch"], input[type="checkbox"], input[type="radio"], nav a')
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return
    hapticTap()
  }, true)
}

export function startNativeUi() {
  if (!isNativeApp || typeof document === 'undefined') return
  installSheetSwipe()
  installSheetExit()
  installTapHaptics()
  if (Capacitor.getPlatform() === 'ios') installEdgeSwipe()
}
