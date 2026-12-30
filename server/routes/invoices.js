import express from 'express'
import rateLimit from '../limiter.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { query, hasDatabase, getPool } from '../db.js'
import { uid } from '../ids.js'
import { requireAuth } from '../auth.js'
import { requireAuthOrSchoolBilling } from '../limitedAccess.js'
import { sendEmail, emailFooterHtml, paymentInstructionsHtml, emailApiBase } from '../email.js'
import { getPaymentInstructions, getPromoOffer, countPromoRedemptions } from './settings.js'
import { promoAppliesTo, applyPromoAmount, promoLabel, promoRemaining, readCharges, invoiceCharges } from '../promo.js'
import { markReferralEarned, earnedCredits } from './referral.js'
import { escapeHtml } from '../html.js'
import { et, emailLang, DATE_LOCALES } from '../emailStrings.js'
import { langOfEmail } from '../recipientLang.js'
import { stripeEnabled, checkoutParams, createCheckoutSession, verifyStripeSignature, paidCheckout, toCents } from '../stripe.js'
import { emailMainAdmin } from '../adminPermissions.js'
import { etn } from '../adminEmailLang.js'
import { recordAudit, AUDIT } from '../audit.js'
import { csvCell } from '../../src/lib/csv.js'
import { requireOwnerOk } from '../approvals.js'
import { requireCronKey, cronLimiter } from '../cronAuth.js'
import { reminderStage, reminderSubject, reminderIntro } from '../invoiceReminders.js'
import { payAheadPlan, readPayAheadDiscount, shortDate, MAX_OPEN_AHEAD } from '../payAhead.js'
import { CLAIM_DAYS, WARN_DAYS, NEEDS_CLAIM_SQL, DEADLINE_SQL, LOCK_PAY_AHEAD_MISSED, PENDING_ALERT_DAYS } from '../payAheadDeadline.js'
import { requireMainAdmin } from './adminTeam.js'
import { readClaim, readRejectNote } from '../invoiceClaims.js'
import { readStatement, matchStatement } from '../statementMatch.js'
import { refundPlan, readCancelOn, lineText, REFUND_LINK_DAYS, REFUND_NOTE_MAX } from '../refundPlan.js'
import { paidInvoicesPdf, refundStatementPdf } from '../refundPdf.js'
import crypto from 'crypto'
import { moneyByMonth, owed, expectedRenewals } from '../moneySummary.js'
import { orgPlanSummary } from '../orgDistrict.js'

const router = express.Router()

// Shared across every route in this file, including reads — see the same
// note in school.js's `limiter`.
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

const ENTITY_TABLES = { school: 'schools', organization: 'organizations' }
const BILLING_PERIOD_LABELS = { monthly: '/ month', yearly: '/ year', one_time: 'one-time' }

// Mirrors paymentNoticeHtml in server/routes/school.js, but for a single
// numbered invoice rather than a free-text payment notice.
function invoiceNoticeHtml({ entityType, entityName, accountCode, invoiceNumber, poNumber, amount, subtotal, discountLabel, billingPeriod, dueDate, description, paymentInstructions, charges, intro = null, lang = 'en' }) {
  const t = (text, vars) => et(lang, text, vars)
  const dashboardLink = `${process.env.FRONTEND_URL || ''}${entityType === 'organization' ? '/organization/dashboard' : '/school/dashboard/setup/billing'}`
  const dueDateStr = dueDate ? new Date(dueDate).toLocaleDateString(DATE_LOCALES[emailLang(lang)], { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }) : null
  const periodLabel = BILLING_PERIOD_LABELS[billingPeriod] ? t(BILLING_PERIOD_LABELS[billingPeriod]) : ''
  const row = (label, value) => `<tr><td><strong>${label}</strong></td><td>${value}</td></tr>`
  return [
    `<p>${t('Hi {name},', { name: escapeHtml(entityName) })}</p>`,
    `<p>${escapeHtml(intro || t('You have a new invoice from VolunTrack.'))}</p>`,
    `<table cellpadding="4" cellspacing="0">`,
    row(t('Invoice'), escapeHtml(invoiceNumber)),
    accountCode ? row(t('Account ID'), escapeHtml(accountCode)) : '',
    poNumber ? row(t('Purchase order'), escapeHtml(poNumber)) : '',
    discountLabel ? row(t('Subtotal'), `$${Number(subtotal).toFixed(2)}`) : '',
    discountLabel ? row(t('Discount'), `−$${(Number(subtotal) - Number(charges?.priceTotal ?? amount)).toFixed(2)} (${escapeHtml(discountLabel)})`) : '',
    // Fee lines and tax (#968).
    charges && !discountLabel ? row(t('Price'), `$${Number(charges.priceTotal).toFixed(2)}`) : '',
    ...(charges?.fees || []).map((f) => row(escapeHtml(f.label), `$${Number(f.amount).toFixed(2)}`)),
    charges?.taxPercent ? row(t('Tax ({n}%)', { n: Number(charges.taxPercent) }), `$${Number(charges.taxAmount).toFixed(2)}`) : '',
    row(discountLabel || charges ? t('Total due') : t('Amount'), `$${Number(amount).toFixed(2)}${periodLabel ? ' ' + escapeHtml(periodLabel) : ''}`),
    dueDateStr ? row(t('Due date'), dueDateStr) : '',
    `</table>`,
    description ? `<p>${escapeHtml(description).replace(/\n/g, '<br>')}</p>` : '',
    paymentInstructionsHtml(paymentInstructions, accountCode, lang),
    `<p>${t('View your account and submit payment confirmation from your dashboard: {link}', { link: `<a href="${dashboardLink}">${dashboardLink}</a>` })}</p>`,
    emailFooterHtml(lang),
  ].join('')
}

// Create and send an invoice to a school or organization (admin only).
// The event-code discount (#907) an account can still use: its code has a
// percent off and this would be its first (non-void) invoice. → null or
// { code, percentOff, teamMember, eventName }.
async function eventOfferFor(entityType, entityId) {
  const table = ENTITY_TABLES[entityType]
  if (!table) return null
  const { rows } = await query(
    `SELECT e.code, e.percent_off, e.team_member, e.event_name FROM ${table} t JOIN event_codes e ON e.id = t.event_code_id
      WHERE t.id = $1 AND e.percent_off IS NOT NULL`,
    [entityId],
  )
  if (!rows[0]) return null
  const { rows: prior } = await query(
    `SELECT 1 FROM invoices WHERE entity_type = $1 AND entity_id = $2 AND status <> 'void' LIMIT 1`,
    [entityType, entityId],
  )
  if (prior.length) return null
  return { code: rows[0].code, percentOff: Number(rows[0].percent_off), teamMember: rows[0].team_member, eventName: rows[0].event_name }
}

// A request the admin can correct; the message is shown to them.
class InvoiceProblem extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

// Checks an invoice request and works out what it would charge, without
// writing anything. Sending and previewing (#942) both go through here, so a
// preview shows exactly what Send would bill.
async function priceInvoice(body) {
  const entityType = String(body.entityType || '')
  const entityId = String(body.entityId || '')
  const amount = Number(body.amount)
  const description = body.description ? String(body.description).trim() : null
  const dueDate = body.dueDate ? String(body.dueDate).trim() : null
  const billingPeriod = body.billingPeriod ? String(body.billingPeriod).trim() : null
  const poNumber = body.poNumber ? String(body.poNumber).trim() : null
  const wantsPromo = body.applyPromo === true
  // The discount of the event code this account signed up or upgraded with (#907).
  const wantsEvent = body.applyEventCode === true
  // The referral credit this invoice spends, if any. Mutually exclusive with
  // the join offer: an invoice carries one discount, never two compounded.
  const referralCreditId = body.referralCreditId ? String(body.referralCreditId) : null
  // A percent coupon this account redeemed and hasn't spent yet (#966).
  const wantsCoupon = body.applyCoupon === true

  const table = ENTITY_TABLES[entityType]
  if (!table) throw new InvoiceProblem(400, 'entityType must be school or organization.')
  if (!entityId) throw new InvoiceProblem(400, 'entityId is required.')
  if (!Number.isFinite(amount) || amount <= 0) throw new InvoiceProblem(400, 'A valid amount is required.')
  if (!description) throw new InvoiceProblem(400, 'A description is required.')
  if (billingPeriod && !['monthly', 'yearly', 'one_time'].includes(billingPeriod)) {
    throw new InvoiceProblem(400, 'Invalid billing period.')
  }
  if (poNumber && poNumber.length > 64) throw new InvoiceProblem(400, 'Purchase order number is too long.')
  if ([wantsPromo, Boolean(referralCreditId), wantsEvent, wantsCoupon].filter(Boolean).length > 1) {
    throw new InvoiceProblem(400, 'An invoice carries one discount: the join offer, a referral credit, the event code or a coupon.')
  }

  const { rows: entityRows } = await query(`SELECT name, contact_email, account_code FROM ${table} WHERE id = $1`, [entityId])
  if (entityRows.length === 0) throw new InvoiceProblem(404, 'Not found.')
  const entity = entityRows[0]

  // The discount is decided here, never taken from the request: the client
  // sends "apply the offer", not "charge this much off". A stale admin tab
  // whose offer has since been edited or ended bills the current terms.
  let total = amount
  let subtotal = null
  let discountPercent = null
  let discountLabel = null
  let discountCode = null
  let referralId = null
  if (referralCreditId) {
    // Re-resolved from the referrer's own earned credits rather than trusted
    // from the request, so a stale tab can't spend a credit that belongs to
    // somebody else or has already been redeemed.
    const credits = await earnedCredits(entityType, entityId)
    const credit = credits.find((c) => c.id === referralCreditId)
    if (!credit) throw new InvoiceProblem(409, 'That referral credit is no longer available.')
    // NUMERIC comes back from pg as a string, so "10.00% off" without this.
    const percent = Number(credit.percent_off)
    const applied = applyPromoAmount(amount, percent)
    subtotal = applied.subtotal
    total = applied.total
    discountPercent = percent
    referralId = credit.id
    discountLabel = `Referral credit — ${percent}% off for referring ${credit.referred_name || 'a new customer'}`
  }
  if (wantsPromo) {
    const offer = await getPromoOffer()
    const { rows: priorRows } = await query(
      `SELECT 1 FROM invoices WHERE entity_type = $1 AND entity_id = $2 AND status <> 'void' LIMIT 1`,
      [entityType, entityId],
    )
    const check = promoAppliesTo(offer, {
      entityType,
      billingPeriod,
      isFirstInvoice: priorRows.length === 0,
      redemptionsUsed: await countPromoRedemptions(offer.code),
    })
    if (!check.eligible) throw new InvoiceProblem(409, check.reason)
    const applied = applyPromoAmount(amount, offer.percentOff)
    subtotal = applied.subtotal
    total = applied.total
    discountPercent = offer.percentOff
    discountCode = offer.code || null
    discountLabel = offer.headline ? `${offer.headline} — ${promoLabel(offer)}` : promoLabel(offer)
  }

  if (wantsEvent) {
    const ev = await eventOfferFor(entityType, entityId)
    if (!ev) throw new InvoiceProblem(409, 'This account has no event-code discount, or it already had its first invoice.')
    const applied = applyPromoAmount(amount, ev.percentOff)
    subtotal = applied.subtotal
    total = applied.total
    discountPercent = ev.percentOff
    discountCode = ev.code
    discountLabel = `${ev.eventName || 'Event'} offer — ${ev.percentOff}% off (code ${ev.code})`
  }

  let couponId = null
  if (wantsCoupon) {
    // Re-resolved here, never taken from the request (#966).
    const coupon = await waitingCoupon(entityType, entityId)
    if (!coupon) throw new InvoiceProblem(409, 'This account has no coupon waiting for an invoice.')
    const percent = Number(coupon.percent_off)
    const applied = applyPromoAmount(amount, percent)
    subtotal = applied.subtotal
    total = applied.total
    discountPercent = percent
    discountLabel = `Coupon — ${percent >= 100 ? 'free' : `${percent}% off`}${coupon.note ? ` (${coupon.note})` : ''}`
    couponId = coupon.id
  }

  // Fee lines and tax (#968), after the discount: tax is on the discounted
  // price plus the fees.
  const asked = readCharges(body.fees, body.taxPercent)
  if (asked.error) throw new InvoiceProblem(400, asked.error)
  let charges = null
  if (asked.fees.length || asked.taxPercent) {
    const c = invoiceCharges(total, asked.fees, asked.taxPercent)
    charges = { priceTotal: c.priceTotal, fees: c.fees, taxPercent: c.taxPercent, taxAmount: c.taxAmount }
    total = c.total
  }

  return {
    entityType, entityId, entity, amount, description, dueDate, billingPeriod, poNumber,
    total, subtotal, discountPercent, discountLabel, discountCode, referralId, couponId, charges,
  }
}

// The oldest percent coupon this account redeemed that no invoice has used (#966).
async function waitingCoupon(entityType, entityId) {
  const { rows } = await query(
    `SELECT id, percent_off, note, code_hint FROM customer_coupons
      WHERE entity_type = $1 AND entity_id = $2 AND kind = 'percent' AND status = 'redeemed' AND applied_invoice_id IS NULL
      ORDER BY redeemed_at LIMIT 1`,
    [entityType, entityId],
  )
  return rows[0] ? { ...rows[0], percent_off: Number(rows[0].percent_off) } : null
}

function invoiceFailed(res, error, what) {
  if (error instanceof InvoiceProblem) return res.status(error.status).json({ error: error.message })
  console.error(`${what} failed:`, error)
  return res.status(500).json({ error: `Could not ${what}.` })
}

