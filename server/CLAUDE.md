Guidance for working with files in `server/`. Root-level architecture is in the top-level `CLAUDE.md`.

### Server request flow

`server.js` wires: `helmet` → `cors` (allowlist includes `FRONTEND_URL` env + localhost) → one route mounted *before* body parsing (`POST /api/contact/inbound`, using `express.raw()` because it verifies a Resend/svix webhook signature over the raw body) → `express.json` (1MB limit) → `translateErrors` → `rateLimitWait` (a 429 names the minutes to wait, from `Retry-After`) → `authenticate` (from `server/auth.js`) applied globally → a global rate limiter (`apiLimiter`, `EVERYDAY_MAX` = 10,000 req/15 min per person, #1280; the everyday routers use the same number, while limits that guard against guessing codes and passwords or sending email keep their own small numbers) → route mounts under `/api/auth`, `/api/school`, `/api/organization`, `/api/logs`, `/api/parent`, `/api/contact`, `/api/reviews` (each with an additional `apiLimiter`). Password/PIN recovery email sending (`POST /api/send-reset-email`, defined inline in `server.js`) has its own stricter `emailLimiter` (20/hour) and falls back to an in-memory dev code log (`devCodeLog`) when SMTP env vars are unset.

**The global `authenticate` middleware is soft**: it decodes a bearer token if present and sets `req.auth = { sub, role, email }`, but never rejects a request itself — an unauthenticated request just gets `req.auth = null` and continues. Actual gating happens per-route via `requireAuth(...roles)` (also in `server/auth.js`), e.g. `requireAuth('admin')` or `requireAuth('school', 'school_staff')`; `requireAuth()` with no args just requires *any* valid user. When adding a route, you must explicitly add `requireAuth(...)` — forgetting it leaves the route open to any caller, since the global middleware won't have blocked it.

### Rate limits count people, not addresses

Students at one school share a public address on school Wi-Fi, so the global `apiLimiter`, `school.js`'s `limiter` and the everyday routers' `limiter`s key on `perPersonKey` (`server/rateKey.js`): the signed-in account, else the address. `authenticate` runs before `apiLimiter` for that. Sign-in limiters (`authLimiter` in auth.js, `emailLimiter` in server.js) pair an address-wide cap (300) with 20 per address and email (`signInKey`), so a class can sign in together but one account can't be guessed at. Signed-in limiters (reviews, references, portfolio, check-in, uploads) use `perPersonKey`. Keep address-only keys on the public limiters (contact, passkeys, consent, handover, social sign-in), which guard against guessing.

### Security rules from the #1398 checklist

- **Addresses**: use `req.ip`, never the first entry of `X-Forwarded-For` or `cf-connecting-ip` (a direct caller writes those). `server/siteProxy.js` already makes `req.ip` the person behind the website.
- **Tokens**: every `jwt.verify` pins `algorithms: ['HS256']` (`VERIFY` in `server/auth.js`). Secrets and codes come from `crypto`, never `Math.random`; compare them with `timingSafeEqual`.
- **One-time codes**: spend them in the same conditional `UPDATE` that checks them (`… WHERE … RETURNING`), as the TOTP step and backup codes do, so two requests at once can't both use one.
- **Email**: `sendEmail()` refuses a non-ASCII address and sign-up rejects one (`asciiAddress()` in `server/inputSafety.js`), because lower-casing turns look-alikes (the Kelvin sign K) into plain letters. Send codes to the address stored on the account, never the one typed.
- **SSO**: identify people by `sub`; for Microsoft Entra trust `email` only with `xms_edov`, else `preferred_username` (`trustedSsoEmail()` in `server/ssoEmail.js`, "nOAuth").
- **Request bodies** drop `__proto__` / `constructor` / `prototype` keys (`dropPrototypeKeys` reviver on `express.json`).
- **Links**: build backend links with `requestApiBase(req)` (`server/email.js`), never the request's `Host` header in production.
