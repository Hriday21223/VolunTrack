// Icon buttons name themselves with `title`, but the browser's own tooltip
// waits about a second and often doesn't show at all, so people only found
// out what a button did by pressing it. This shows the same words quickly
// (on hover after 250 ms, and on keyboard focus) in a small tooltip, for any
// button or link that has a title. The title moves to data-qt-title while
// the tooltip is up so the browser's copy doesn't show as well, and an icon
// button with no other name gets it as its aria-label.
const SELECTOR = 'button[title], a[title], [role="button"][title], [data-qt-title]'
const DELAY_MS = 250

let tip = null
let timer = null
let current = null

function tipEl() {
  if (tip) return tip
  tip = document.createElement('div')
  tip.className = 'quick-tooltip'
  tip.setAttribute('role', 'tooltip')
  tip.id = 'quick-tooltip'
  document.body.appendChild(tip)
  return tip
}

function textOf(el) {
  return el.getAttribute('title') || el.getAttribute('data-qt-title') || ''
}

function place(el) {
  const t = tipEl()
  const r = el.getBoundingClientRect()
  const w = t.offsetWidth
  const h = t.offsetHeight
  let left = r.left + r.width / 2 - w / 2
  left = Math.max(8, Math.min(left, window.innerWidth - w - 8))
  let top = r.bottom + 8
  if (top + h > window.innerHeight - 8) top = r.top - h - 8
  t.style.left = `${Math.round(left)}px`
  t.style.top = `${Math.round(top)}px`
}

function show(el) {
  const text = textOf(el)
  if (!text) return
  current = el
  if (el.hasAttribute('title')) {
    el.setAttribute('data-qt-title', text)
    el.removeAttribute('title')
  }
  if (!el.getAttribute('aria-label') && !el.textContent.trim()) el.setAttribute('aria-label', text)
  el.setAttribute('aria-describedby', 'quick-tooltip')
  const t = tipEl()
  t.textContent = text
  t.dataset.open = 'true'
  place(el)
}

function hide() {
  clearTimeout(timer)
  timer = null
  if (current) {
    const text = current.getAttribute('data-qt-title')
    if (text) { current.setAttribute('title', text); current.removeAttribute('data-qt-title') }
    if (current.getAttribute('aria-describedby') === 'quick-tooltip') current.removeAttribute('aria-describedby')
    current = null
  }
  if (tip) tip.dataset.open = 'false'
}

export function installQuickTooltips() {
  if (typeof document === 'undefined' || !window.matchMedia) return
  // Only where a pointer can hover; touch screens keep the long-press title.
  const hover = window.matchMedia('(hover: hover)').matches
  if (hover) {
    document.addEventListener('mouseover', (e) => {
      const el = e.target.closest?.(SELECTOR)
      if (!el || el === current) return
      hide()
      timer = setTimeout(() => show(el), DELAY_MS)
    })
    document.addEventListener('mouseout', (e) => {
      const el = e.target.closest?.(SELECTOR)
      if (el && !el.contains(e.relatedTarget)) hide()
    })
  }
  document.addEventListener('focusin', (e) => {
    const el = e.target.closest?.(SELECTOR)
    if (el && el.matches(':focus-visible')) { hide(); show(el) }
  })
  document.addEventListener('focusout', hide)
  document.addEventListener('click', hide, true)
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide() })
  window.addEventListener('scroll', hide, true)
}
