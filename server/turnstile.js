// Cloudflare Turnstile verification for public, unauthenticated endpoints.
//
// IP-based rate limiting (express-rate-limit) is the only other guard on the
// public write endpoints, and a bot rotating IPs/proxies sails straight
// through per-IP limits. Turnstile adds a proof-of-humanity check on top.
//
// Entirely opt-in: with TURNSTILE_SECRET_KEY unset the middleware is a no-op,
// so local dev, the client-only demo, and any deployment that hasn't
// configured Turnstile keep working unchanged (same pattern as the optional
// SMTP / optional DATABASE_URL config elsewhere).

const SECRET = process.env.TURNSTILE_SECRET_KEY || ''
const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'

// A Turnstile token is ~narrow, but Cloudflare doesn't publish a hard cap;
// reject anything absurd before spending a round-trip on it.
const MAX_TOKEN_LENGTH = 4096

export function turnstileConfigured() {
  return Boolean(SECRET)
}

/**
 * Express middleware: verifies the Turnstile token on the request before the
 * route handler runs. The client sends the token as `turnstileToken` in the
 * JSON body (falls back to the widget's native `cf-turnstile-response` field).
 *
 * Responses:
 *   400 — configured but no/oversized token supplied
 *   403 — token rejected by Cloudflare (expired, replayed, forged)
 *   502 — couldn't reach Cloudflare to verify
 */
// The check itself: null when the request passes, else { status, error }.
// Never throws. `quick` is the part that needs no network (token present and
// not absurd), so a route can refuse a request without one before doing work.
function tokenOf(req) {
  return (req.body && (req.body.turnstileToken || req.body['cf-turnstile-response'])) || ''
}

function quickCheck(req) {
  if (!SECRET) return null
  const token = tokenOf(req)
  if (!token || typeof token !== 'string' || token.length > MAX_TOKEN_LENGTH) {
    return { status: 400, error: 'CAPTCHA verification is required.' }
  }
  return null
}

async function remoteCheck(req) {
  if (!SECRET) return null
  try {
    const form = new URLSearchParams()
    form.append('secret', SECRET)
    form.append('response', tokenOf(req))
    // Trust proxy is set (see server.js), so req.ip is the real client IP.
    const ip = req.ip // never a header the caller can set (#1398)
    if (ip) form.append('remoteip', String(ip))

    const response = await fetch(VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form,
    })
    const data = await response.json()
    if (!data.success) return { status: 403, error: 'CAPTCHA verification failed. Please try again.' }
    return null
  } catch (error) {
    console.error('Turnstile verification request failed:', error)
    return { status: 502, error: 'Could not verify CAPTCHA. Please try again.' }
  }
}

/**
 * Express middleware: verifies the Turnstile token on the request before the
 * route handler runs. The client sends the token as `turnstileToken` in the
 * JSON body (falls back to the widget's native `cf-turnstile-response` field).
 *
 * Responses:
 *   400 — configured but no/oversized token supplied
 *   403 — token rejected by Cloudflare (expired, replayed, forged)
 *   502 — couldn't reach Cloudflare to verify
 *
 * With `{ parallel: true }` (#1473) a missing token is still refused at once,
 * but the call to Cloudflare runs while the route works: its answer is the
 * promise `req.turnstile`, which the route MUST await (see `turnstileResult`)
 * before it answers anything that depends on the request being genuine.
 */
export function verifyTurnstile({ parallel = false } = {}) {
  return async function turnstileMiddleware(req, res, next) {
    if (!SECRET) {
      if (parallel) req.turnstile = Promise.resolve(null)
      return next()
    }
    const quick = quickCheck(req)
    if (quick) return res.status(quick.status).json({ error: quick.error })
    if (parallel) {
      req.turnstile = remoteCheck(req)
      return next()
    }
    const result = await remoteCheck(req)
    if (result) return res.status(result.status).json({ error: result.error })
    return next()
  }
}

/**
 * For a route behind `verifyTurnstile({ parallel: true })`: waits for the
 * CAPTCHA answer and, if it failed, sends the error. Returns true when the
 * route may go on. A route reached without the middleware is refused, so a
 * forgotten middleware fails closed.
 */
export async function turnstileResult(req, res) {
  if (!req.turnstile) {
    res.status(500).json({ error: 'Could not verify CAPTCHA. Please try again.' })
    return false
  }
  const result = await req.turnstile
  if (result) {
    res.status(result.status).json({ error: result.error })
    return false
  }
  return true
}