// The email for a priced invoice: sent as is, and shown in the preview.
function invoiceEmail(p, invoiceNumber, paymentInstructions, lang = 'en') {
  return {
    subject: et(lang, 'Invoice {number} from VolunTrack', { number: invoiceNumber }),
    html: invoiceNoticeHtml({
      lang,
      entityType: p.entityType,
      entityName: p.entity.name,
      accountCode: p.entity.account_code,
      invoiceNumber,
      poNumber: p.poNumber,
      amount: p.total,
      subtotal: p.subtotal,
      discountLabel: p.discountLabel,
      billingPeriod: p.billingPeriod,
      dueDate: p.dueDate,
      description: p.description,
      paymentInstructions,
      charges: p.charges,
    }),
  }
}

// What an invoice would look like (#942). Nothing is created, numbered, spent
// or emailed; the admin panel draws the PDF from this.
router.post('/admin/preview', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const p = await priceInvoice(req.body)
    return res.json({
      preview: {
        entityName: p.entity.name,
        accountCode: p.entity.account_code,
        contactEmail: p.entity.contact_email || null,
        amount: p.total,
        subtotal: p.subtotal,
        discountLabel: p.discountLabel,
        billingPeriod: p.billingPeriod,
        description: p.description,
        dueDate: p.dueDate,
        poNumber: p.poNumber,
        charges: p.charges,
      },
      email: {
        to: p.entity.contact_email || 'No contact email on file, so nothing would be emailed',
        note: 'The real email has the invoice number here instead of PREVIEW.',
        ...invoiceEmail(p, 'PREVIEW', await getPaymentInstructions()),
      },
    })
  } catch (error) {
    return invoiceFailed(res, error, 'preview the invoice')
  }
})

router.post('/admin', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const priced = await priceInvoice(req.body)
    const {
      entityType, entityId, entity, description, dueDate, billingPeriod, poNumber,
      total, subtotal, discountPercent, discountLabel, discountCode, referralId, couponId, charges,
    } = priced

    const { rows: seqRows } = await query(`SELECT nextval('invoice_number_seq') AS n`)
    const invoiceNumber = `INV-${String(seqRows[0].n).padStart(6, '0')}`
    const id = uid('invc')

    await query(
      `INSERT INTO invoices (id, invoice_number, entity_type, entity_id, amount, subtotal, discount_percent, discount_label, discount_code, referral_id, billing_period, description, due_date, po_number, status, charges)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'sent', $15)`,
      [id, invoiceNumber, entityType, entityId, total, subtotal, discountPercent, discountLabel, discountCode, referralId, billingPeriod, description, dueDate || null, poNumber, charges ? JSON.stringify(charges) : null],
    )
    await query(
      `INSERT INTO payment_events (id, entity_type, entity_id, event_type, amount, invoice_id) VALUES ($1, $2, $3, 'invoice_sent', $4, $5)`,
      [uid('pev'), entityType, entityId, total, id],
    )

    if (referralId) {
      // Guarded on status so a double-submit can't spend the same credit twice.
      await query(
        `UPDATE referrals SET status = 'redeemed', redeemed_invoice_id = $1 WHERE id = $2 AND status = 'earned'`,
        [id, referralId],
      )
    }
    if (couponId) {
      // Guarded so a double-submit can't spend the same coupon on two invoices.
      await query(`UPDATE customer_coupons SET applied_invoice_id = $1 WHERE id = $2 AND applied_invoice_id IS NULL`, [id, couponId])
    }
    // Being invoiced is what turns whoever referred this customer from a signup
    // into a real reward — until now their credit was only pending.
    await markReferralEarned(entityType, entityId)

    const hasContactEmail = Boolean(entity.contact_email)
    let emailSent = false
    if (hasContactEmail) {
      const result = await sendEmail({
        to: entity.contact_email,
        ...invoiceEmail(priced, invoiceNumber, await getPaymentInstructions(), await langOfEmail(entity.contact_email)),
      })
      emailSent = result.sent
    }

    return res.status(201).json({
      invoice: { id, invoiceNumber, entityType, entityId, amount: total, subtotal, discountPercent, discountLabel, discountCode, referralId, billingPeriod, description, dueDate, poNumber, charges, status: 'sent', emailSent, hasContactEmail },
    })
  } catch (error) {
    return invoiceFailed(res, error, 'create invoice')
  }
})

// GET /api/invoices/admin/money (#1333) — the main admin's Money page: money
// in (less refunds sent) by Chicago month, what's owed, and renewals expected
// in the next 3 months. Test accounts (@test.com contacts) are left out.
router.get('/admin/money', limiter, requireDb, requireAuth('admin'), requireMainAdmin, async (_req, res) => {
  try {
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' })
    const REAL = (alias) => `NOT EXISTS (SELECT 1 FROM schools xs WHERE ${alias}.entity_type = 'school' AND xs.id = ${alias}.entity_id AND xs.contact_email ILIKE '%@test.com')
      AND NOT EXISTS (SELECT 1 FROM organizations xo WHERE ${alias}.entity_type = 'organization' AND xo.id = ${alias}.entity_id AND xo.contact_email ILIKE '%@test.com')`
    const [{ rows: paid }, { rows: refunds }, { rows: open }, { rows: accounts }] = await Promise.all([
      query(`SELECT to_char(i.paid_at AT TIME ZONE 'America/Chicago', 'YYYY-MM-DD') AS day, i.amount
             FROM invoices i WHERE i.status = 'paid' AND i.paid_at >= now() - interval '13 months' AND ${REAL('i')}`),
      query(`SELECT to_char(r.refunded_at AT TIME ZONE 'America/Chicago', 'YYYY-MM-DD') AS day, r.amount
             FROM refund_requests r WHERE r.status = 'refunded' AND r.refunded_at >= now() - interval '13 months' AND ${REAL('r')}`),
      query(`SELECT i.amount, to_char(i.due_date, 'YYYY-MM-DD') AS due_date FROM invoices i WHERE i.status = 'sent' AND ${REAL('i')}`),
      query(`SELECT 'school' AS kind, s.id, s.name, to_char(s.payment_due_date, 'YYYY-MM-DD') AS due, s.price_amount, s.price_period,
                    false AS per_school, 0 AS schools,
                    EXISTS (SELECT 1 FROM invoices i WHERE i.entity_type = 'school' AND i.entity_id = s.id AND i.status = 'sent') AS invoiced
             FROM schools s
             WHERE s.payment_status = 'paid' AND s.payment_due_date IS NOT NULL AND s.plan IS DISTINCT FROM 'club'
               AND s.organization_id IS NULL AND s.trial_ends_at IS NULL AND COALESCE(s.contact_email, '') NOT ILIKE '%@test.com'
             UNION ALL
             SELECT 'organization', o.id, o.name, to_char(o.payment_due_date, 'YYYY-MM-DD'), o.price_amount, o.price_period,
                    COALESCE(o.price_per_school, false), (SELECT COUNT(*)::int FROM schools s WHERE s.organization_id = o.id),
                    EXISTS (SELECT 1 FROM invoices i WHERE i.entity_type = 'organization' AND i.entity_id = o.id AND i.status = 'sent')
             FROM organizations o
             WHERE o.payment_status = 'paid' AND o.payment_due_date IS NOT NULL AND o.trial_ends_at IS NULL
               AND COALESCE(o.contact_email, '') NOT ILIKE '%@test.com'`),
    ])
    return res.json({
      today,
      ...moneyByMonth(paid, refunds, today),
      owed: owed(open, today),
      renewals: expectedRenewals(accounts, today),
      refundsToSend: (await query(`SELECT COUNT(*)::int AS n, COALESCE(SUM(amount), 0) AS total FROM refund_requests r WHERE r.status = 'confirmed' AND ${REAL('r')}`)).rows[0],
    })
  } catch (error) {
    console.error('money page failed:', error)
    return res.status(500).json({ error: 'Could not load the money page.' })
  }
})

