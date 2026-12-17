import express from 'express'
import { emitHours } from '../webhooks.js'
import { cleanSkills } from '../skills.js'
import { cleanImpact } from '../impactCounts.js'
import rateLimit from '../limiter.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { isValidDateString, logDateRangeError, localToday, logTextError, MAX_HOURS_PER_ENTRY } from '../validate.js'
import { cleanProofLink } from '../proofLink.js'
import { uid } from '../ids.js'
import { keyBelongsTo } from '../storage/s3.js'
import { emailHash } from '../transcript.js'
import { FUTURE_HOURS_MAX_DAYS, validateLogAgainstPolicy, sanitizeCustomFieldValues, isLockedDate, lockedMessage, autoApproveReason, isOwnEmail, OWN_EMAIL_AS_SUPERVISOR, isParentEmail, PARENT_EMAIL_AS_SUPERVISOR } from '../requirements.js'
import { policyForUser, hoursLoggedOn } from '../policy.js'
import { paperScanAvailable, scanPaperLog } from '../paperScan.js'
import { recordLogEvent } from '../logHistory.js'

const router = express.Router()

const limiter = rateLimit({
  keyGenerator: perPersonKey,
  windowMs: 15 * 60 * 1000,
  max: EVERYDAY_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  next()
}

// The sign-off facts a client may report (server/requirements.js signatures
// section). Only `true` counts: the drawings themselves never reach us (#186),
// and a Google Form's answers go to the school, so the client's word is it.
function signoffFlags(body) {
  return {
    hasStudentSignature: body.hasStudentSignature === true,
    formSubmitted: body.formSubmitted === true,
    supervisorSignedInPerson: body.supervisorSignedInPerson === true,
  }
}

// Hold an entry to the rules the student's school set (server/requirements.js).
// The Log Hours form checks the same policy with the same function before it
// submits; this is the copy that counts, because a form is not a boundary.
//
// A tenant that has configured nothing gets the permissive defaults, so this
// returns no errors and the request proceeds exactly as it did before.
// How many days ahead this student may date an entry: 0 unless their school
// allows future hours (#1366).
async function futureDaysFor(userId) {
  const resolved = await policyForUser(userId).catch(() => null)
  return resolved?.policy?.logRules?.allowFutureHours ? FUTURE_HOURS_MAX_DAYS : 0
}

async function checkPolicy(req, entry, { excludeLogId = null } = {}) {
  const resolved = await policyForUser(req.auth.sub)
  if (!resolved) return { ok: true, policy: null }
  const { policy } = resolved

  // Only pay for the extra query when a tenant actually set a per-day cap —
  // the rule can't be checked from the submitted entry alone.
  let sameDayHours = 0
  if (policy.logRules.maxHoursPerDay != null && entry.date) {
    sameDayHours = await hoursLoggedOn(req.auth.sub, entry.date, excludeLogId)
  }

  const errors = validateLogAgainstPolicy(policy, { ...entry, sameDayHours })
  return { ok: errors.length === 0, errors, policy }
}

// Auto-approve rules (#706): when the school's rules cover a still-unconfirmed
// entry, approve it now and say so in the approval history. Returns whether
// it did. `policy` is the student's resolved policy (or null for none).
const AUTO_REASON_TEXT = {
  signed_in_person: 'Automatic: a supervisor signed in person',
  approved_place: 'Automatic: an approved place, within the hour limit',
}
async function applyAutoApprove(policy, logId) {
  if (!policy) return false
  const { rows } = await query(
    'SELECT supervisor_signed_in_person, org_name, hours::float8 AS hours, verification_status FROM logs WHERE id = $1',
    [logId],
  )
  const log = rows[0]
  if (!log || log.verification_status !== 'none') return false
  const reason = autoApproveReason(policy, { supervisorSignedInPerson: log.supervisor_signed_in_person, orgName: log.org_name, hours: log.hours })
  if (!reason) return false
  const { rowCount } = await query(
    "UPDATE logs SET verification_status = 'approved', verified_by = NULL, review_note = NULL WHERE id = $1 AND verification_status = 'none'",
    [logId],
  )
  if (rowCount === 0) return false
  emitHours('hours.approved', logId)
  recordLogEvent({ logId, event: 'approved', byKind: 'school', byName: AUTO_REASON_TEXT[reason] })
  return true
}

// --- Scan a paper log (#516) -------------------------------------------------
// A photo of an old paper hours sheet becomes draft entries the student reviews
// on Log Hours before saving any of them. Each scan is a paid API call, so it
// is limited per account, and the photo is never stored.
const scanLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => req.auth?.sub || 'anon',
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "You've scanned a lot of photos this hour. Try again later." },
})

