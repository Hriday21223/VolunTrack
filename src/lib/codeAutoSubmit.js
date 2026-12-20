// Six-digit codes send themselves (#1679): authenticator codes, emailed
// codes, check-in codes and PINs. As soon as the sixth digit is typed (or
// pasted, or filled in by the phone), the form is sent, as if the person had
// pressed the button. If the code doesn't work, the box is emptied so they
// can type it again straight away.
//
// It applies to any <input autocomplete="one-time-code" inputmode="numeric"
// maxlength="6"> inside a <form>, everywhere, without changing each screen.
// A box that shouldn't send itself can opt out with data-no-autosubmit.
//
// "Didn't work" means the box is still on the screen, still holding the same
// code, once the form has finished (its button stopped saying "Checking…").
// A code that worked moves the screen on; one that's still there is spent or
// wrong either way, so emptying it is always safe.

const LENGTH = 6
const CODE = /^\d{6}$/
const BUSY_TEXT = /…\s*$/
const QUIET_MS = 1200 // no "…" on the button: treat it as done after this
const SETTLE_MS = 300 // let a screen that worked move on first
const GIVE_UP_MS = 30000

export function isCodeInput(el) {
  return (
    el instanceof HTMLInputElement &&
    !el.disabled &&
    !el.readOnly &&
    !('noAutosubmit' in el.dataset) &&
    (el.getAttribute('autocomplete') || '').toLowerCase() === 'one-time-code' &&
    el.inputMode === 'numeric' &&
    el.maxLength === LENGTH
  )
}

function submitButton(form) {
  return form.querySelector('button[type="submit"], button:not([type]), input[type="submit"]')
}

// React keeps its own copy of an input's value; setting it through the
// native setter and firing "input" is what makes onChange see it.
function clearInput(el) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  setter.call(el, '')
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.focus()
}

const sentValue = new WeakMap()

function watchForFailure(el, button) {
  const value = el.value
  const start = Date.now()
  let sawBusy = false
  const tick = () => {
    if (!el.isConnected || el.value !== value) return // moved on, or the screen emptied it itself
    const busyNow = Boolean(button?.isConnected && BUSY_TEXT.test(button.textContent || ''))
    if (busyNow) sawBusy = true
    const elapsed = Date.now() - start
    const finished = (sawBusy && !busyNow) || (!sawBusy && elapsed > QUIET_MS)
    if (!finished && elapsed < GIVE_UP_MS) { setTimeout(tick, 100); return }
    setTimeout(() => {
      if (el.isConnected && el.value === value) {
        sentValue.delete(el)
        clearInput(el)
      }
    }, SETTLE_MS)
  }
  setTimeout(tick, 100)
}

function onInput(e) {
  const el = e.target
  if (!isCodeInput(el) || !el.form) return
  if (!CODE.test(el.value)) { sentValue.delete(el); return }
  // After React has re-rendered (the button usually turns on at 6 digits).
  setTimeout(() => {
    const form = el.form
    if (!form || !el.isConnected || !CODE.test(el.value)) return
    if (sentValue.get(el) === el.value) return // already sent this one
    const button = submitButton(form)
    if (button?.disabled) return
    if (!form.checkValidity()) return // something else on the form still needs filling in
    sentValue.set(el, el.value)
    form.requestSubmit(button || undefined)
  }, 0)
}

function onSubmit(e) {
  const form = e.target
  if (!(form instanceof HTMLFormElement)) return
  const button = e.submitter || submitButton(form)
  for (const el of form.querySelectorAll('input')) {
    if (isCodeInput(el) && CODE.test(el.value)) {
      sentValue.set(el, el.value)
      watchForFailure(el, button)
    }
  }
}

export function installCodeAutoSubmit() {
  if (typeof document === 'undefined' || typeof HTMLFormElement === 'undefined') return
  document.addEventListener('input', onInput, true)
  document.addEventListener('submit', onSubmit, true)
}