// GET /api/invoices/admin/export — every invoice as a CSV (#1160), with the
// school's or organization's name, for the books. Schools area; audited.
export function invoicesCsv(rows) {
  const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '')
  const header = ['Invoice', 'Customer', 'Type', 'Amount', 'List price', 'Discount', 'Status', 'Billing period', 'Description', 'Sent', 'Due', 'Paid', 'Paid by', 'PO number']
  const lines = [header, ...rows.map((r) => [
    r.invoice_number || r.id, r.customer || '(deleted)', r.entity_type === 'organization' ? 'Organization' : 'School',
    Number(r.amount).toFixed(2), r.subtotal != null ? Number(r.subtotal).toFixed(2) : '', r.discount_label || '',
    r.status, r.billing_period || '', r.description || '', day(r.created_at), r.due_date ? String(r.due_date).slice(0, 10) : '', day(r.paid_at), r.paid_via || '', r.po_number || '',
  ])]
  return '\uFEFF' + lines.map((l) => l.map(csvCell).join(',')).join('\r\n')
}
router.get('/admin/export', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT i.*, to_char(i.due_date, 'YYYY-MM-DD') AS due_date, COALESCE(s.name, o.name) AS customer
         FROM invoices i
         LEFT JOIN schools s ON i.entity_type = 'school' AND s.id = i.entity_id
         LEFT JOIN organizations o ON i.entity_type = 'organization' AND o.id = i.entity_id
        ORDER BY i.created_at DESC`,
    )
    recordAudit(req, { action: AUDIT.INVOICES_EXPORTED, meta: { rows: rows.length } })
    res.set('Content-Type', 'text/csv; charset=utf-8')
    res.set('Content-Disposition', `attachment; filename="voluntrack-invoices-${new Date().toISOString().slice(0, 10)}.csv"`)
    res.set('Cache-Control', 'no-store')
    return res.send(invoicesCsv(rows))
  } catch (error) {
    console.error('invoice export failed:', error.message)
    return res.status(500).json({ error: 'Could not export the invoices.' })
  }
})

// Whether the running offer can be put on this entity's next invoice, so the
// admin panel can show the checkbox with the real reason it is unavailable
// rather than guessing. Advisory only — POST /admin re-checks before charging.
router.get('/admin/:entityType/:entityId/promo', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const { entityType, entityId } = req.params
  if (!ENTITY_TABLES[entityType]) return res.status(400).json({ error: 'Invalid entity type.' })
  try {
    const offer = await getPromoOffer()
    const { rows } = await query(
      `SELECT 1 FROM invoices WHERE entity_type = $1 AND entity_id = $2 AND status <> 'void' LIMIT 1`,
      [entityType, entityId],
    )
    const isFirstInvoice = rows.length === 0
    const redemptionsUsed = await countPromoRedemptions(offer.code)
    // Billing period is left out: the admin can still change it in the form,
    // so the client re-runs promoAppliesTo() against the period it has.
    const { eligible, reason } = promoAppliesTo(offer, { entityType, isFirstInvoice, redemptionsUsed })
    return res.json({
      offer: offer.enabled ? offer : null,
      isFirstInvoice,
      redemptionsUsed,
      remaining: promoRemaining(offer, redemptionsUsed),
      eligible,
      reason,
      // Referral credits this customer has earned by sending someone else our
      // way, spendable on this invoice instead of the join offer.
      credits: await earnedCredits(entityType, entityId),
      eventOffer: await eventOfferFor(entityType, entityId),
      // A percent coupon the account redeemed, waiting for this invoice (#966).
      coupon: await waitingCoupon(entityType, entityId),
    })
  } catch (error) {
    console.error('promo eligibility failed:', error)
    return res.status(500).json({ error: 'Could not check the offer.' })
  }
})

// Merged invoice + manual-status-change timeline for one school/org (admin only).
router.get('/admin/:entityType/:entityId/history', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const { entityType, entityId } = req.params
  if (!ENTITY_TABLES[entityType]) return res.status(400).json({ error: 'Invalid entity type.' })
  try {
    const { rows } = await query(
      `SELECT e.id, e.event_type, e.amount, e.notes, e.created_at,
              i.id AS invoice_id, i.invoice_number, i.status AS invoice_status, i.due_date, i.description, i.billing_period,
              i.subtotal, i.discount_percent, i.discount_label, i.discount_code, i.referral_id, i.po_number, i.charges, i.paid_at,
              i.amount AS invoice_amount, i.pay_ahead, to_char(i.period_start, 'YYYY-MM-DD') AS period_start, to_char(i.period_end, 'YYYY-MM-DD') AS period_end,
              i.claim_ref, i.claimed_at, i.claim_batch, i.claim_rejected_at, i.claim_reject_note, i.payment_pending_at, to_char(i.claim_paid_on, 'YYYY-MM-DD') AS claim_paid_on, i.claim_paid_time,
              (SELECT string_agg(o.invoice_number, ', ' ORDER BY o.invoice_number) FROM invoices o WHERE o.claim_batch = i.claim_batch AND o.id <> i.id) AS claim_with,
              (SELECT COUNT(*)::int FROM invoices o WHERE o.claim_batch = i.claim_batch AND o.id <> i.id AND o.status = 'sent' AND o.claimed_at IS NOT NULL AND o.claim_rejected_at IS NULL) AS claim_waiting_with
       FROM payment_events e
       LEFT JOIN invoices i ON i.id = e.invoice_id
       WHERE e.entity_type = $1 AND e.entity_id = $2
       ORDER BY e.created_at DESC
       LIMIT 100`,
      [entityType, entityId],
    )
    // Reminders sent for these invoices (#1269), noted on each one.
    const ids = [...new Set(rows.map((r) => r.invoice_id).filter(Boolean))]
    const { rows: rem } = ids.length
      ? await query(`SELECT invoice_id, stage, sent_at, sent_to, status FROM invoice_reminders WHERE invoice_id = ANY($1::text[]) ORDER BY sent_at`, [ids])
      : { rows: [] }
    const { rows: [ent] } = await query(`SELECT invoice_reminders_off, pay_together FROM ${ENTITY_TABLES[entityType]} WHERE id = $1`, [entityId])
    const by = {}
    for (const r of rem) (by[r.invoice_id] ||= []).push({ stage: r.stage, sentAt: r.sent_at, to: r.sent_to, status: r.status })
    const { rows: refunds } = await query(
      `SELECT id, refund_number, to_char(cancel_on, 'YYYY-MM-DD') AS cancel_on, amount, lines, status, created_at, expires_at, confirmed_at, refunded_at, refund_note
       FROM refund_requests WHERE entity_type = $1 AND entity_id = $2 ORDER BY created_at DESC LIMIT 20`,
      [entityType, entityId],
    )
    return res.json({ events: rows.map((r) => ({ ...r, reminders: r.invoice_id ? by[r.invoice_id] || [] : [] })), remindersOff: Boolean(ent?.invoice_reminders_off), payTogether: Boolean(ent?.pay_together), refunds })
  } catch (error) {
    console.error('invoice history failed:', error)
    return res.status(500).json({ error: 'Could not fetch payment history.' })
  }
})

// ---- Invoice reminders (#1269) ----

/**
 * Emails each unpaid invoice's reminder for today (3 days before, the due
 * day, 7 days after; see invoiceReminders.js), unless the customer turned
 * them off or has no contact email. Each is claimed in invoice_reminders
 * before sending (so two runs can't both send it) and handed back if the
 * send fails. @test.com addresses are logged, not emailed. Counts only.
 */
export async function sendInvoiceReminders({ dryRun = false } = {}) {
  const { rows: [t] } = await query(`SELECT to_char((now() AT TIME ZONE 'America/Chicago')::date, 'YYYY-MM-DD') AS d`)
  const today = t.d
  const { rows } = await query(
    `SELECT i.*, to_char(i.due_date, 'YYYY-MM-DD') AS due_s, e.name, e.contact_email, e.account_code, e.invoice_reminders_off,
            e.renewal_stopped_at, to_char(e.payment_due_date, 'YYYY-MM-DD') AS paid_through
       FROM invoices i
       JOIN (SELECT 'school' AS kind, id, name, contact_email, account_code, invoice_reminders_off, renewal_stopped_at, payment_due_date FROM schools
             UNION ALL SELECT 'organization', id, name, contact_email, account_code, invoice_reminders_off, renewal_stopped_at, payment_due_date FROM organizations) e
         ON e.kind = i.entity_type AND e.id = i.entity_id
      WHERE i.status = 'sent' AND i.due_date IS NOT NULL
        AND i.due_date BETWEEN (now() AT TIME ZONE 'America/Chicago')::date - 30 AND (now() AT TIME ZONE 'America/Chicago')::date + 3`,
  )
  const out = { checked: rows.length, due: 0, sent: 0, skipped: 0, failed: 0 }
  let instructions = null
  for (const inv of rows) {
    const stage = reminderStage(inv.due_s, today)
    if (!stage) continue
    if (inv.invoice_reminders_off || !inv.contact_email) { out.skipped++; continue }
    // Stopped renewing: no reminders for a period after the one they paid for.
    if (inv.renewal_stopped_at && (inv.pay_ahead || !inv.paid_through || inv.due_s >= inv.paid_through)) { out.skipped++; continue }
    const { rows: done } = await query('SELECT 1 FROM invoice_reminders WHERE invoice_id = $1 AND stage = $2', [inv.id, stage])
    if (done[0]) continue
    out.due++
    if (dryRun) continue
    const { rows: claimed } = await query(
      `INSERT INTO invoice_reminders (invoice_id, stage, sent_to) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING invoice_id`,
      [inv.id, stage, inv.contact_email],
    )
    if (!claimed[0]) continue
    const lang = await langOfEmail(inv.contact_email)
    const dueText = new Date(`${inv.due_s}T12:00:00Z`).toLocaleDateString(DATE_LOCALES[lang], { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })
    if (/@test\.com$/i.test(inv.contact_email)) {
      console.log(`[invoice reminder] ${stage} ${inv.invoice_number} -> ${inv.contact_email} (test address, not emailed)`)
      await query(`UPDATE invoice_reminders SET status = 'logged' WHERE invoice_id = $1 AND stage = $2`, [inv.id, stage])
      out.sent++
      continue
    }
    instructions ??= await getPaymentInstructions()
    const html = invoiceNoticeHtml({
      entityType: inv.entity_type, entityName: inv.name, accountCode: inv.account_code, invoiceNumber: inv.invoice_number,
      poNumber: inv.po_number, amount: inv.amount, subtotal: inv.subtotal, discountLabel: inv.discount_label,
      billingPeriod: inv.billing_period, dueDate: inv.due_s, description: inv.description, paymentInstructions: instructions,
      charges: inv.charges, intro: reminderIntro(stage, dueText, lang), lang,
    })
    const r = await sendEmail({ to: inv.contact_email, subject: reminderSubject(stage, inv.invoice_number, lang), html }).catch(() => ({ sent: false }))
    if (r.sent) {
      await query(`UPDATE invoice_reminders SET status = 'sent' WHERE invoice_id = $1 AND stage = $2`, [inv.id, stage])
      out.sent++
    } else {
      await query('DELETE FROM invoice_reminders WHERE invoice_id = $1 AND stage = $2', [inv.id, stage])
      out.failed++
    }
  }
  return out
}

const longDate = (d, lang = 'en') => new Date(d).toLocaleDateString(DATE_LOCALES[emailLang(lang)], { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Chicago' })
// "Hi Lincoln High," in the customer's language (#1851).
const hiTo = (lang, name) => (name ? et(lang, 'Hi {name},', { name: escapeHtml(name) }) : et(lang, 'Hi there,'))
const isTestAddress = (email) => /@test\.com$/i.test(String(email || ''))

/**
 * The pay-ahead time limit (#1320, server/payAheadDeadline.js). WARN_DAYS
 * before the end, one email per account lists what still needs a confirmation
 * number (claimed per invoice in claim_warned_at). When the time is up, those
 * invoices are voided, the account is marked unpaid with lock_reason so its
 * dashboard says why (an organization's schools lock with it), the contact is
 * emailed and the main admin is told. @test.com is logged. Counts only.
 */
export async function expirePayAheadClaims({ dryRun = false } = {}) {
  const out = { warned: 0, expiredAccounts: 0, expiredInvoices: 0 }
  // 1) Warnings.
  const { rows: warn } = await query(
    `SELECT i.id, i.invoice_number, i.entity_type, i.entity_id, ${DEADLINE_SQL} AS deadline
       FROM invoices i
      WHERE ${NEEDS_CLAIM_SQL} AND ${DEADLINE_SQL} > now() AND ${DEADLINE_SQL} <= now() + interval '${WARN_DAYS} days'
        AND (i.claim_warned_at IS NULL OR i.claim_warned_at < COALESCE(i.claim_rejected_at, i.created_at))`,
  )
  const groups = (rows) => {
    const m = new Map()
    for (const r of rows) {
      const k = `${r.entity_type}:${r.entity_id}`
      if (!m.has(k)) m.set(k, [])
      m.get(k).push(r)
    }
    return [...m.values()]
  }
  for (const list of groups(warn)) {
    if (dryRun) { out.warned += list.length; continue }
    const { rows: claimed } = await query(
      `UPDATE invoices SET claim_warned_at = now() WHERE id = ANY($1) AND (claim_warned_at IS NULL OR claim_warned_at < COALESCE(claim_rejected_at, created_at)) RETURNING id`,
      [list.map((r) => r.id)],
    )
    if (!claimed.length) continue
    out.warned += claimed.length
    const first = list[0]
    const { rows: [ent] } = await query(`SELECT name, contact_email FROM ${ENTITY_TABLES[first.entity_type]} WHERE id = $1`, [first.entity_id])
    if (!ent?.contact_email) continue
    const numbers = list.map((r) => r.invoice_number).join(', ')
    const lang = await langOfEmail(ent.contact_email)
    const t = (text, vars) => et(lang, text, vars)
    const deadline = list.reduce((a, r) => (new Date(r.deadline) < new Date(a) ? r.deadline : a), list[0].deadline)
    const when = longDate(deadline, lang)
    if (isTestAddress(ent.contact_email)) { console.log(`[pay ahead] warning ${numbers} (by ${longDate(deadline)}) -> ${ent.contact_email} (test address, not emailed)`); continue }
    sendEmail({
      to: ent.contact_email,
      subject: t('Send your payment confirmation number by {date}', { date: when }),
      html: `<p>${hiTo(lang, ent.name)}</p><p>${t('We haven’t received a bank confirmation number for your pay-ahead invoices {numbers} yet.', { numbers: `<strong>${escapeHtml(numbers)}</strong>` })}</p><p>${t('Please pay and press {button} under the invoice on your dashboard by {date}. If we don’t have it by then, the invoices are cancelled. Your account is paused only if your current period isn’t paid.', { button: `<strong>${t('I’ve paid this')}</strong>`, date: `<strong>${escapeHtml(when)}</strong>` })}</p>${emailFooterHtml(lang)}`,
    }).catch(() => {})
  }

  // Pending at the bank (#1320): remind the main admin every PENDING_ALERT_DAYS.
  const { rows: pending } = await query(
    `SELECT i.id, i.invoice_number, i.payment_pending_at, e.name
       FROM invoices i
       JOIN (SELECT 'school' AS kind, id, name FROM schools UNION ALL SELECT 'organization', id, name FROM organizations) e
         ON e.kind = i.entity_type AND e.id = i.entity_id
      WHERE i.status = 'sent' AND i.payment_pending_at IS NOT NULL AND i.claim_rejected_at IS NULL
        AND COALESCE(i.pending_alerted_at, i.payment_pending_at) <= now() - interval '${PENDING_ALERT_DAYS} days'
      ORDER BY i.payment_pending_at`,
  )
  out.pendingReminders = pending.length
  if (pending.length && !dryRun) {
    await query(`UPDATE invoices SET pending_alerted_at = now() WHERE id = ANY($1)`, [pending.map((r) => r.id)])
    emailMainAdmin((lang) => ({
      subject: etn(lang, pending.length, 'Still pending at the bank: {n} payment', 'Still pending at the bank: {n} payments'),
      html: `<p>${et(lang, 'These payments were marked pending and their accounts are working meanwhile. Check the bank, then press {yes} or {no} in Payment history:', { yes: `<strong>${et(lang, 'Yes, it’s paid')}</strong>`, no: `<strong>${et(lang, 'Not matched')}</strong>` })}</p><ul>${pending.map((r) => `<li>${escapeHtml(r.name || '')} · ${escapeHtml(r.invoice_number)} · ${et(lang, 'pending since {date}', { date: escapeHtml(longDate(r.payment_pending_at)) })}</li>`).join('')}</ul>`,
    })).catch(() => {})
  }

  // 2) Time's up.
  const { rows: due } = await query(
    `SELECT i.id, i.invoice_number, i.entity_type, i.entity_id FROM invoices i WHERE ${NEEDS_CLAIM_SQL} AND ${DEADLINE_SQL} <= now() ORDER BY i.invoice_number`,
  )
  for (const list of groups(due)) {
    if (dryRun) { out.expiredAccounts++; out.expiredInvoices += list.length; continue }
    const { entity_type: kind, entity_id: entityId } = list[0]
    const table = ENTITY_TABLES[kind]
    const { rows: voided } = await query(
      `UPDATE invoices i SET status = 'void' WHERE i.id = ANY($1) AND ${NEEDS_CLAIM_SQL} AND ${DEADLINE_SQL} <= now() RETURNING i.id, i.invoice_number, i.amount`,
      [list.map((r) => r.id)],
    )
    if (!voided.length) continue
    const numbers = voided.map((r) => r.invoice_number)
    for (const v of voided) {
      // A coupon spent on it goes back to waiting (#966), as with any void.
      await query(`UPDATE customer_coupons SET applied_invoice_id = NULL WHERE applied_invoice_id = $1`, [v.id])
      await query(
        `INSERT INTO payment_events (id, entity_type, entity_id, event_type, amount, invoice_id, notes) VALUES ($1, $2, $3, 'invoice_void', $4, $5, $6)`,
        [uid('pev'), kind, entityId, v.amount, v.id, `No bank confirmation number within ${CLAIM_DAYS} days`],
      )
    }
    // Only the future payment was missed (#1322): an account whose current
    // period is paid (marked paid and its payment date not passed) keeps
    // working; just the invoices are cancelled. Otherwise it's paused.
    const { rowCount: locked } = await query(
      `UPDATE ${table} SET payment_status = 'unpaid', paid_at = NULL, trial_ends_at = NULL, lock_reason = $2, lock_invoices = $3
        WHERE id = $1 AND NOT (payment_status = 'paid' AND (payment_due_date IS NULL OR payment_due_date > (now() AT TIME ZONE 'America/Chicago')::date))`,
      [entityId, LOCK_PAY_AHEAD_MISSED, numbers.join(', ')],
    )
    if (locked) {
      await query(
        `INSERT INTO payment_events (id, entity_type, entity_id, event_type, notes) VALUES ($1, $2, $3, 'status_unpaid', $4)`,
        [uid('pev'), kind, entityId, `Locked: pay-ahead ${numbers.join(', ')} not paid within ${CLAIM_DAYS} days`],
      )
      out.locked = (out.locked || 0) + 1
    }
    out.expiredAccounts++
    out.expiredInvoices += voided.length
    const { rows: [ent] } = await query(`SELECT name, contact_email FROM ${table} WHERE id = $1`, [entityId])
    emailMainAdmin((lang) => ({
      subject: et(lang, locked ? 'Pay-ahead not paid: {name} is locked' : 'Pay-ahead not paid: {name} (invoices cancelled)', { name: ent?.name || entityId }),
      html: `<p>${et(lang, '{name} ({kind}) didn’t send a bank confirmation number for {invoices} within {n} days.', { name: escapeHtml(ent?.name || entityId), kind: et(lang, kind), invoices: escapeHtml(numbers.join(', ')), n: CLAIM_DAYS })} ${et(lang, !locked
        ? (numbers.length === 1 ? 'The invoice was cancelled. Its current period is paid, so the account keeps working.' : 'The invoices were cancelled. Its current period is paid, so the account keeps working.')
        : kind === 'organization'
          ? (numbers.length === 1 ? 'The invoice was cancelled and the account is now unpaid, so its schools are locked too.' : 'The invoices were cancelled and the account is now unpaid, so its schools are locked too.')
          : (numbers.length === 1 ? 'The invoice was cancelled and the account is now unpaid.' : 'The invoices were cancelled and the account is now unpaid.'))}</p>`,
    })).catch(() => {})
    if (!ent?.contact_email) continue
    if (isTestAddress(ent.contact_email)) { console.log(`[pay ahead] cancelled ${numbers.join(', ')}${locked ? ', locked' : ', account still works'} -> ${ent.contact_email} (test address, not emailed)`); continue }
    const lang = await langOfEmail(ent.contact_email)
    const t = (text, vars) => et(lang, text, vars)
    const org = kind === 'organization'
    sendEmail({
      to: ent.contact_email,
      subject: locked ? t('Your pay-ahead invoices were cancelled and your account is paused') : t('Your pay-ahead invoices were cancelled'),
      html: `<p>${hiTo(lang, ent.name)}</p><p>${t('We didn’t receive a bank confirmation number for {numbers} within {days} days, so they were cancelled and the payment for your future periods wasn’t made.', { numbers: `<strong>${escapeHtml(numbers.join(', '))}</strong>`, days: CLAIM_DAYS })}</p>${locked
        ? `<p>${org ? t('Your account and its schools are paused until it’s paid.') : t('Your account is paused until it’s paid.')} ${t('Nothing is lost. Sign in to pay, or reply to this email if you already paid.')}</p>`
        : `<p>${org ? t('Your current period is paid, so your account and its schools keep working.') : t('Your current period is paid, so your account keeps working.')} ${t('You can pay ahead again any time from your dashboard.')}</p>`}${emailFooterHtml(lang)}`,
    }).catch(() => {})
  }
  return out
}

// POST /api/invoices/internal/reminders { dryRun? } (x-cron-key), daily from
// .github/workflows/invoice-reminders.yml. Answers counts only.
router.post('/internal/reminders', cronLimiter(), requireCronKey, requireDb, async (req, res) => {
  try {
    const dryRun = req.body?.dryRun === true
    return res.json({ ok: true, dryRun, ...(await sendInvoiceReminders({ dryRun })), payAhead: await expirePayAheadClaims({ dryRun }) })
  } catch (error) {
    console.error('invoice reminders failed:', error)
    return res.status(500).json({ error: 'Could not send invoice reminders.' })
  }
})

/** Every hour after listen too, so a sleeping server catches up when it wakes. */
export function startInvoiceReminders() {
  if (!hasDatabase()) return
  const run = () => {
    sendInvoiceReminders().catch((e) => console.error('invoice reminders failed:', e.message))
    expirePayAheadClaims().catch((e) => console.error('pay-ahead time limit failed:', e.message))
  }
  setTimeout(run, 60 * 1000)
  setInterval(run, 60 * 60 * 1000).unref?.()
}

/**
 * Marks a still-open invoice paid and unlocks the account it bills, the way
 * marking the school or organization paid by hand does (ending any trial).
 * The UPDATE is conditional, so the admin's button and a card payment's
 * webhook arriving together can't both record it. Resolves to the updated
 * invoice, or null when it was no longer open.
 */
export async function markInvoicePaid(invoiceId, { via = 'manual', cardSessionId = null } = {}) {
  const { rows } = await query(
    `UPDATE invoices SET status = 'paid', paid_at = now(), paid_via = $2, card_session_id = $3
     WHERE id = $1 AND status = 'sent' RETURNING *`,
    [invoiceId, via, cardSessionId],
  )
  const invoice = rows[0]
  if (!invoice) return null
  await query(
    `INSERT INTO payment_events (id, entity_type, entity_id, event_type, amount, invoice_id, notes) VALUES ($1, $2, $3, 'invoice_paid', $4, $5, $6)`,
    [uid('pev'), invoice.entity_type, invoice.entity_id, invoice.amount, invoice.id, via === 'card' ? `Paid by card (Stripe ${cardSessionId || ''})`.trim() : null],
  )
  if (invoice.entity_type === 'school') {
    await query(
      `UPDATE schools SET payment_status = 'paid', paid_at = now(), trial_ends_at = NULL, trial_from_club = false, trial_reminder_days = NULL, lock_reason = NULL, lock_invoices = NULL, unlocked_for_pending = NULL WHERE id = $1`,
      [invoice.entity_id],
    )
  } else if (invoice.entity_type === 'organization') {
    // An organization's schools unlock with it (#962).
    await query(`UPDATE organizations SET payment_status = 'paid', paid_at = now(), trial_ends_at = NULL, lock_reason = NULL, lock_invoices = NULL, unlocked_for_pending = NULL WHERE id = $1`, [invoice.entity_id])
  }
  // A paid period (#1273) moves the next payment date past it, never back.
  if (invoice.period_end && ENTITY_TABLES[invoice.entity_type]) {
    await query(
      `UPDATE ${ENTITY_TABLES[invoice.entity_type]}
          SET payment_due_date = GREATEST(COALESCE(payment_due_date, p.next), p.next)
         FROM (SELECT period_end + 1 AS next FROM invoices WHERE id = $2) p
        WHERE id = $1`,
      [invoice.entity_id, invoice.id],
    )
  }
  return invoice
}

// Mark an invoice paid or void (admin only). Marking an invoice paid also
// unlocks the school or organization it bills (markInvoicePaid), since that's
// what actually gates them.
router.patch('/admin/:id', limiter, requireDb, requireAuth('admin'), requireOwnerOk('invoice.void'), async (req, res) => {
  const status = String(req.body.status || '')
  if (!['paid', 'void'].includes(status)) return res.status(400).json({ error: 'Status must be paid or void.' })

  try {
    const { rows } = await query('SELECT * FROM invoices WHERE id = $1', [req.params.id])
    if (rows.length === 0) return res.status(404).json({ error: 'Invoice not found.' })
    const invoice = rows[0]
    if (invoice.status !== 'sent') return res.status(409).json({ error: 'This invoice has already been resolved.' })

    if (status === 'paid') {
      const paid = await markInvoicePaid(invoice.id)
      if (!paid) return res.status(409).json({ error: 'This invoice has already been resolved.' })
    } else {
      await query(`UPDATE invoices SET status = 'void' WHERE id = $1`, [invoice.id])
      // A coupon spent on a voided invoice goes back to waiting (#966).
      await query(`UPDATE customer_coupons SET applied_invoice_id = NULL WHERE applied_invoice_id = $1`, [invoice.id])
      await query(
        `INSERT INTO payment_events (id, entity_type, entity_id, event_type, invoice_id) VALUES ($1, $2, $3, 'invoice_void', $4)`,
        [uid('pev'), invoice.entity_type, invoice.entity_id, invoice.id],
      )
    }

    return res.json({ ok: true })
  } catch (error) {
    console.error('update invoice failed:', error)
    return res.status(500).json({ error: 'Could not update invoice.' })
  }
})

// ---- "I've paid" (#1312, server/invoiceClaims.js) ----

// POST /api/invoices/claim { invoiceIds, reference } — the school's main
// account or the organization says it paid, with the bank confirmation number.
// Several invoices at once only when the admin turned pay_together on. The
// invoice stays unpaid until an admin matches the payment and marks it paid.
router.post('/claim', limiter, requireDb, requireAuthOrSchoolBilling('school', 'org'), async (req, res) => {
  try {
    const entityType = req.auth.role === 'org' ? 'organization' : 'school'
    const column = entityType === 'organization' ? 'organization_id' : 'school_id'
    const { rows: [me] } = await query(`SELECT ${column} AS entity_id FROM users WHERE id = $1`, [req.auth.sub])
    if (!me?.entity_id) return res.status(404).json({ error: 'Invoice not found.' })
    const { rows: [ent] } = await query(`SELECT name, pay_together FROM ${ENTITY_TABLES[entityType]} WHERE id = $1`, [me.entity_id])
    const { rows: [tz] } = await query(`SELECT to_char((now() AT TIME ZONE 'America/Chicago')::date, 'YYYY-MM-DD') AS d`)
    const claim = readClaim(req.body, { payTogether: Boolean(ent?.pay_together), today: tz.d })
    if (claim.error) return res.status(claim.status || 400).json({ error: claim.error })
    const { rows } = await query(
      `SELECT id, invoice_number, amount, status, claimed_at, claim_rejected_at FROM invoices
        WHERE id = ANY($1::text[]) AND entity_type = $2 AND entity_id = $3`,
      [claim.ids, entityType, me.entity_id],
    )
    if (rows.length !== claim.ids.length) return res.status(404).json({ error: 'Invoice not found.' })
    if (rows.some((r) => r.status !== 'sent')) return res.status(409).json({ error: 'That invoice is already paid or cancelled.' })
    if (rows.some((r) => r.claimed_at && !r.claim_rejected_at)) return res.status(409).json({ error: 'We already have your confirmation number for that invoice. We’ll check it soon.' })
    const batch = claim.ids.length > 1 ? uid('paid') : null
    const { rowCount } = await query(
      `UPDATE invoices SET claim_ref = $1, claimed_at = now(), claimed_by = $2, claim_batch = $3, claim_rejected_at = NULL, claim_reject_note = NULL,
              claim_paid_on = $5, claim_paid_time = $6, payment_pending_at = NULL
        WHERE id = ANY($4::text[]) AND status = 'sent' AND (claimed_at IS NULL OR claim_rejected_at IS NOT NULL)`,
      [claim.reference, req.auth.sub, batch, claim.ids, claim.paidOn, claim.paidTime],
    )
    if (rowCount !== claim.ids.length) return res.status(409).json({ error: 'That invoice changed. Reload and try again.' })
    for (const r of rows) {
      await query(
        `INSERT INTO payment_events (id, entity_type, entity_id, event_type, amount, invoice_id, notes) VALUES ($1, $2, $3, 'invoice_claimed', $4, $5, $6)`,
        [uid('pev'), entityType, me.entity_id, r.amount, r.id, `Customer says paid ${claim.paidOn} at ${claim.paidTime} · ref ${claim.reference}`.slice(0, 300)],
      )
    }
    const total = rows.reduce((n, r) => n + Number(r.amount), 0)
    const list = rows.map((r) => escapeHtml(r.invoice_number)).join(', ')
    emailMainAdmin((lang) => {
      const who = ent?.name || et(lang, 'A customer')
      const where = `Admin → ${entityType === 'organization' ? 'Organizations' : 'Schools'} → Payment history`
      return {
        subject: rows.length === 1
          ? et(lang, '{name} says they paid invoice {invoice}', { name: who, invoice: rows[0].invoice_number })
          : et(lang, '{name} says they paid {n} invoices', { name: who, n: rows.length }),
        html: `<p>${et(lang, rows.length > 1 ? '{name} says they paid {invoices} ({amount} in one payment).' : '{name} says they paid {invoices} ({amount}).', { name: escapeHtml(who), invoices: list, amount: `$${total.toFixed(2)}` })}</p><p>${et(lang, 'Bank confirmation / reference: {ref}', { ref: `<strong>${escapeHtml(claim.reference)}</strong>` })}<br>${et(lang, 'They say they paid on {date} at {time} (their time).', { date: `<strong>${escapeHtml(claim.paidOn)}`, time: `${escapeHtml(claim.paidTime)}</strong>` })}</p><p>${et(lang, rows.length === 1 ? 'Match it with the deposit, then mark it paid in {where}.' : 'Match it with the deposit, then mark them paid in {where}.', { where })}</p>`,
      }
    })
    return res.json({ ok: true, count: rows.length })
  } catch (error) {
    console.error('invoice claim failed:', error)
    return res.status(500).json({ error: 'Could not send your confirmation number.' })
  }
})

// POST /api/invoices/admin/:id/reject-claim { note } — the payment couldn't be
// matched: the customer sees the note and can send the number again. Emails
// the account's contact (logged for @test.com).
router.post('/admin/:id/reject-claim', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const r = readRejectNote(req.body?.note)
  if (r.error) return res.status(400).json({ error: r.error })
  try {
    const { rows: [inv] } = await query(
      `UPDATE invoices SET claim_rejected_at = now(), claim_reject_note = $2, payment_pending_at = NULL
        WHERE id = $1 AND status = 'sent' AND claimed_at IS NOT NULL AND claim_rejected_at IS NULL
        RETURNING id, invoice_number, entity_type, entity_id, claim_ref, amount`,
      [req.params.id, r.note || null],
    )
    if (!inv) return res.status(409).json({ error: 'That invoice has no confirmation number waiting.' })
    // A pending payment that had unlocked a locked account (#1320) didn't arrive: lock it again.
    const { rowCount: relocked } = await query(
      `UPDATE ${ENTITY_TABLES[inv.entity_type]} SET payment_status = 'unpaid', paid_at = NULL, unlocked_for_pending = NULL WHERE id = $1 AND unlocked_for_pending = $2`,
      [inv.entity_id, inv.id],
    )
    if (relocked) {
      await query(
        `INSERT INTO payment_events (id, entity_type, entity_id, event_type, notes) VALUES ($1, $2, $3, 'status_unpaid', $4)`,
        [uid('pev'), inv.entity_type, inv.entity_id, `Locked again: the pending payment for ${inv.invoice_number} didn’t arrive`],
      )
    }
    await query(
      `INSERT INTO payment_events (id, entity_type, entity_id, event_type, amount, invoice_id, notes) VALUES ($1, $2, $3, 'invoice_claim_rejected', $4, $5, $6)`,
      [uid('pev'), inv.entity_type, inv.entity_id, inv.amount, inv.id, (r.note || 'Payment not found').slice(0, 300)],
    )
    const { rows: [ent] } = await query(`SELECT name, contact_email FROM ${ENTITY_TABLES[inv.entity_type]} WHERE id = $1`, [inv.entity_id])
    if (ent?.contact_email) {
      const lang = await langOfEmail(ent.contact_email)
      const t = (text, vars) => et(lang, text, vars)
      const subject = t('We couldn’t match your payment for invoice {number}', { number: inv.invoice_number })
      if (/@test\.com$/i.test(ent.contact_email)) {
        console.log(`[invoice claim] not matched ${inv.invoice_number} -> ${ent.contact_email} (test address, not emailed)`)
      } else {
        sendEmail({
          to: ent.contact_email,
          subject,
          html: `<p>${hiTo(lang, ent.name)}</p><p>${t('We couldn’t find your payment for invoice {number} with the confirmation number {ref}.', { number: `<strong>${escapeHtml(inv.invoice_number)}</strong>`, ref: `<strong>${escapeHtml(inv.claim_ref || '')}</strong>` })}</p>${r.note ? `<p>${escapeHtml(r.note)}</p>` : ''}<p>${t('Please check the number and send it again from your dashboard, or reply to this email.')}</p>${emailFooterHtml(lang)}`,
        }).catch(() => {})
      }
    }
    return res.json({ ok: true })
  } catch (error) {
    console.error('reject invoice claim failed:', error)
    return res.status(500).json({ error: 'Could not update the invoice.' })
  }
})

// POST /api/invoices/admin/:id/pending — the payment shows on our bank report
// but is still pending (#1320). The invoice stays unpaid, but the account works
// meanwhile: a locked one is unlocked (unlocked_for_pending remembers which
// invoice did it, so *Not matched* locks it again). The main admin is reminded
// every PENDING_ALERT_DAYS until someone presses Yes or Not matched, and the
// customer is told (logged for @test.com). Every waiting invoice of one
// combined payment (claim_batch) is marked together.
router.post('/admin/:id/pending', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const { rows: [inv] } = await query(
      `SELECT id, claim_batch FROM invoices WHERE id = $1 AND status = 'sent' AND claimed_at IS NOT NULL AND claim_rejected_at IS NULL`,
      [req.params.id],
    )
    if (!inv) return res.status(409).json({ error: 'That invoice has no confirmation number waiting.' })
    const { rows: marked } = await query(
      `UPDATE invoices SET payment_pending_at = now(), pending_alerted_at = now()
        WHERE ${inv.claim_batch ? 'claim_batch = $1' : 'id = $1'} AND status = 'sent' AND claimed_at IS NOT NULL AND claim_rejected_at IS NULL AND payment_pending_at IS NULL
        RETURNING id, invoice_number, entity_type, entity_id, amount, claim_ref`,
      [inv.claim_batch || inv.id],
    )
    if (!marked.length) return res.status(409).json({ error: 'That payment is already marked pending.' })
    const { entity_type: kind, entity_id: entityId } = marked[0]
    const table = ENTITY_TABLES[kind]
    for (const m of marked) {
      await query(
        `INSERT INTO payment_events (id, entity_type, entity_id, event_type, amount, invoice_id, notes) VALUES ($1, $2, $3, 'invoice_pending', $4, $5, $6)`,
        [uid('pev'), kind, entityId, m.amount, m.id, `Pending at the bank · ref ${m.claim_ref || ''}`.trim()],
      )
    }
    const { rowCount: unlocked } = await query(
      `UPDATE ${table} SET payment_status = 'paid', paid_at = now(), unlocked_for_pending = $2 WHERE id = $1 AND payment_status <> 'paid'`,
      [entityId, marked[0].id],
    )
    const { rows: [ent] } = await query(`SELECT name, contact_email FROM ${table} WHERE id = $1`, [entityId])
    const numbers = marked.map((m) => m.invoice_number).join(', ')
    if (ent?.contact_email) {
      if (isTestAddress(ent.contact_email)) {
        console.log(`[invoice claim] pending ${numbers} -> ${ent.contact_email} (test address, not emailed)`)
      } else {
        langOfEmail(ent.contact_email).then((lang) => sendEmail({
          to: ent.contact_email,
          subject: et(lang, 'Your payment for {numbers} is pending at the bank', { numbers }),
          html: `<p>${hiTo(lang, ent.name)}</p><p>${et(lang, 'We can see your payment (confirmation number {ref}) for {numbers}, but our bank still shows it as pending.', { ref: `<strong>${escapeHtml(marked[0].claim_ref || '')}</strong>`, numbers: `<strong>${escapeHtml(numbers)}</strong>` })}</p><p>${et(lang, 'Your account keeps working while it clears. We’ll email you again once it’s received.')}</p>${emailFooterHtml(lang)}`,
        })).catch(() => {})
      }
    }
    return res.json({ ok: true, pending: marked.map((m) => m.invoice_number), unlocked: unlocked > 0 })
  } catch (error) {
    console.error('mark payment pending failed:', error)
    return res.status(500).json({ error: 'Could not update the invoice.' })
  }
})

// POST /api/invoices/admin/:id/confirm-claim — "Yes, it's paid": the admin
// found the payment for the confirmation number the customer sent. Marks the
// invoice paid (markInvoicePaid, the same as Mark paid, so it unlocks the
// account and moves a pay-ahead period's due date) and, when it was one
// payment for several (claim_batch), every other waiting invoice in it too.
// The contact gets one email listing them (logged for @test.com).
router.post('/admin/:id/confirm-claim', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const { rows: [inv] } = await query(
      `SELECT id, claim_batch FROM invoices WHERE id = $1 AND status = 'sent' AND claimed_at IS NOT NULL AND claim_rejected_at IS NULL`,
      [req.params.id],
    )
    if (!inv) return res.status(409).json({ error: 'That invoice has no confirmation number waiting.' })
    const ids = inv.claim_batch
      ? (await query(
          `SELECT id FROM invoices WHERE claim_batch = $1 AND status = 'sent' AND claimed_at IS NOT NULL AND claim_rejected_at IS NULL ORDER BY invoice_number`,
          [inv.claim_batch],
        )).rows.map((r) => r.id)
      : [inv.id]
    const paid = []
    for (const id of ids) {
      const done = await markInvoicePaid(id)
      if (done) paid.push(done)
    }
    if (paid.length === 0) return res.status(409).json({ error: 'This invoice has already been resolved.' })
    const first = paid[0]
    const { rows: [ent] } = await query(`SELECT name, contact_email FROM ${ENTITY_TABLES[first.entity_type]} WHERE id = $1`, [first.entity_id])
    if (ent?.contact_email) {
      const numbers = paid.map((i) => i.invoice_number)
      const lang = await langOfEmail(ent.contact_email)
      const t = (text, vars) => et(lang, text, vars)
      const subject = numbers.length === 1 ? t('Payment received for invoice {number}', { number: numbers[0] }) : t('Payment received for {n} invoices', { n: numbers.length })
      if (/@test\.com$/i.test(ent.contact_email)) {
        console.log(`[invoice claim] confirmed ${numbers.join(', ')} -> ${ent.contact_email} (test address, not emailed)`)
      } else {
        const total = paid.reduce((sum, i) => sum + Number(i.amount || 0), 0)
        sendEmail({
          to: ent.contact_email,
          subject,
          html: `<p>${hiTo(lang, ent.name)}</p><p>${numbers.length === 1
            ? t('We found your payment (confirmation number {ref}) and marked invoice {numbers} paid. Thank you!', { ref: `<strong>${escapeHtml(first.claim_ref || '')}</strong>`, numbers: `<strong>${escapeHtml(numbers[0])}</strong>` })
            : t('We found your payment (confirmation number {ref}) and marked these invoices {numbers} paid ({total} in all). Thank you!', { ref: `<strong>${escapeHtml(first.claim_ref || '')}</strong>`, numbers: `<strong>${numbers.map(escapeHtml).join(', ')}</strong>`, total: `$${total.toFixed(2)}` })}</p><p>${t('The paid copy is on your dashboard.')}</p>${emailFooterHtml(lang)}`,
        }).catch(() => {})
      }
    }
    return res.json({ ok: true, paid: paid.map((i) => i.invoice_number) })
  } catch (error) {
    console.error('confirm invoice claim failed:', error)
    return res.status(500).json({ error: 'Could not update the invoice.' })
  }
})

// POST /api/invoices/admin/match-statement { csv } (#1327): the admin
// uploads a bank statement; its money-in lines are paired with open invoices
// by confirmation number, invoice number, account ID and amount. Read only:
// each match is confirmed with Yes, it's paid / Mark paid as usual.
router.post('/admin/match-statement', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const statement = readStatement(req.body?.csv)
  if (!statement.ok) return res.status(400).json({ error: statement.error })
  try {
    const { rows } = await query(
      `SELECT i.id, i.invoice_number, i.amount, i.claim_ref, i.claim_batch, i.entity_type, i.entity_id,
              (i.claimed_at IS NOT NULL AND i.claim_rejected_at IS NULL) AS claimed,
              (SELECT SUM(o.amount) FROM invoices o WHERE i.claim_batch IS NOT NULL AND o.claim_batch = i.claim_batch AND o.status = 'sent') AS batch_total,
              COALESCE(s.name, o.name) AS entity_name, COALESCE(s.account_code, o.account_code) AS account_code
       FROM invoices i
       LEFT JOIN schools s ON i.entity_type = 'school' AND s.id = i.entity_id
       LEFT JOIN organizations o ON i.entity_type = 'organization' AND o.id = i.entity_id
       WHERE i.status = 'sent'`,
    )
    const { matches, unmatched } = matchStatement(statement.lines, rows)
    return res.json({
      lines: statement.lines.length,
      openInvoices: rows.length,
      matches,
      unmatched: unmatched.slice(0, 100),
      unmatchedCount: unmatched.length,
    })
  } catch (error) {
    console.error('match statement failed:', error)
    return res.status(500).json({ error: 'Could not read the statement.' })
  }
})

// PUT /api/invoices/admin/:entityType/:entityId/pay-together { allowed } —
// whether this school or organization may pay several invoices in one payment.
router.put('/admin/:entityType/:entityId/pay-together', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const table = ENTITY_TABLES[req.params.entityType]
  if (!table) return res.status(400).json({ error: 'Invalid entity type.' })
  try {
    const { rowCount } = await query(`UPDATE ${table} SET pay_together = $1 WHERE id = $2`, [req.body?.allowed === true, req.params.entityId])
    if (!rowCount) return res.status(404).json({ error: 'Not found.' })
    return res.json({ payTogether: req.body?.allowed === true })
  } catch (error) {
    console.error('pay together update failed:', error)
    return res.status(500).json({ error: 'Could not save that.' })
  }
})

// A school or organization's own invoice list (self-view).
// "Stop renewing" (Dec 22, 2026): a school's main account or an organization
// says it won't renew, as easily as it signed up. Nothing is charged
// automatically anyway; this tells our team (who then stops sending invoices
// and closes it with Cancel plan in Payment history), stops reminders for
// later periods, and can be undone. Not for free clubs or schools an
// organization pays for.
async function renewalAccount(auth) {
  const entityType = auth.role === 'org' ? 'organization' : 'school'
  const column = entityType === 'organization' ? 'organization_id' : 'school_id'
  const { rows: u } = await query(`SELECT ${column} AS id FROM users WHERE id = $1`, [auth.sub])
  if (!u[0]?.id) return null
  const extra = entityType === 'school' ? ', plan, organization_id' : ''
  const { rows } = await query(
    `SELECT id, name, account_code, payment_status, renewal_stopped_at, to_char(payment_due_date, 'YYYY-MM-DD') AS paid_through${extra} FROM ${ENTITY_TABLES[entityType]} WHERE id = $1`,
    [u[0].id],
  )
  if (!rows[0]) return null
  const row = rows[0]
  const applies = entityType === 'organization' || (row.plan !== 'club' && !row.organization_id)
  return { entityType, row, applies }
}

router.get('/renewal', limiter, requireDb, requireAuthOrSchoolBilling('school', 'org'), async (req, res) => {
  try {
    const acct = await renewalAccount(req.auth)
    if (!acct) return res.json({ applies: false })
    return res.json({ applies: acct.applies, stoppedAt: acct.row.renewal_stopped_at, paidThrough: acct.row.paid_through })
  } catch (error) {
    console.error('renewal read failed:', error)
    return res.status(500).json({ error: 'Could not load your plan.' })
  }
})

router.post('/renewal', limiter, requireDb, requireAuth('school', 'org'), async (req, res) => {
  const stop = req.body?.stop === true
  try {
    const acct = await renewalAccount(req.auth)
    if (!acct || !acct.applies) return res.status(400).json({ error: 'Your plan doesn’t renew, so there’s nothing to stop.' })
    const table = ENTITY_TABLES[acct.entityType]
    const { rows } = await query(
      `UPDATE ${table} SET renewal_stopped_at = ${stop ? 'COALESCE(renewal_stopped_at, now())' : 'NULL'} WHERE id = $1 RETURNING renewal_stopped_at`,
      [acct.row.id],
    )
    const kind = acct.entityType === 'organization' ? 'organization' : 'school'
    emailMainAdmin((lang) => {
      const vars = { kind: et(lang, kind), name: `<strong>${escapeHtml(acct.row.name)}</strong>`, code: escapeHtml(acct.row.account_code || '') }
      return {
        subject: et(lang, stop ? '{name} stopped renewing' : '{name} will keep its plan', { name: acct.row.name }),
        html: `<p>${stop
          ? et(lang, 'The {kind} {name} ({code}) pressed {button}. Paid through: {date}. Don’t send invoices for later periods; when it ends, close it with Cancel plan in Payment history.', { ...vars, button: '<strong>Stop renewing</strong>', date: escapeHtml(acct.row.paid_through || et(lang, 'not set')) })
          : et(lang, 'The {kind} {name} ({code}) pressed {button}, so it renews as usual.', { ...vars, button: '<strong>Keep my plan</strong>' })}</p>`,
      }
    }).catch(() => {})
    return res.json({ stoppedAt: rows[0]?.renewal_stopped_at || null, paidThrough: acct.row.paid_through })
  } catch (error) {
    console.error('renewal change failed:', error)
    return res.status(500).json({ error: 'Could not change your plan.' })
  }
})

// GET /api/invoices/plan (#1799): an organization's plan for its Billing tab:
// price (each school's when it's per school), schools, total per period,
// status and renewal date. Billing, so open while the organization is locked.
router.get('/plan', limiter, requireDb, requireAuth('org'), async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT o.price_amount, o.price_period, o.price_per_school, o.payment_status, o.trial_ends_at, o.renewal_stopped_at,
              to_char(o.payment_due_date, 'YYYY-MM-DD') AS payment_due_date,
              (SELECT COUNT(*)::int FROM schools s WHERE s.organization_id = o.id) AS school_count
         FROM users u JOIN organizations o ON o.id = u.organization_id WHERE u.id = $1`,
      [req.auth.sub],
    )
    if (!rows[0]) return res.status(404).json({ error: 'Organization not found.' })
    return res.json({ plan: orgPlanSummary(rows[0]) })
  } catch (error) {
    console.error('organization plan read failed:', error)
    return res.status(500).json({ error: 'Could not load your plan.' })
  }
})