router.get('/scan/available', limiter, (_req, res) => res.json({ available: paperScanAvailable() }))

// Site-wide cap on paid scans per day (UTC), on top of the per-account limit:
// accounts are free, so many of them could otherwise run up the AI bill.
// PAPER_SCAN_DAILY_MAX overrides the default.
const PAPER_SCAN_DAILY_MAX = Math.max(0, Number(process.env.PAPER_SCAN_DAILY_MAX) || 300)

// Counts one scan if today is under the cap, in one step so a burst can't
// slip past it. True when this scan may go ahead.
async function takeDailyScan() {
  const { rows } = await query(
    `INSERT INTO paper_scan_daily (day, scans) VALUES ((now() AT TIME ZONE 'UTC')::date, 1)
     ON CONFLICT (day) DO UPDATE SET scans = paper_scan_daily.scans + 1
       WHERE paper_scan_daily.scans < $1
     RETURNING scans`,
    [PAPER_SCAN_DAILY_MAX],
  )
  return rows.length > 0
}

router.post('/scan', requireAuth('student', 'volunteer'), scanLimiter, requireDb, async (req, res) => {
  if (!paperScanAvailable()) return res.status(503).json({ error: 'Photo scanning is not set up on this server.' })
  try {
    if (!(await takeDailyScan())) {
      return res.status(429).json({ error: 'Photo scanning has reached its limit for today. Type your hours in, or try again tomorrow.' })
    }
    const result = await scanPaperLog(req.body?.image)
    return res.json(result)
  } catch (error) {
    // Only our own messages reach the student; an API error's text never does.
    if (error.expose) return res.status(error.status).json({ error: error.message })
    console.error('paper scan failed:', error.status || '', error.message)
    return res.status(502).json({ error: "Couldn't read that photo right now. Please try again." })
  }
})

// The supervisor email can't be the account's own (requirements.js isOwnEmail),
// nor a linked parent's or the parent-consent email (#1095). Returns the
// message to send back, or null when the email is fine.
async function supervisorEmailProblem(userId, supervisorEmail) {
  if (!supervisorEmail || typeof supervisorEmail !== 'string' || supervisorEmail === 'on-file') return null
  try {
    const { rows } = await query('SELECT email, parent_consent_email FROM users WHERE id = $1', [userId])
    if (isOwnEmail(supervisorEmail, rows[0]?.email)) return OWN_EMAIL_AS_SUPERVISOR
    const { rows: parents } = await query(
      'SELECT u.email FROM parent_child_links l JOIN users u ON u.id = l.parent_id WHERE l.child_id = $1',
      [userId],
    )
    if (isParentEmail(supervisorEmail, [rows[0]?.parent_consent_email, ...parents.map((p) => p.email)])) return PARENT_EMAIL_AS_SUPERVISOR
    return null
  } catch {
    return null
  }
}

