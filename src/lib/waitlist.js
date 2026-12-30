// Is the email waitlist (#1805, feature email_waitlist) open? Asked once per
// page load and shared by the footer link and the /waitlist page.
const apiUrl = import.meta.env.VITE_API_URL || '/api'
let promise = null

export function waitlistOpen() {
  if (!promise) {
    promise = fetch(`${apiUrl}/waitlist/status`)
      .then((r) => (r.ok ? r.json() : {}))
      .then((d) => d?.open === true)
      .catch(() => false)
  }
  return promise
}