router.get('/mine', limiter, requireDb, requireAuth('school', 'school_staff', 'org'), async (req, res) => {
  try {
    const entityType = req.auth.role === 'org' ? 'organization' : 'school'
    const table = ENTITY_TABLES[entityType]
    const column = entityType === 'organization' ? 'organization_id' : 'school_id'
    const { rows: userRows } = await query(`SELECT ${column} FROM users WHERE id = $1`, [req.auth.sub])
    const entityId = userRows[0]?.[column]
    if (!entityId) return res.json({ invoices: [], entityName: null, accountCode: null })

    const { rows: entityRows } = await query(`SELECT name, account_code, payment_status, pay_together, lock_reason, lock_invoices, unlocked_for_pending FROM ${table} WHERE id = $1`, [entityId])
    const { rows } = await query(
      `SELECT id, invoice_number, amount, subtotal, discount_percent, discount_label, discount_code, referral_id, billing_period, description, due_date, po_number, status, created_at, paid_at, charges, paid_via,
              to_char(period_start, 'YYYY-MM-DD') AS period_start, to_char(period_end, 'YYYY-MM-DD') AS period_end, pay_ahead,
              (pay_ahead AND status = 'sent' AND period_start > (now() AT TIME ZONE 'America/Chicago')::date) AS cancellable,
              claim_ref, claimed_at, claim_batch, claim_rejected_at, claim_reject_note, payment_pending_at, to_char(claim_paid_on, 'YYYY-MM-DD') AS claim_paid_on, claim_paid_time,
              CASE WHEN ${NEEDS_CLAIM_SQL} THEN ${DEADLINE_SQL} END AS claim_deadline
       FROM invoices i WHERE entity_type = $1 AND entity_id = $2 ORDER BY created_at DESC LIMIT 50`,
      [entityType, entityId],
    )
    return res.json({
      invoices: rows,
      entityName: entityRows[0]?.name || null,
      accountCode: entityRows[0]?.account_code || null,
      // An organization's schools are locked until it has paid (#962).
      paymentStatus: entityRows[0]?.payment_status || null,
      // Whether the admin lets this account pay several invoices at once (#1312).
      payTogether: Boolean(entityRows[0]?.pay_together),
      // Why it's locked, while it is (#1320).
      lockReason: entityRows[0]?.payment_status !== 'paid' ? entityRows[0]?.lock_reason || null : null,
      lockInvoices: entityRows[0]?.payment_status !== 'paid' ? entityRows[0]?.lock_invoices || null : null,
      // View-only while a payment is pending at the bank (#1323).
      limited: Boolean(entityRows[0]?.unlocked_for_pending),
    })
  } catch (error) {
    console.error('list own invoices failed:', error)
    return res.status(500).json({ error: 'Could not fetch invoices.' })
  }
})