// Write-through sync target for a student's own Log Hours form. Always
// writes to the caller's own account — there is no way to pass a target
// user id here, which is what keeps a parent unable to write regardless of
// role checks (no route accepts one).
router.post('/', limiter, requireDb, requireAuth(), async (req, res) => {
  const { date, activity, category, hours, notes, reflection, location, orgName, supervisorName, supervisorEmail, taskId, proofKey, proofStorageId, proofMime, proofBytes, customFields, hasLocalProof } = req.body
  const skills = cleanSkills(req.body.skills)
  // What came of it (#1528), the student's own count.
  const impact = cleanImpact(req.body.impact)
  const signoff = signoffFlags(req.body)
  const hoursNum = Number(hours)
  if (!date || !activity || typeof activity !== 'string' || !Number.isFinite(hoursNum) || hoursNum <= 0) {
    return res.status(400).json({ error: 'date, activity, and positive hours are required.' })
  }
  if (!isValidDateString(date)) return res.status(400).json({ error: 'Enter the date as YYYY-MM-DD.' })
  { const bad = logDateRangeError(date, localToday(req), { futureDays: await futureDaysFor(req.auth.sub) }); if (bad) return res.status(400).json({ error: bad }) }
  if (hoursNum > MAX_HOURS_PER_ENTRY) {
    return res.status(400).json({ error: `One entry can be at most ${MAX_HOURS_PER_ENTRY} hours.` })
  }
  { const bad = await supervisorEmailProblem(req.auth.sub, supervisorEmail); if (bad) return res.status(400).json({ error: bad, field: 'supervisorEmail' }) }
  const textError = logTextError(req.body)
  if (textError) return res.status(400).json({ error: textError })
  const proofLink = cleanProofLink(req.body.proofLink)
  if (proofLink.error) return res.status(400).json({ error: proofLink.error })
  if (proofLink.url && !(await inASchool(req.auth.sub))) {
    return res.status(400).json({ error: 'Join your school to add proof as a link. Until then, upload the file.' })
  }
  // org address/phone, the supervisor's signature image and the supervisor's
  // plaintext email are deliberately not read off the body here: nothing
  // server-side consumes them, so we no longer keep third-party PII for a
  // minor's supervisor. They stay on the student's device. See #186.
  try {
    // Only allow linking to a task the caller is actually an approved
    // volunteer on — this is what the task's host later relies on to review
    // the log, so it must be a real ownership check, not caller-supplied trust.
    if (taskId) {
      const { rows: signupRows } = await query(
        "SELECT 1 FROM public_task_signups WHERE task_id = $1 AND user_id = $2 AND status = 'approved'",
        [taskId, req.auth.sub],
      )
      if (signupRows.length === 0) return res.status(400).json({ error: 'You must be an approved volunteer on this task to link it.' })
    }
    // A proof pointer is caller-supplied, so it is verified rather than
    // trusted: the key must live under this student's own namespace in the
    // named config. Otherwise a student could attach another student's
    // document — whose key they would have to guess, but guessing is not the
    // control we want to be relying on.
    let storageId = null
    let storageKey = null
    if (proofKey || proofStorageId) {
      const { rows: cfgRows } = await query(
        `SELECT id, prefix FROM tenant_storage WHERE id = $1 AND status = 'active'`,
        [proofStorageId],
      )
      const cfg = cfgRows[0]
      if (!cfg || !keyBelongsTo(cfg, proofKey, req.auth.sub)) {
        return res.status(400).json({ error: 'That proof file reference is not valid.' })
      }
      storageId = cfg.id
      storageKey = String(proofKey)
    }

    // A school's "proof required" rule is satisfied by a real object pointer
    // when that school runs tenant storage. Without it, the proof file never
    // leaves the student's device (it lives in localStorage as base64), so the
    // only signal available here is the client's word for it — the form is
    // where that rule actually bites, and this keeps a compliant entry from
    // being rejected for a file we were never meant to hold.
    const policyCheck = await checkPolicy(req, {
      date, activity, category, hours: hoursNum, notes, location, orgName,
      supervisorName, supervisorEmail,
      hasProof: Boolean(storageKey) || Boolean(proofLink.url) || hasLocalProof === true,
      // Like hasLocalProof, the client's word: the signature image never
      // leaves the device, and a Google Form's answers go to the school.
      ...signoff,
      // Checked above to be a task this student is approved on.
      taskId: taskId || null,
      customFields,
    })
    if (!policyCheck.ok) {
      return res.status(422).json({
        error: policyCheck.errors[0].message,
        requirementErrors: policyCheck.errors,
      })
    }
    const customFieldValues = sanitizeCustomFieldValues(policyCheck.policy, customFields)

    const id = uid('log')
    await query(
      `INSERT INTO logs (id, user_id, date, activity, category, hours, notes, location, org_name, supervisor_name, supervisor_email_hash, task_id, proof_storage_id, proof_key, proof_mime, proof_bytes, custom_fields, student_signed, form_submitted, supervisor_signed_in_person, reflection, skills, proof_link, impact)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24)`,
      [id, req.auth.sub, date, activity, category || null, hoursNum, notes || null, location || null, orgName || null, supervisorName || null, emailHash(supervisorEmail), taskId || null, storageId, storageKey, storageKey ? (proofMime || null) : null, storageKey && Number.isInteger(proofBytes) ? proofBytes : null, customFieldValues ? JSON.stringify(customFieldValues) : null, signoff.hasStudentSignature, signoff.formSubmitted, signoff.supervisorSignedInPerson, String(reflection || '').trim() || null, skills.length ? skills : null, proofLink.url, impact ? JSON.stringify(impact) : null],
    )
    emitHours('hours.created', id)
    const autoApproved = await applyAutoApprove(policyCheck.policy, id).catch(() => false)
    return res.status(201).json({ id, ...(autoApproved ? { autoApproved: true, verificationStatus: 'approved' } : {}) })
  } catch (error) {
    console.error('log create failed:', error)
    return res.status(500).json({ error: 'Could not save log.' })
  }
})

