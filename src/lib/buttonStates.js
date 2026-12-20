// Every button state, everywhere (#1639): default, hover, pressed, focus and
// disabled come from the .btn styles in index.css; this adds the two that
// need to know what the button is doing — loading and success — without
// touching the hundred places that already write "Saving…" on a button.
//
// Loading: a .btn whose text ends in "…" (Saving…, Sending…, Signing in…, in
// every language) gets aria-busy="true", which draws a spinner and tells
// screen readers it's working.
// Success: when that ends and the button is still there, with no error
// ([role=alert]) showing in its form, dialog or card, it flashes a tick for a
// moment (data-state="success"). Anything that shows its errors some other
// way can opt out with data-no-success.

const BUSY_TEXT = /…\s*$/
const SUCCESS_MS = 1400
const CHECK_AFTER_MS = 350

const busy = new WeakSet()

function isButton(el) {
  return el instanceof HTMLElement && /(^|\s)btn(-|\s|$)/.test(el.className || '') && (el.tagName === 'BUTTON' || el.tagName === 'A')
}

function errorNear(button) {
  const box = button.closest('form, [role="dialog"], .card') || button.parentElement
  if (!box) return false
  return [...box.querySelectorAll('[role="alert"]')].some((a) => a.textContent.trim())
}

export function flashSuccess(button) {
  if (!button?.isConnected) return
  button.dataset.state = 'success'
  setTimeout(() => { if (button.dataset.state === 'success') delete button.dataset.state }, SUCCESS_MS)
}

function check(button) {
  const nowBusy = BUSY_TEXT.test(button.textContent || '')
  if (nowBusy && !busy.has(button)) {
    busy.add(button)
    button.setAttribute('aria-busy', 'true')
    delete button.dataset.state
  } else if (!nowBusy && busy.has(button)) {
    busy.delete(button)
    button.removeAttribute('aria-busy')
    if (button.hasAttribute('data-no-success')) return
    setTimeout(() => {
      if (button.isConnected && !busy.has(button) && !errorNear(button)) flashSuccess(button)
    }, CHECK_AFTER_MS)
  }
}

export function installButtonStates() {
  if (typeof window === 'undefined' || typeof MutationObserver === 'undefined') return
  let queued = new Set()
  let scheduled = false
  const flush = () => {
    scheduled = false
    const list = queued
    queued = new Set()
    list.forEach(check)
  }
  const observer = new MutationObserver((records) => {
    for (const r of records) {
      let el = r.target.nodeType === 3 ? r.target.parentElement : r.target
      // Text changes land on a child of the button (an icon's sibling span).
      while (el && el !== document.body && !isButton(el)) el = el.parentElement
      if (el && isButton(el)) queued.add(el)
    }
    if (queued.size && !scheduled) { scheduled = true; requestAnimationFrame(flush) }
  })
  observer.observe(document.body, { subtree: true, childList: true, characterData: true })
}