// ---------------------------------------------------------------------------
// Paying ahead (#1273, server/payAhead.js). A school's main account or an
// organization picks how many future periods to pay now; each period becomes
// its own invoice, paid on its own (bank transfer or card), never combined.

const todayChicago = async () => {
  const { rows } = await query(`SELECT to_char((now() AT TIME ZONE 'America/Chicago')::date, 'YYYY-MM-DD') AS d`)
  return rows[0].d
}

async function payAheadDiscount() {
  const { rows } = await query(`SELECT value FROM site_settings WHERE key = 'pay_ahead_discount'`)
  const v = rows[0]?.value
  const parsed = readPayAheadDiscount(typeof v === 'string' ? JSON.parse(v) : v || {})
  return parsed.error ? { percent: 0, minPeriods: 1 } : parsed
}

// Everything a plan needs about the caller's own account, or { error }.
async function payAheadAccount(auth, db = { query }) {
  const entityType = auth.role === 'org' ? 'organization' : 'school'
  const column = entityType === 'organization' ? 'organization_id' : 'school_id'
  const { rows: me } = await db.query(`SELECT ${column} AS id FROM users WHERE id = $1`, [auth.sub])
  const entityId = me[0]?.id
  if (!entityId) return { error: 'No account to pay for.', status: 404 }
  const table = ENTITY_TABLES[entityType]
  const cols = entityType === 'organization'
    ? `name, contact_email, account_code, price_amount, price_period, to_char(payment_due_date, 'YYYY-MM-DD') AS payment_due_date, price_per_school,
       (SELECT COUNT(*)::int FROM schools s WHERE s.organization_id = o.id) AS school_count`
    : `name, contact_email, account_code, price_amount, price_period, to_char(payment_due_date, 'YYYY-MM-DD') AS payment_due_date, plan, organization_id`
  const { rows } = await db.query(`SELECT ${cols} FROM ${table} o WHERE id = $1`, [entityId])
  const entity = rows[0]
  if (!entity) return { error: 'No account to pay for.', status: 404 }
  if (entityType === 'school' && entity.plan === 'club') return { error: 'A free club has nothing to pay.', status: 409, off: true }
  if (entityType === 'school' && entity.organization_id) return { error: 'Your organization pays for your school.', status: 409, off: true }
  const { rows: cover } = await db.query(
    `SELECT to_char(MAX(period_end), 'YYYY-MM-DD') AS through,
            COUNT(*) FILTER (WHERE pay_ahead AND status = 'sent')::int AS open_ahead
       FROM invoices WHERE entity_type = $1 AND entity_id = $2 AND status <> 'void'`,
    [entityType, entityId],
  )
  return { entityType, entityId, entity, coveredThrough: cover[0]?.through || null, openAhead: cover[0]?.open_ahead || 0 }
}

