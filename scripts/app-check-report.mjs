// Reports the phone-app robot's run (#1581, .github/workflows/app-check.yml)
// to the backend's live checks as kind "app", so a check failing twice in a
// row emails the admin and every run shows in Admin → Incidents.
//
//   node scripts/app-check-report.mjs <dir with ios/ and android/ junit files>
//
// IOS_RESULT / ANDROID_RESULT are the jobs' results (success, failure, …):
// a platform with no report means its build broke before the robot ran.
import fs from 'node:fs'
import path from 'node:path'
import { parseJunit } from './app-check-junit.mjs'

const API = (process.env.API_URL || 'https://voluntrack-backend-frrh.onrender.com/api').replace(/\/$/, '')
const dir = process.argv[2] || 'app-check'
const PLATFORMS = { ios: 'iPhone', android: 'Android' }
const results = []
for (const [key, label] of Object.entries(PLATFORMS)) {
  const file = path.join(dir, key, 'report.xml')
  // A cancelled job never ran: GitHub had no runner for it (macOS runners
  // are often short; "not acquired by Runner … even after multiple
  // attempts"). That says nothing about the app, so it isn't a failure.
  const job = process.env[`${key.toUpperCase()}_RESULT`]
  if (!fs.existsSync(file) && (job === 'cancelled' || job === 'skipped')) {
    console.log(`SKIP  ${label}: the job was ${job} before it ran (no GitHub runner), so nothing was checked.`)
    continue
  }
  if (!fs.existsSync(file)) {
    results.push({ name: `App build (${label})`, ok: false, detail: `the ${label} app didn't build or the simulator didn't start (job: ${process.env[`${key.toUpperCase()}_RESULT`] || 'unknown'})` })
    continue
  }
  results.push({ name: `App build (${label})`, ok: true, detail: 'built and installed' })
  for (const c of parseJunit(fs.readFileSync(file, 'utf8'))) results.push({ ...c, name: `App ${c.name.replace(/^App /, '').toLowerCase()} (${label})`, detail: c.detail || 'passed' })
}

for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name} — ${r.detail}`)
if (!results.length) {
  console.log('Nothing ran, so there is nothing to report.')
  process.exit(0)
}
const failed = results.filter((r) => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)

if (!process.env.CRON_SECRET) process.exit(failed ? 1 : 0)
const runUrl = process.env.GITHUB_RUN_ID
  ? `https://github.com/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
  : undefined
for (let attempt = 0; attempt < 3; attempt++) {
  try {
    const res = await fetch(`${API}/status/live-checks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-cron-key': process.env.CRON_SECRET },
      body: JSON.stringify({ kind: 'app', results, runUrl }),
      signal: AbortSignal.timeout(60_000),
    })
    const body = await res.json().catch(() => ({}))
    if (res.ok) {
      console.log(`Reported. Alerted: ${body.alerted?.join(', ') || 'none'}. Fixed: ${body.fixed?.join(', ') || 'none'}.`)
      process.exit(0)
    }
    if (res.status === 503 && body.maintenance) {
      console.log('::warning::VolunTrack is down for maintenance; the report was not stored.')
      process.exit(0)
    }
    console.error(`Report rejected: ${res.status} ${body.error || ''}`)
    if (res.status === 400 || res.status === 401) break
  } catch (error) {
    console.error(`Report failed: ${error.message}`)
  }
  await new Promise((r) => setTimeout(r, 20_000))
}
process.exit(1)
