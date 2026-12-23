// Launch day. Keep in step with LAUNCH_DATE in server/launchChecklist.js.
export const LAUNCH_DATE = '2027-02-28'

// Whole days from today (Chicago, like the server) to launch; 0 on the day,
// negative after it.
export function daysToLaunch(now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(now)
  return Math.round((Date.parse(`${LAUNCH_DATE}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
}

// "February 28, 2027" in the page's language.
export function launchDateText(lang = 'en') {
  return new Intl.DateTimeFormat(lang, { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${LAUNCH_DATE}T12:00:00Z`))
}