// Whether this account already has a discounted pay-ahead order (#1477):
// any invoice not voided that carries the pay-ahead discount. Cancelling
// takes the discount off, which hands the one use back.
async function payAheadDiscountUsed(acct, db = { query }) {
  const { rows } = await db.query(
    `SELECT 1 FROM invoices WHERE entity_type = $1 AND entity_id = $2 AND pay_ahead AND status <> 'void' AND discount_percent > 0 LIMIT 1`,
    [acct.entityType, acct.entityId],
  )
  return rows.length > 0
}

const planFor = (acct, today, count, discount = null, discountUsed = false) => payAheadPlan({
  price: acct.entity.price_amount,
  period: acct.entity.price_period,
  perSchool: Boolean(acct.entity.price_per_school),
  schoolCount: acct.entity.school_count,
  coveredThrough: acct.coveredThrough,
  dueDate: acct.entity.payment_due_date || null,
  today, count, openAhead: acct.openAhead, discount, discountUsed,
})

// GET /api/invoices/pay-ahead — what paying ahead would bill, at the list
// price. The owner's discount is never sent: it's a surprise on the invoices.
router.get('/pay-ahead', limiter, requireDb, requireAuth('school', 'org'), async (req, res) => {
  try {
    const acct = await payAheadAccount(req.auth)
    if (acct.error) return res.json({ available: false })
    const today = await todayChicago()
    const period = acct.entity.price_period
    const probe = planFor(acct, today, 1)
    if (probe.error) return res.json({ available: false, full: acct.openAhead >= MAX_OPEN_AHEAD, openAhead: acct.openAhead })
    const full = planFor(acct, today, probe.room)
    return res.json({
      available: true,
      period,
      max: probe.room,
      openAhead: acct.openAhead,
      periods: full.periods.map(({ start, end, listPrice, description }) => ({ start, end, amount: listPrice, description })),
    })
  } catch (error) {
    console.error('pay-ahead plan failed:', error)
    return res.status(500).json({ error: 'Could not load paying ahead.' })
  }
})

function payAheadEmailHtml(entityName, accountCode, created, instructions, lang = 'en') {
  const t = (text, vars) => et(lang, text, vars)
  const day = (d) => escapeHtml(d ? new Date(`${String(d).slice(0, 10)}T12:00:00Z`).toLocaleDateString(DATE_LOCALES[emailLang(lang)], { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }) : shortDate(d))
  const rows = created.map((i) => `<tr><td style="padding:4px 8px">${escapeHtml(i.invoiceNumber)}</td><td style="padding:4px 8px">${day(i.periodStart)} – ${day(i.periodEnd)}</td><td style="padding:4px 8px;text-align:right">$${Number(i.amount).toFixed(2)}${i.discountLabel ? `<br><span style="color:#059669;font-size:12px">${escapeHtml(i.discountLabel)}</span>` : ''}</td><td style="padding:4px 8px">${t('Due {date}', { date: day(i.dueDate) })}</td></tr>`).join('')
  return `<p>${t('Hi {name},', { name: escapeHtml(entityName) })}</p>
<p>${t('Thank you for paying ahead. Here are your invoices ({n}), one for each period. Each one is paid on its own; please don’t combine them into one payment.', { n: created.length })}</p>
<p><strong>${t('Please pay and send the bank confirmation number (I’ve paid this, on your dashboard) within {days} days.', { days: CLAIM_DAYS })}</strong> ${t('If we don’t have it by then, the invoices are cancelled. Your account is paused only if your current period isn’t paid.')}</p>
<table style="border-collapse:collapse;font-size:14px">${rows}</table>
${paymentInstructionsHtml(instructions, accountCode, lang)}
${emailFooterHtml(lang)}`
}

// POST /api/invoices/pay-ahead { count } — one invoice per period.
router.post('/pay-ahead', limiter, requireDb, requireAuth('school', 'org'), async (req, res) => {
  const client = await getPool().connect()
  let created = []
  let acct
  try {
    await client.query('BEGIN')
    const pre = await payAheadAccount(req.auth, client)
    if (pre.error) { await client.query('ROLLBACK'); return res.status(pre.status).json({ error: pre.error }) }
    // One pay-ahead per account at a time, so a double click can't bill a period twice.
    await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`pay_ahead:${pre.entityType}:${pre.entityId}`])
    acct = await payAheadAccount(req.auth, client)
    const today = await todayChicago()
    const discount = await payAheadDiscount()
    const used = discount.percent > 0 && discount.oncePerCustomer ? await payAheadDiscountUsed(acct, client) : false
    const plan = planFor(acct, today, req.body?.count, discount, used)
    const batch = uid('pab')
    if (plan.error) { await client.query('ROLLBACK'); return res.status(400).json({ error: plan.error }) }
    for (const p of plan.periods) {
      const { rows: seq } = await client.query(`SELECT nextval('invoice_number_seq') AS n`)
      const invoiceNumber = `INV-${String(seq[0].n).padStart(6, '0')}`
      const id = uid('invc')
      const dueDate = p.start > today ? p.start : today
      await client.query(
        `INSERT INTO invoices (id, invoice_number, entity_type, entity_id, amount, subtotal, discount_percent, discount_label,
                               billing_period, description, due_date, status, period_start, period_end, pay_ahead, pay_ahead_batch)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'sent', $12, $13, true, $14)`,
        [id, invoiceNumber, acct.entityType, acct.entityId, p.amount, p.percent ? p.listPrice : null, p.percent || null, p.discountLabel,
          acct.entity.price_period, p.description, dueDate, p.start, p.end, batch],
      )
      await client.query(
        `INSERT INTO payment_events (id, entity_type, entity_id, event_type, amount, invoice_id, notes) VALUES ($1, $2, $3, 'invoice_sent', $4, $5, 'Paid ahead by the customer')`,
        [uid('pev'), acct.entityType, acct.entityId, p.amount, id],
      )
      created.push({ id, invoiceNumber, amount: p.amount, discountLabel: p.discountLabel, periodStart: p.start, periodEnd: p.end, dueDate })
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    console.error('pay ahead failed:', error)
    return res.status(500).json({ error: 'Could not make the invoices. Please try again.' })
  } finally {
    client.release()
  }

  res.status(201).json({ invoices: created })
  // After the answer: one note to the account listing each invoice, and one to the owner.
  const name = acct.entity.name
  const to = acct.entity.contact_email
  const total = created.reduce((s, i) => s + Number(i.amount), 0)
  try {
    if (to && !to.toLowerCase().endsWith('@test.com')) {
      const lang = await langOfEmail(to)
      await sendEmail({ to, subject: et(lang, 'Your pay-ahead invoices from VolunTrack ({n})', { n: created.length }), html: payAheadEmailHtml(name, acct.entity.account_code, created, await getPaymentInstructions(), lang) })
    } else {
      console.log(`[pay ahead] ${created.length} invoice(s) for ${name}; email to ${to || 'nobody'} logged, not sent.`)
    }
    await emailMainAdmin((lang) => ({
      subject: etn(lang, created.length, '{name} paid ahead: {n} invoice', '{name} paid ahead: {n} invoices', { name }),
      html: `<p>${etn(lang, created.length, '{name} chose to pay ahead. {n} separate invoice ({invoices}), {amount} in all, each due at the start of its period.', '{name} chose to pay ahead. {n} separate invoices ({invoices}), {amount} in all, each due at the start of its period.', { name: escapeHtml(name), invoices: created.map((i) => escapeHtml(i.invoiceNumber)).join(', '), amount: `$${total.toFixed(2)}` })}</p>`,
    }))
  } catch (e) {
    console.error('pay-ahead emails failed:', e.message)
  }
})