// Proof as a link (#955) is only for students at a school: the link is for
// the school's advisers to open, so without one there is nobody to open it.
async function inASchool(userId) {
  const { rows } = await query('SELECT school_id FROM users WHERE id = $1', [userId])
  return Boolean(rows[0]?.school_id)
}

// [request field, column] for the optional text PATCH lets a student clear.
const CLEARABLE_FIELDS = [
  ['notes', 'notes'],
  // A reflection is the student's own writing about the entry, not a fact a
  // supervisor signed, so changing it never resets verification.
  ['reflection', 'reflection'],
  ['location', 'location'],
  ['orgName', 'org_name'],
  ['supervisorName', 'supervisor_name'],
  ['supervisorEmail', 'supervisor_email_hash'],
]

router.patch('/:id', limiter, requireDb, requireAuth(), async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT user_id, to_char(date, 'YYYY-MM-DD') AS date, activity, category, hours, notes,
              location, org_name, supervisor_name, supervisor_email_hash,
              (proof_key IS NOT NULL) AS has_proof_file, proof_link, custom_fields, student_signed, form_submitted,
              supervisor_signed_in_person, task_id, verification_status
         FROM logs WHERE id = $1`,
      [req.params.id],
    )
    if (rows.length === 0) return res.status(404).json({ error: 'Log not found.' })
    if (rows[0].user_id !== req.auth.sub) return res.status(403).json({ error: 'Not allowed.' })
    const existing = rows[0]
    // A locked entry can't be edited, including moved out of the locked range (#569).
    {
      const resolved = await policyForUser(req.auth.sub)
      if (resolved && isLockedDate(resolved.policy, existing.date)) {
        return res.status(403).json({ error: lockedMessage(resolved.policy), locked: true })
      }
    }

    const { date, activity, category, hours, notes, reflection, location, orgName, supervisorName, supervisorEmail, taskId, customFields, hasLocalProof } = req.body
    { const bad = await supervisorEmailProblem(req.auth.sub, supervisorEmail); if (bad) return res.status(400).json({ error: bad, field: 'supervisorEmail' }) }
    const signoff = signoffFlags(req.body)
    const patchSkills = cleanSkills(req.body.skills)
    const patchImpact = cleanImpact(req.body.impact)
    // Optional text a student can empty out. COALESCE alone treats an empty
    // value as "not sent", which kept the old text on the server, so a field
    // sent empty is named here and set to NULL instead.
    const cleared = CLEARABLE_FIELDS
      .filter(([field]) => Object.hasOwn(req.body, field) && !String(req.body[field] ?? '').trim())
      .map(([, column]) => column)
    const isCleared = (column) => cleared.includes(column)
    // Match POST's validation — an update must not be able to slip a
    // non-positive or non-numeric value past the check the insert enforces.
    let hoursNum = null
    if (hours != null) {
      hoursNum = Number(hours)
      if (!Number.isFinite(hoursNum) || hoursNum <= 0) {
        return res.status(400).json({ error: 'Hours must be a positive number.' })
      }
      if (hoursNum > MAX_HOURS_PER_ENTRY) {
        return res.status(400).json({ error: `One entry can be at most ${MAX_HOURS_PER_ENTRY} hours.` })
      }
    }
    if (date != null && date !== '' && !isValidDateString(date)) {
      return res.status(400).json({ error: 'Enter the date as YYYY-MM-DD.' })
    }
    if (date) { const bad = logDateRangeError(date, localToday(req), { futureDays: await futureDaysFor(req.auth.sub) }); if (bad) return res.status(400).json({ error: bad }) }
    const textError = logTextError(req.body)
    if (textError) return res.status(400).json({ error: textError })
    // A proof link (#955) is replaced only when sent; sent empty, it's removed.
    const proofLinkSent = Object.hasOwn(req.body, 'proofLink')
    const proofLink = proofLinkSent ? cleanProofLink(req.body.proofLink) : { url: null }
    if (proofLink.error) return res.status(400).json({ error: proofLink.error })
    if (proofLink.url && !(await inASchool(req.auth.sub))) {
      return res.status(400).json({ error: 'Join your school to add proof as a link. Until then, upload the file.' })
    }
    if (taskId) {
      const { rows: signupRows } = await query(
        "SELECT 1 FROM public_task_signups WHERE task_id = $1 AND user_id = $2 AND status = 'approved'",
        [taskId, req.auth.sub],
      )
      if (signupRows.length === 0) return res.status(400).json({ error: 'You must be an approved volunteer on this task to link it.' })
    }
    // The rules apply to what the log will say after the edit, not to the
    // handful of fields this request happens to carry — so the policy is
    // checked against the merged result. Otherwise a compliant entry could be
    // edited into a non-compliant one field at a time.
    const merged = {
      date: date || existing.date,
      activity: activity || existing.activity,
      category: category || existing.category,
      hours: hoursNum ?? Number(existing.hours),
      notes: isCleared('notes') ? '' : (notes != null ? notes : existing.notes),
      location: isCleared('location') ? '' : (location || existing.location),
      orgName: isCleared('org_name') ? '' : (orgName || existing.org_name),
      supervisorName: isCleared('supervisor_name') ? '' : (supervisorName || existing.supervisor_name),
      // Only the hash is kept (#186), so presence is all that can be checked
      // here — enough for a "supervisor required" rule, which asks whether one
      // was named, not who.
      supervisorEmail: isCleared('supervisor_email_hash') ? '' : (supervisorEmail || (existing.supervisor_email_hash ? 'on-file' : '')),
      hasProof: existing.has_proof_file || Boolean(proofLinkSent ? proofLink.url : existing.proof_link) || hasLocalProof === true,
      hasStudentSignature: existing.student_signed || signoff.hasStudentSignature,
      formSubmitted: existing.form_submitted || signoff.formSubmitted,
      supervisorSignedInPerson: existing.supervisor_signed_in_person || signoff.supervisorSignedInPerson,
      taskId: taskId || existing.task_id,
      customFields: customFields !== undefined ? customFields : existing.custom_fields,
    }
    const policyCheck = await checkPolicy(req, merged, { excludeLogId: req.params.id })
    if (!policyCheck.ok) {
      return res.status(422).json({
        error: policyCheck.errors[0].message,
        requirementErrors: policyCheck.errors,
      })
    }
    const customFieldValues = customFields !== undefined
      ? sanitizeCustomFieldValues(policyCheck.policy, customFields)
      : null

    // A supervisor or school signed off on a specific date/activity/hours —
    // editing any of those facts means the sign-off no longer describes this
    // log, so the verification is dropped and has to be requested again.
    // Clearing verification_token also orphans any still-open supervisor link,
    // so a late click on it can't re-approve the rewritten values. (The
    // signature image the PDF export renders is local-only now — useData drops
    // it on the same edit.)
    const VERIFICATION_STALE = `(
      COALESCE($1, date) IS DISTINCT FROM date
      OR COALESCE($2, activity) IS DISTINCT FROM activity
      OR COALESCE($3, category) IS DISTINCT FROM category
      OR COALESCE($4, hours) IS DISTINCT FROM hours
      OR COALESCE($5, notes) IS DISTINCT FROM notes
      OR ('notes' = ANY($17::text[]) AND notes IS NOT NULL)
    )`
    // An entry the school sent back (#591) goes back to its list after any
    // edit, even one (like the place) that wouldn't undo a supervisor's answer:
    // the student was asked to fix it, and this is them fixing it.
    const SCHOOL_SENT_BACK = `(verification_status = 'rejected' AND review_note IS NOT NULL)`
    const { rows: updated } = await query(
      `UPDATE logs SET
         date = COALESCE($1, date),
         activity = COALESCE($2, activity),
         category = COALESCE($3, category),
         hours = COALESCE($4, hours),
         notes = CASE WHEN 'notes' = ANY($17::text[]) THEN NULL ELSE COALESCE($5, notes) END,
         reflection = CASE WHEN 'reflection' = ANY($17::text[]) THEN NULL ELSE COALESCE($18, reflection) END,
         -- Skills (#605): replaced only when sent; like the reflection they're
         -- the student's own description, so they never reset verification.
         skills = CASE WHEN $19::boolean THEN $20::text[] ELSE skills END,
         -- A proof link (#955): replaced or removed only when sent. It's
         -- evidence for the school, not a fact a supervisor signed, so it never
         -- resets verification.
         proof_link = CASE WHEN $21::boolean THEN $22 ELSE proof_link END,
         -- What came of it (#1528): replaced only when sent; the student's own count, so it never resets verification.
         impact = CASE WHEN $23::boolean THEN $24::jsonb ELSE impact END,
         location = CASE WHEN 'location' = ANY($17::text[]) THEN NULL ELSE COALESCE($6, location) END,
         org_name = CASE WHEN 'org_name' = ANY($17::text[]) THEN NULL ELSE COALESCE($7, org_name) END,
         supervisor_name = CASE WHEN 'supervisor_name' = ANY($17::text[]) THEN NULL ELSE COALESCE($8, supervisor_name) END,
         supervisor_email_hash = CASE WHEN 'supervisor_email_hash' = ANY($17::text[]) THEN NULL ELSE COALESCE($9, supervisor_email_hash) END,
         task_id = COALESCE($10, task_id),
         custom_fields = CASE WHEN $12::boolean THEN $13::jsonb ELSE custom_fields END,
         student_signed = student_signed OR $14::boolean,
         form_submitted = form_submitted OR $15::boolean,
         supervisor_signed_in_person = supervisor_signed_in_person OR $16::boolean,
         verification_status = CASE WHEN ${VERIFICATION_STALE} OR ${SCHOOL_SENT_BACK} THEN 'none' ELSE verification_status END,
         verification_token  = CASE WHEN ${VERIFICATION_STALE} THEN NULL ELSE verification_token END,
         verified_by         = CASE WHEN ${VERIFICATION_STALE} OR ${SCHOOL_SENT_BACK} THEN NULL ELSE verified_by END,
         review_note         = CASE WHEN ${VERIFICATION_STALE} OR ${SCHOOL_SENT_BACK} THEN NULL ELSE review_note END,
         organizer_signature = CASE WHEN ${VERIFICATION_STALE} THEN NULL ELSE organizer_signature END,
         -- What the supervisor vouched for described the old facts too (#1526).
         endorsed_skills     = CASE WHEN ${VERIFICATION_STALE} THEN NULL ELSE endorsed_skills END,
         -- An imported log's signed attestation described the old facts too.
         import_attestation  = CASE WHEN ${VERIFICATION_STALE} THEN NULL ELSE import_attestation END
       WHERE id = $11
       RETURNING verification_status, to_char(date, 'YYYY-MM-DD') AS date, activity, category, hours, location, org_name, task_id`,
      [date || null, activity || null, category || null, hoursNum, notes || null, location || null, orgName || null, supervisorName || null, emailHash(supervisorEmail), taskId || null, req.params.id, customFields !== undefined, customFieldValues ? JSON.stringify(customFieldValues) : null, signoff.hasStudentSignature, signoff.formSubmitted, signoff.supervisorSignedInPerson, cleared, String(reflection || '').trim() || null, Object.hasOwn(req.body, 'skills'), patchSkills.length ? patchSkills : null, proofLinkSent, proofLink.url, Object.hasOwn(req.body, 'impact'), patchImpact ? JSON.stringify(patchImpact) : null],
    )
    // An edit that undid an approval or a send-back goes in the history (#638).
    if (['approved', 'rejected'].includes(existing.verification_status) && updated[0]?.verification_status === 'none') {
      recordLogEvent({ logId: req.params.id, event: 'reset', byKind: 'student', byUserId: req.auth.sub })
    }
    // Webhooks (#1386): hours.updated when something the API shows changed.
    const after = updated[0]
    if (after && ['date', 'activity', 'category', 'location', 'org_name', 'task_id', 'verification_status'].some((k) => (after[k] ?? null) !== (existing[k] ?? null))
      || (after && Number(after.hours) !== Number(existing.hours))) {
      emitHours('hours.updated', req.params.id)
    }
    // An edit can bring an entry under an auto-approve rule too (#706).
    let autoApproved = false
    if (updated[0]?.verification_status === 'none') {
      const resolved = await policyForUser(req.auth.sub).catch(() => null)
      autoApproved = await applyAutoApprove(resolved?.policy || null, req.params.id).catch(() => false)
    }
    return res.json({ ok: true, ...(autoApproved ? { autoApproved: true, verificationStatus: 'approved' } : {}) })
  } catch (error) {
    console.error('log update failed:', error)
    return res.status(500).json({ error: 'Could not update log.' })
  }
})

router.delete('/:id', limiter, requireDb, requireAuth(), async (req, res) => {
  try {
    const { rows } = await query(`SELECT user_id, to_char(date, 'YYYY-MM-DD') AS date FROM logs WHERE id = $1`, [req.params.id])
    if (rows.length === 0) return res.status(404).json({ error: 'Log not found.' })
    if (rows[0].user_id !== req.auth.sub) return res.status(403).json({ error: 'Not allowed.' })
    const resolved = await policyForUser(req.auth.sub)
    if (resolved && isLockedDate(resolved.policy, rows[0].date)) {
      return res.status(403).json({ error: lockedMessage(resolved.policy), locked: true })
    }

    // Before the delete: the history row copies the entry's details from it,
    // and so does the hours.deleted webhook (#1386).
    await recordLogEvent({ logId: req.params.id, event: 'deleted', byKind: 'student', byUserId: req.auth.sub })
    await emitHours('hours.deleted', req.params.id)
    await query('DELETE FROM logs WHERE id = $1', [req.params.id])
    return res.json({ ok: true })
  } catch (error) {
    console.error('log delete failed:', error)
    return res.status(500).json({ error: 'Could not delete log.' })
  }
})

// A user's logs are readable by the user themself, or a parent linked to them.
// Who may read a user's logs, and from when. The user sees all of their own
// (`since` null). A linked parent sees only entries logged from the moment
// they linked: students are told a link code shares their hours "from that
// point onward" and earlier entries stay private, so every parent read path
// — this route, the organizer-signatures one, proof downloads
// (server/routes/storage.js) and the weekly digest (server/digest.js) —
// applies the same cut-off. Returns null when the caller may not read them.
async function logReadScope(req, userId) {
  if (req.auth.sub === userId) return { since: null, self: true }
  if (req.auth.role !== 'parent') return null
  // From the link date, or earlier if the student chose to share (#905).
  const { rows } = await query(
    'SELECT COALESCE(visible_from, created_at) AS since FROM parent_child_links WHERE parent_id = $1 AND child_id = $2',
    [req.auth.sub, userId],
  )
  return rows[0] ? { since: rows[0].since, self: false } : null
}

// Read a user's logs — the caller themself, or a parent linked to them.
router.get('/:userId', limiter, requireDb, requireAuth(), async (req, res) => {
  const { userId } = req.params
  try {
    const scope = await logReadScope(req, userId)
    if (!scope) return res.status(403).json({ error: 'Not allowed.' })

    // `date` is a DATE column: pg parses it into a JS Date, which res.json
    // serializes as "2024-01-06T00:00:00.000Z". Clients key calendars and
    // <input type="date"> on the plain "YYYY-MM-DD" string, so format it here.
    const { rows } = await query(
      // proof_key itself is never returned: it is only useful with a minted
      // URL, and every mint is audited. Callers just need to know one exists.
      `SELECT id, to_char(date, 'YYYY-MM-DD') AS date, activity, category, hours, notes, location, org_name, supervisor_name, verification_status, task_id, created_at,
               -- A school's review (#591): its note, and that the school decided.
               review_note,
               EXISTS (SELECT 1 FROM users v WHERE v.id = logs.verified_by AND v.role IN ('school', 'school_staff')) AS reviewed_by_school,
               -- Reflections are private to the student, never shown to a linked parent.
               CASE WHEN $4::boolean THEN reflection END AS reflection,
               -- Skills (#605) are private to the student too.
               CASE WHEN $4::boolean THEN skills END AS skills,
               -- Skills a supervisor vouched for (#1526).
               CASE WHEN $4::boolean THEN endorsed_skills END AS endorsed_skills,
               -- What came of it (#1528): the student's own, like skills.
               CASE WHEN $4::boolean THEN impact END AS impact,
               (proof_key IS NOT NULL OR proof_link IS NOT NULL) AS has_proof, proof_mime, proof_link, imported_transcript_id, custom_fields,
               student_signed, form_submitted, supervisor_signed_in_person,
               (organizer_signature IS NOT NULL) AS organizer_signed,
               -- Whether the caller (a linked parent) already cheered this one (#514).
               EXISTS (SELECT 1 FROM log_cheers c WHERE c.log_id = logs.id AND c.parent_id = $3) AS cheered_by_me,
               -- A parent confirmed it (#677), for K–5.
               parent_confirmed_name, parent_confirmed_at
       FROM logs WHERE user_id = $1 AND ($2::timestamptz IS NULL OR created_at >= $2)
       ORDER BY logs.date DESC, created_at DESC`,
      [userId, scope.since, req.auth.sub, scope.self],
    )
    return res.json({
      logs: rows.map(({ endorsed_skills, has_proof, proof_mime, proof_link, imported_transcript_id, custom_fields, student_signed, form_submitted, supervisor_signed_in_person, organizer_signed, cheered_by_me, review_note, reviewed_by_school, parent_confirmed_name, parent_confirmed_at, ...log }) => ({
        ...log,
        reviewNote: review_note || null,
        endorsedSkills: endorsed_skills || [],
        reviewedBySchool: reviewed_by_school,
        cheeredByMe: cheered_by_me,
        parentConfirmedName: parent_confirmed_name || null,
        parentConfirmedAt: parent_confirmed_at || null,
        // Only whether one exists: the image is fetched separately, for the
        // entries a device doesn't have yet (GET /:userId/organizer-signatures).
        organizerSigned: organizer_signed,
        supervisorSignedInPerson: supervisor_signed_in_person,
        hasProof: has_proof,
        studentSigned: student_signed,
        formSubmitted: form_submitted,
        proofMime: proof_mime,
        proofLink: proof_link || null,
        importedTranscriptId: imported_transcript_id,
        customFields: custom_fields || null,
      })),
    })
  } catch (error) {
    console.error('log fetch failed:', error)
    return res.status(500).json({ error: 'Could not fetch logs.' })
  }
})

// Task organizers' signatures for the given entries. Kept out of the list
// above: each is an image of up to 200KB, and a device pulling logs after
// sign-in only needs them for entries it doesn't already hold.
const MAX_SIGNATURE_IDS = 200

router.get('/:userId/organizer-signatures', limiter, requireDb, requireAuth(), async (req, res) => {
  const { userId } = req.params
  const ids = String(req.query.ids || '').split(',').map((id) => id.trim()).filter(Boolean).slice(0, MAX_SIGNATURE_IDS)
  if (ids.length === 0) return res.json({ signatures: {} })
  try {
    const scope = await logReadScope(req, userId)
    if (!scope) return res.status(403).json({ error: 'Not allowed.' })
    const { rows } = await query(
      `SELECT id, organizer_signature FROM logs
        WHERE user_id = $1 AND id = ANY($2::text[]) AND organizer_signature IS NOT NULL
          AND ($3::timestamptz IS NULL OR created_at >= $3)`,
      [userId, ids, scope.since],
    )
    return res.json({ signatures: Object.fromEntries(rows.map((r) => [r.id, r.organizer_signature])) })
  } catch (error) {
    console.error('organizer signature fetch failed:', error)
    return res.status(500).json({ error: 'Could not fetch signatures.' })
  }
})

export default router