// POST /api/invoices/:id/cancel-ahead — the customer takes back a pay-ahead
// invoice they haven't paid, before its period starts.
router.post('/:id/cancel-ahead', limiter, requireDb, requireAuth('school', 'org'), async (req, res) => {
  try {
    const acct = await payAheadAccount(req.auth)
    if (acct.error) return res.status(404).json({ error: 'Invoice not found.' })
    const today = await todayChicago()
    const { rows } = await query(
      `UPDATE invoices SET status = 'void'
        WHERE id = $1 AND entity_type = $2 AND entity_id = $3 AND pay_ahead AND status = 'sent' AND period_start > $4::date
        RETURNING id, amount, pay_ahead_batch`,
      [req.params.id, acct.entityType, acct.entityId, today],
    )
    if (!rows[0]) return res.status(409).json({ error: 'Only an unpaid pay-ahead invoice whose period hasn’t started can be cancelled.' })
    await query(
      `INSERT INTO payment_events (id, entity_type, entity_id, event_type, amount, invoice_id, notes) VALUES ($1, $2, $3, 'invoice_void', $4, $5, 'Pay-ahead cancelled by the customer')`,
      [uid('pev'), acct.entityType, acct.entityId, rows[0].amount, rows[0].id],
    )
    // The discount was for the whole order (#1477): cancelling part of it
    // puts the order's other unpaid invoices back to the full price.
    let repriced = 0
    if (rows[0].pay_ahead_batch) {
      const r = await query(
        `UPDATE invoices SET amount = subtotal, subtotal = NULL, discount_percent = NULL, discount_label = NULL
          WHERE pay_ahead_batch = $1 AND entity_type = $2 AND entity_id = $3 AND status = 'sent'
            AND discount_percent > 0 AND subtotal IS NOT NULL AND claimed_at IS NULL`,
        [rows[0].pay_ahead_batch, acct.entityType, acct.entityId],
      )
      repriced = r.rowCount
    }
    return res.json({ ok: true, repriced })
  } catch (error) {
    console.error('cancel pay-ahead failed:', error)
    return res.status(500).json({ error: 'Could not cancel the invoice.' })
  }
})

// The owner's surprise discount for paying ahead. Main admin only; never
// returned to customers.
router.get('/admin/pay-ahead-discount', limiter, requireDb, requireAuth('admin'), requireMainAdmin, async (_req, res) => {
  try {
    return res.json({ discount: await payAheadDiscount() })
  } catch (error) {
    console.error('read pay-ahead discount failed:', error)
    return res.status(500).json({ error: 'Could not load the discount.' })
  }
})

router.put('/admin/pay-ahead-discount', limiter, requireDb, requireAuth('admin'), requireMainAdmin, async (req, res) => {
  const d = readPayAheadDiscount(req.body)
  if (d.error) return res.status(400).json({ error: d.error })
  try {
    await query(
      `INSERT INTO site_settings (key, value, updated_at) VALUES ('pay_ahead_discount', $1, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [JSON.stringify(d)],
    )
    return res.json({ discount: d })
  } catch (error) {
    console.error('save pay-ahead discount failed:', error)
    return res.status(500).json({ error: 'Could not save the discount.' })
  }
})

// ---------------------------------------------------------------------------
// Card payments (#899, server/stripe.js). Off until STRIPE_SECRET_KEY and
// STRIPE_WEBHOOK_SECRET are set on the backend.

// Whether to show *Pay by card* at all.
router.get('/card-payments', limiter, requireAuth(), (_req, res) => {
  res.json({ enabled: stripeEnabled() })
})

// The account's main admin (a school's `school` login, or the organization)
// opens Stripe's hosted checkout for one of its own open invoices. Only the
// invoice's id comes from the request; the amount is read from the row.
router.post('/:id/checkout', limiter, requireDb, requireAuthOrSchoolBilling('school', 'org'), async (req, res) => {
  if (!stripeEnabled()) return res.status(503).json({ error: 'Card payments are not set up yet.' })
  try {
    const entityType = req.auth.role === 'org' ? 'organization' : 'school'
    const column = entityType === 'organization' ? 'organization_id' : 'school_id'
    const { rows: userRows } = await query(`SELECT email, ${column} AS entity_id FROM users WHERE id = $1`, [req.auth.sub])
    const me = userRows[0]
    if (!me?.entity_id) return res.status(404).json({ error: 'Invoice not found.' })
    const { rows } = await query(
      'SELECT * FROM invoices WHERE id = $1 AND entity_type = $2 AND entity_id = $3',
      [req.params.id, entityType, me.entity_id],
    )
    const invoice = rows[0]
    if (!invoice) return res.status(404).json({ error: 'Invoice not found.' })
    if (invoice.status !== 'sent') return res.status(409).json({ error: 'This invoice is already paid or void.' })
    if (!toCents(invoice.amount)) return res.status(409).json({ error: 'This invoice has nothing to pay.' })
    const { rows: entityRows } = await query(`SELECT name FROM ${ENTITY_TABLES[entityType]} WHERE id = $1`, [me.entity_id])

    const site = process.env.FRONTEND_URL || ''
    const back = entityType === 'organization' ? '/organization/dashboard' : '/school/dashboard/setup/billing'
    const session = await createCheckoutSession(checkoutParams({
      invoice,
      entityName: entityRows[0]?.name || '',
      email: me.email && !me.email.endsWith('@test.com') ? me.email : '',
      successUrl: `${site}${back}?card=paid`,
      cancelUrl: `${site}${back}?card=cancelled`,
    }))
    return res.json({ url: session.url })
  } catch (error) {
    console.error('card checkout failed:', error.message)
    return res.status(502).json({ error: 'Could not start the card payment. Please try again.' })
  }
})

const usd = (cents) => `$${(cents / 100).toFixed(2)}`

// Stripe's webhook, mounted in server.js with express.raw() ahead of
// express.json(), since the signature covers the exact bytes. Answers 200 to
// anything verified (Stripe retries non-2xx for days), 400 to anything not.
export async function handleStripeWebhook(req, res) {
  if (!stripeEnabled() || !hasDatabase()) return res.status(503).json({ error: 'Card payments are not set up.' })
  if (!verifyStripeSignature(req.body, req.get('stripe-signature'), process.env.STRIPE_WEBHOOK_SECRET)) {
    return res.status(400).json({ error: 'Bad signature.' })
  }
  let event
  try { event = JSON.parse(Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body)) } catch { return res.status(400).json({ error: 'Bad JSON.' }) }
  const paid = paidCheckout(event)
  if (!paid) return res.json({ received: true })

  try {
    const { rows } = await query('SELECT * FROM invoices WHERE id = $1', [paid.invoiceId])
    const invoice = rows[0]
    const table = invoice ? ENTITY_TABLES[invoice.entity_type] : null
    const name = table ? (await query(`SELECT name FROM ${table} WHERE id = $1`, [invoice.entity_id])).rows[0]?.name || '' : ''
    const label = invoice ? `${escapeHtml(name)} (invoice ${escapeHtml(invoice.invoice_number)})` : `invoice id ${escapeHtml(paid.invoiceId)}`

    // Paid for, but not something we can simply mark paid: tell the admin,
    // who may need to refund it in Stripe.
    const problem = !invoice ? 'the invoice no longer exists'
      : invoice.status === 'void' ? 'the invoice was voided'
      : invoice.status === 'paid' && invoice.card_session_id !== paid.sessionId ? 'the invoice was already paid another way'
      : paid.currency !== 'usd' || paid.amountCents !== toCents(invoice.amount) ? `Stripe charged ${usd(paid.amountCents)} ${paid.currency.toUpperCase()} but the invoice is for $${Number(invoice.amount).toFixed(2)}`
      : null
    if (problem) {
      // JSON.stringify keeps a line break in the webhook's values from forging a log line.
      console.error('card payment needs attention:', JSON.stringify({ invoiceId: paid.invoiceId, problem }))
      emailMainAdmin((lang) => ({
        subject: et(lang, 'A card payment needs a look'),
        html: `<p>${et(lang, 'A card payment came in for {name}, but {problem}. Check it in the Stripe dashboard (checkout {session}) and refund it if needed.', { name: label, problem: et(lang, problem), session: escapeHtml(paid.sessionId) })}</p>`,
      }))
      return res.json({ received: true })
    }
    if (invoice.status === 'paid') return res.json({ received: true }) // a repeat of this same payment

    const done = await markInvoicePaid(invoice.id, { via: 'card', cardSessionId: paid.sessionId })
    if (done) {
      emailMainAdmin((lang) => ({
        subject: et(lang, '{name} paid invoice {invoice} by card', { name: name || et(lang, 'A customer'), invoice: invoice.invoice_number }),
        html: `<p>${et(lang, '{name} paid {amount} by card. The invoice is marked paid and the account is unlocked.', { name: label, amount: usd(paid.amountCents) })}</p>`,
      }))
    }
    return res.json({ received: true })
  } catch (error) {
    // A database hiccup: answer 500 so Stripe tries again later.
    console.error('stripe webhook failed:', error)
    return res.status(500).json({ error: 'Could not record the payment.' })
  }
}

// ── Cancelling a plan with a refund (#1331) ─────────────────────────────────
// The admin starts it from Payment history; the customer's contact gets an
// email with the refund worked out under /refunds and a link to confirm.
// Confirming locks the account, voids its unpaid invoices and emails a PDF of
// every invoice paid so far and the refund statement. The admin then sends
// the money (outside the app) and marks it sent.

const refundLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false })
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex')
const chicagoToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' })
const dollars = (n) => `$${Number(n || 0).toFixed(2)}`
const longDay = (d) => new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(d)) ? `${d}T12:00:00Z` : d)
  .toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Chicago' })

async function refundAccount(entityType, entityId) {
  const table = ENTITY_TABLES[entityType]
  if (!table) return null
  const { rows: [ent] } = await query(`SELECT id, name, contact_email, account_code, payment_status FROM ${table} WHERE id = $1`, [entityId])
  return ent || null
}

async function paidInvoicesOf(entityType, entityId) {
  const { rows } = await query(
    `SELECT id, invoice_number, amount, subtotal, discount_label, description, billing_period, charges, created_at, paid_at,
            to_char(period_start, 'YYYY-MM-DD') AS period_start, to_char(period_end, 'YYYY-MM-DD') AS period_end
     FROM invoices WHERE entity_type = $1 AND entity_id = $2 AND status = 'paid' ORDER BY created_at`,
    [entityType, entityId],
  )
  return rows
}

// One refund line in the customer's language (#1851); lineText() is the English one.
function lineTextIn(l, lang = 'en') {
  const money = (n) => `$${Number(n).toFixed(2)}`
  if (l.notStarted) return et(lang, '{number}: period not started yet, {amount} back in full', { number: l.invoiceNumber, amount: money(l.refund) })
  const base = l.paid - (l.fees || 0)
  return et(lang, '{number}: {base} ÷ {months} months × {unused} months not used = {amount}', { number: l.invoiceNumber, base: money(base), months: l.months, unused: l.unused, amount: money(l.refund) })
}

function refundLinesHtml(lines, total, lang = 'en') {
  if (!lines.length) return `<p>${et(lang, 'Nothing you paid is due back under our refund policy (the sign-up fee and periods already used aren’t refunded).')}</p>`
  return `<ul>${lines.map((l) => `<li>${escapeHtml(lang === 'en' ? lineText(l) : lineTextIn(l, lang))}</li>`).join('')}</ul><p>${et(lang, '{refund}, sent back the same way you paid.', { refund: `<strong>${et(lang, 'Refund: {amount}', { amount: dollars(total) })}</strong>` })}</p>`
}

// GET /api/invoices/admin/:entityType/:entityId/refund-plan?cancelOn=YYYY-MM-DD
router.get('/admin/:entityType/:entityId/refund-plan', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const { entityType, entityId } = req.params
  const cancelOn = readCancelOn(req.query.cancelOn || chicagoToday(), chicagoToday())
  if (!cancelOn) return res.status(400).json({ error: 'Pick the day they asked to cancel (within a year of today).' })
  try {
    const ent = await refundAccount(entityType, entityId)
    if (!ent) return res.status(404).json({ error: 'Account not found.' })
    const plan = refundPlan(await paidInvoicesOf(entityType, entityId), cancelOn)
    return res.json({ cancelOn, ...plan, lineTexts: plan.lines.map(lineText), contactEmail: ent.contact_email || null })
  } catch (error) {
    console.error('refund plan failed:', error)
    return res.status(500).json({ error: 'Could not work out the refund.' })
  }
})

// POST /api/invoices/admin/:entityType/:entityId/cancel { cancelOn }
router.post('/admin/:entityType/:entityId/cancel', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const { entityType, entityId } = req.params
  const cancelOn = readCancelOn(req.body?.cancelOn, chicagoToday())
  if (!cancelOn) return res.status(400).json({ error: 'Pick the day they asked to cancel (within a year of today).' })
  try {
    const ent = await refundAccount(entityType, entityId)
    if (!ent) return res.status(404).json({ error: 'Account not found.' })
    if (!ent.contact_email) return res.status(400).json({ error: 'This account has no contact email to send the confirmation to.' })
    const plan = refundPlan(await paidInvoicesOf(entityType, entityId), cancelOn)
    const token = crypto.randomBytes(32).toString('hex')
    // One open cancellation per account: a new one replaces a waiting one.
    await query(
      `UPDATE refund_requests SET status = 'withdrawn', withdrawn_at = now(), token_hash = NULL
       WHERE entity_type = $1 AND entity_id = $2 AND status = 'pending'`,
      [entityType, entityId],
    )
    const { rows: [{ n }] } = await query(`SELECT nextval('refund_number_seq') AS n`)
    const refundNumber = `REF-${String(n).padStart(6, '0')}`
    const id = uid('rfd')
    await query(
      `INSERT INTO refund_requests (id, refund_number, entity_type, entity_id, cancel_on, amount, lines, token_hash, created_by, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now() + ($10 || ' days')::interval)`,
      [id, refundNumber, entityType, entityId, cancelOn, plan.total, JSON.stringify(plan.lines), sha256(token), req.auth.sub, String(REFUND_LINK_DAYS)],
    )
    await query(
      `INSERT INTO payment_events (id, entity_type, entity_id, event_type, amount, notes) VALUES ($1, $2, $3, 'refund_started', $4, $5)`,
      [uid('pev'), entityType, entityId, plan.total, `${refundNumber}: asked them to confirm cancelling (asked on ${cancelOn})`],
    )
    const link = `${emailApiBase()}/api/invoices/refund/${token}`
    const lang = await langOfEmail(ent.contact_email)
    const t = (text, vars) => et(lang, text, vars)
    const cancelDay = new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(cancelOn)) ? `${cancelOn}T12:00:00Z` : cancelOn).toLocaleDateString(DATE_LOCALES[lang], { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Chicago' })
    const html = `<p>${hiTo(lang, ent.name)}</p>
<p>${t('We heard that you’d like to cancel your VolunTrack plan. We’re sorry to see you go.')}</p>
<p>${t('Here is your refund under our {policy}, counted from {date} (the month you asked in counts as used; a paid period that hasn’t started comes back in full; the sign-up fee isn’t refundable):', { policy: `<a href="${escapeHtml(process.env.FRONTEND_URL || emailApiBase())}/refunds">${t('refund policy')}</a>`, date: escapeHtml(cancelDay) })}</p>
${refundLinesHtml(plan.lines, plan.total, lang)}
<p>${plan.total > 0 ? t('To confirm the cancellation and the refund, press:') : t('To confirm the cancellation, press:')}</p>
<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 18px;background:#2f855a;color:#fff;border-radius:8px;text-decoration:none;font-weight:600">${t('Confirm my cancellation')}</a></p>
<p>${t('Once you confirm, your account is locked and you’ll get a copy of every invoice you’ve paid and your refund statement. The link works for {days} days. If you didn’t ask to cancel, just ignore this email and nothing changes.', { days: REFUND_LINK_DAYS })}</p>
${emailFooterHtml(lang)}`
    if (/@test\.com$/i.test(ent.contact_email)) {
      console.log(`[refund] ${refundNumber} confirm link for ${ent.contact_email} (test address, not emailed): ${link}`)
    } else {
      sendEmail({ to: ent.contact_email, subject: t('We heard you’d like to cancel your VolunTrack plan'), html }).catch((e) => console.error('refund start email failed:', e.message))
    }
    return res.status(201).json({ ok: true, id, refundNumber, total: plan.total, sentTo: ent.contact_email })
  } catch (error) {
    console.error('start cancellation failed:', error)
    return res.status(500).json({ error: 'Could not start the cancellation.' })
  }
})

// POST /api/invoices/admin/refunds/:id/sent { note } — the money went back.
router.post('/admin/refunds/:id/sent', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const note = String(req.body?.note || '').trim().slice(0, REFUND_NOTE_MAX) || null
  try {
    const { rows: [r] } = await query(
      `UPDATE refund_requests SET status = 'refunded', refunded_at = now(), refund_note = $2 WHERE id = $1 AND status = 'confirmed' RETURNING *`,
      [req.params.id, note],
    )
    if (!r) return res.status(409).json({ error: 'Only a confirmed cancellation can be marked refunded.' })
    await query(
      `INSERT INTO payment_events (id, entity_type, entity_id, event_type, amount, notes) VALUES ($1, $2, $3, 'refund_sent', $4, $5)`,
      [uid('pev'), r.entity_type, r.entity_id, r.amount, `${r.refund_number}: refund sent${note ? ` · ${note}` : ''}`],
    )
    const ent = await refundAccount(r.entity_type, r.entity_id)
    if (ent?.contact_email && Number(r.amount) > 0) {
      if (/@test\.com$/i.test(ent.contact_email)) console.log(`[refund] ${r.refund_number} sent -> ${ent.contact_email} (test address, not emailed)`)
      else {
        langOfEmail(ent.contact_email).then((lang) => sendEmail({
          to: ent.contact_email,
          subject: et(lang, 'Your VolunTrack refund {number} has been sent', { number: r.refund_number }),
          html: `<p>${hiTo(lang, ent.name)}</p><p>${et(lang, 'We’ve sent your refund of {amount} ({number}) back the same way you paid. Your bank may take a few days to show it.', { amount: `<strong>${dollars(r.amount)}</strong>`, number: escapeHtml(r.refund_number) })}</p><p>${et(lang, 'Thank you for using VolunTrack.')}</p>${emailFooterHtml(lang)}`,
        })).catch(() => {})
      }
    }
    return res.json({ ok: true })
  } catch (error) {
    console.error('mark refund sent failed:', error)
    return res.status(500).json({ error: 'Could not update the refund.' })
  }
})

// POST /api/invoices/admin/refunds/:id/withdraw — before they confirm.
router.post('/admin/refunds/:id/withdraw', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const { rows: [r] } = await query(
      `UPDATE refund_requests SET status = 'withdrawn', withdrawn_at = now(), token_hash = NULL WHERE id = $1 AND status = 'pending' RETURNING *`,
      [req.params.id],
    )
    if (!r) return res.status(409).json({ error: 'Only a cancellation they haven’t confirmed can be withdrawn.' })
    await query(
      `INSERT INTO payment_events (id, entity_type, entity_id, event_type, notes) VALUES ($1, $2, $3, 'refund_withdrawn', $4)`,
      [uid('pev'), r.entity_type, r.entity_id, `${r.refund_number}: cancellation withdrawn, the link no longer works`],
    )
    return res.json({ ok: true })
  } catch (error) {
    console.error('withdraw refund failed:', error)
    return res.status(500).json({ error: 'Could not update the refund.' })
  }
})

const REFUND_PAGE_STYLE = 'font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:48px auto;padding:0 20px;line-height:1.5;color:#1f2937'
const refundPage = (body) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>VolunTrack</title><body style="${REFUND_PAGE_STYLE}"><h2>VolunTrack</h2>${body}</body></html>`
const DEAD_LINK = '<p>This link has expired, was already used, or was withdrawn. If you still want to cancel, reply to our email or write to volunteertrackinfo@gmail.com.</p>'

async function liveRefund(token) {
  if (!/^[a-f0-9]{64}$/.test(String(token || ''))) return null
  const { rows: [r] } = await query(
    `SELECT * FROM refund_requests WHERE token_hash = $1 AND status = 'pending' AND expires_at > now()`,
    [sha256(token)],
  )
  return r || null
}

// GET /api/invoices/refund/:token — shows what confirming does. Only the POST
// changes anything, so a mail scanner opening the link can't cancel a plan.
router.get('/refund/:token', refundLimiter, requireDb, async (req, res) => {
  try {
    const r = await liveRefund(req.params.token)
    if (!r) return res.status(404).type('html').send(refundPage(DEAD_LINK))
    const ent = await refundAccount(r.entity_type, r.entity_id)
    return res.type('html').send(refundPage(`<p><strong>Cancel the VolunTrack plan for ${escapeHtml(ent?.name || 'your account')}?</strong></p>
${refundLinesHtml(r.lines || [], r.amount)}
<p>Your account will be locked as soon as you confirm. Students, volunteers and parents keep their own free accounts and hours.</p>
<form method="post" action="/api/invoices/refund/${escapeHtml(req.params.token)}"><button type="submit" style="font-size:1rem;padding:0.6rem 1.1rem;background:#b91c1c;color:#fff;border:0;border-radius:8px;cursor:pointer">Yes, cancel my plan</button></form>
<p style="color:#6b7280;font-size:0.9rem">Changed your mind? Just close this page.</p>`))
  } catch (error) {
    console.error('refund page failed:', error)
    return res.status(500).type('html').send(refundPage('<p>Something went wrong. Please try again in a minute.</p>'))
  }
})

// POST /api/invoices/refund/:token — the customer confirms.
router.post('/refund/:token', refundLimiter, requireDb, async (req, res) => {
  try {
    if (!/^[a-f0-9]{64}$/.test(String(req.params.token || ''))) return res.status(404).type('html').send(refundPage(DEAD_LINK))
    const { rows: [r] } = await query(
      `UPDATE refund_requests SET status = 'confirmed', confirmed_at = now(), token_hash = NULL
       WHERE token_hash = $1 AND status = 'pending' AND expires_at > now() RETURNING *`,
      [sha256(req.params.token)],
    )
    if (!r) return res.status(404).type('html').send(refundPage(DEAD_LINK))
    const table = ENTITY_TABLES[r.entity_type]
    await query(
      `UPDATE ${table} SET payment_status = 'unpaid', paid_at = NULL, payment_due_date = NULL, trial_ends_at = NULL,
              lock_reason = 'cancelled', lock_invoices = NULL, unlocked_for_pending = NULL WHERE id = $1`,
      [r.entity_id],
    )
    const { rows: voided } = await query(
      `UPDATE invoices SET status = 'void' WHERE entity_type = $1 AND entity_id = $2 AND status = 'sent' RETURNING id, invoice_number, amount`,
      [r.entity_type, r.entity_id],
    )
    for (const v of voided) {
      await query(
        `INSERT INTO payment_events (id, entity_type, entity_id, event_type, amount, invoice_id, notes) VALUES ($1, $2, $3, 'invoice_void', $4, $5, $6)`,
        [uid('pev'), r.entity_type, r.entity_id, v.amount, v.id, `Plan cancelled (${r.refund_number})`],
      )
    }
    await query(
      `INSERT INTO payment_events (id, entity_type, entity_id, event_type, amount, notes) VALUES ($1, $2, $3, 'refund_confirmed', $4, $5)`,
      [uid('pev'), r.entity_type, r.entity_id, r.amount, `${r.refund_number}: they confirmed cancelling · account locked${voided.length ? ` · voided ${voided.map((v) => v.invoice_number).join(', ')}` : ''}`],
    )
    const ent = await refundAccount(r.entity_type, r.entity_id)
    const paid = await paidInvoicesOf(r.entity_type, r.entity_id)
    const attachments = [
      { name: `voluntrack-refund-${r.refund_number}.pdf`, content: refundStatementPdf({ refundNumber: r.refund_number, entityName: ent?.name, accountCode: ent?.account_code, cancelOn: r.cancel_on, confirmedAt: r.confirmed_at, lines: r.lines || [], total: r.amount }) },
    ]
    if (paid.length) attachments.unshift({ name: 'voluntrack-paid-invoices.pdf', content: paidInvoicesPdf({ entityName: ent?.name, accountCode: ent?.account_code, invoices: paid }) })
    const amount = Number(r.amount)
    if (ent?.contact_email) {
      const lang = await langOfEmail(ent.contact_email)
      const t = (text, vars) => et(lang, text, vars)
      const html = `<p>${hiTo(lang, ent.name)}</p>
<p>${t('Your VolunTrack plan is cancelled and your account is now locked.')}</p>
${amount > 0 ? `<p>${t('Your refund of {amount} ({number}) goes back the same way you paid.', { amount: `<strong>${dollars(amount)}</strong>`, number: escapeHtml(r.refund_number) })} <strong>${t('Please wait 24–48 hours for your refund')}</strong>${t('; your bank may take a few more days to show it.')}</p>` : `<p>${t('Nothing is due back under our refund policy.')}</p>`}
<p>${paid.length ? t('Attached: a copy of every invoice you’ve paid ({n}) and your refund statement.', { n: paid.length }) : t('Attached: your refund statement.')}</p>
<p>${t('Thank you for using VolunTrack. If you’d like to come back, just reply to this email.')}</p>
${emailFooterHtml(lang)}`
      if (/@test\.com$/i.test(ent.contact_email)) {
        console.log(`[refund] ${r.refund_number} confirmed -> ${ent.contact_email} (test address, not emailed; ${attachments.map((a) => a.name).join(', ')})`)
      } else {
        sendEmail({ to: ent.contact_email, subject: amount > 0 ? t('Your VolunTrack plan is cancelled — refund {amount} on its way', { amount: dollars(amount) }) : t('Your VolunTrack plan is cancelled'), html, attachments })
          .catch((e) => console.error('refund confirm email failed:', e.message))
      }
    }
    emailMainAdmin((lang) => ({
      subject: et(lang, amount > 0 ? '{name} confirmed cancelling — send refund {amount}' : '{name} confirmed cancelling', { name: ent?.name || et(lang, 'A customer'), amount: dollars(amount) }),
      html: `<p>${et(lang, '{name} confirmed cancelling their plan ({refund}). Their account is locked.', { name: `<strong>${escapeHtml(ent?.name || '')}</strong>`, refund: escapeHtml(r.refund_number) })}</p>${amount > 0 ? `<p>${et(lang, 'Send {amount} back the same way they paid within 24–48 hours, then press {button} in Payment history.', { amount: `<strong>${dollars(amount)}</strong>`, button: '<em>Refund sent</em>' })}</p>` : ''}`,
    })).catch(() => {})
    return res.type('html').send(refundPage(`<p><strong>Your plan is cancelled.</strong></p>${amount > 0 ? `<p>Your refund of ${dollars(amount)} goes back the same way you paid. Please wait 24–48 hours for it to be sent.</p>` : ''}<p>We’ve emailed you a copy of every invoice you’ve paid and your refund statement. Your account is now locked.</p>`))
  } catch (error) {
    console.error('confirm cancellation failed:', error)
    return res.status(500).type('html').send(refundPage('<p>Something went wrong. Please try again in a minute.</p>'))
  }
})

export default router
