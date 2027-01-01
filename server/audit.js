import { createHmac } from 'crypto'
import { query, hasDatabase } from './db.js'
import { uid } from './ids.js'

// Append-only audit trail for access to student data. See #146.
//
// The rule this module exists to enforce: a *read* of a minor's record must
// leave a trace. Authorization across server/routes/*.js is default-deny and
// sound, but a permitted read used to be invisible — so "which staff member
// opened this student's file?" had no answer anywhere in the system.
//
// Critically, this must be the write path for presigned download URLs (#143
// step 2). A presigned URL is a bearer credential that outlives the request:
// the tenant's object store only ever sees "an access key fetched an object",
// never which VolunTrack user asked for it. The mint call is the only moment
// that identity exists. If it isn't recorded here, it is gone for good.

// Actions are a closed set so a typo can't silently create a category nobody
// queries. Add deliberately.
export const AUDIT = {
  PROOF_URL_MINTED: 'proof.download_url_minted',
  PDF_READ: 'pdf.read',
  STUDENT_ADDED: 'student.added',
  STUDENT_LIST_READ: 'student.list_read',
  // An adviser's private notes on a student (#567).
  STUDENT_NOTES_READ: 'student.notes_read',
  // An adviser set or corrected a student's grade (#581).
  STUDENT_GRADE_SET: 'student.grade_set',
  STUDENT_NOTE_ADDED: 'student.note_added',
  STUDENT_NOTE_DELETED: 'student.note_deleted',
  STAFF_ADDED: 'staff.added',
  STAFF_REMOVED: 'staff.removed',
  STAFF_SCOPE_CHANGED: 'staff.scope_changed',
  // The main account of a school or organization was offered to, or taken
  // over by, a new person (#550).
  HANDOVER_INVITED: 'account.handover_invited',
  HANDOVER_ACCEPTED: 'account.handover_accepted',
  HOURS_REVIEWED: 'hours.reviewed',
  // An adviser added approved hours for several students at once (#539).
  HOURS_ADDED_FOR_GROUP: 'hours.added_for_group',
  PDF_REVIEWED: 'pdf.reviewed',
  SSO_CONFIG_CHANGED: 'sso.config_changed',
  STORAGE_CONFIG_CHANGED: 'storage.config_changed',
  // A signed transcript is a portable copy of a student's whole record that
  // outlives the request, so issuing one is recorded like a download URL.
  TRANSCRIPT_ISSUED: 'transcript.issued',
  TRANSCRIPT_IMPORTED: 'transcript.imported',
  // Erasing an account is the one write worth recording here: afterwards
  // there is no row left to ask about it.
  ACCOUNT_DELETED: 'account.deleted',
  // The sign-in address moved: whoever controls the new one now controls the
  // account, so who and when is kept (the addresses themselves are not).
  EMAIL_CHANGED: 'account.email_changed',
  // A document moved out of our database into the school's own bucket. The
  // bytes passed through our server once, which is worth a record.
  PDF_MIGRATED: 'pdf.migrated',
  // Moving a student between schools hands a whole volunteer record to a
  // different roster, so both halves — the ask and the decision — are kept.
  TRANSFER_REQUESTED: 'transfer.requested',
  TRANSFER_DECIDED: 'transfer.decided',
  // The admin signed in as one of the five live test accounts (#890).
  TEST_ACCOUNT_SIGNIN: 'admin.test_account_signin',
  TEST_ACCOUNT_PIN_SET: 'admin.test_account_pin_set',
  TEST_ACCOUNT_RETURN: 'admin.test_account_return',
  // The admin team (#909): who was invited, joined or removed.
  ADMIN_INVITED: 'admin.invited',
  ADMIN_ADDED: 'admin.added',
  ADMIN_REMOVED: 'admin.removed',
  ADMIN_PERMISSIONS_CHANGED: 'admin.permissions_changed',
  UNLOCK_PIN_REMOVED: 'admin.unlock_pin_removed',
  // An admin checked the PIN for a picture key reset, so the person was emailed a reset link.
  ADMIN_PICTURE_KEY_RESET: 'admin.picture_key_reset',
  // The main admin changed which actions need their OK (#1168).
  OWNER_OK_CHANGED: 'admin.owner_ok_changed',
  // An admin merged a duplicate account into another, or undid it (#1229).
  ACCOUNT_MERGED: 'account.merged',
  ACCOUNT_MERGE_UNDONE: 'account.merge_undone',
  // A school made one of its students' inactive accounts active again (#1170).
  STUDENT_REACTIVATED: 'student.reactivated',
  // A school or club adviser made a student a club leader, or stopped (#1801).
  CLUB_LEADER_CHANGED: 'student.club_leader_changed',
  // Read-only and limited logins (#1833): a school helper's or organization
  // login's access changed, a student was marked graduated (alumni), and a
  // co-admin was lent one student's data for a while, or used it.
  ACCESS_LEVEL_CHANGED: 'staff.access_changed',
  STUDENT_GRADUATED_CHANGED: 'student.graduated_changed',
  STUDENT_DATA_GRANTED: 'admin.student_data_granted',
  STUDENT_DATA_GRANT_ENDED: 'admin.student_data_grant_ended',
  STUDENT_DATA_VIEWED: 'admin.student_data_viewed',
  // Event check-in helper links (#1801): made, turned off, and used (actor =
  // the organizer who made the link).
  CHECKIN_HELPER_CREATED: 'checkin_helper.created',
  CHECKIN_HELPER_REVOKED: 'checkin_helper.revoked',
  CHECKIN_HELPER_USED: 'checkin_helper.used',
  // A VolunTrack admin verified a partner nonprofit, or removed it (#1801).
  PARTNER_VERIFIED: 'partner.verified',
  PARTNER_UNVERIFIED: 'partner.unverified',
  // An admin downloaded every account, or every invoice, as a CSV (#1160).
  USERS_EXPORTED: 'admin.users_exported',
  INVOICES_EXPORTED: 'admin.invoices_exported',
  // A tenant's own hour-logging rules. Changing them retroactively decides
  // whose entries count, so the current value of the column is not enough of
  // an answer on its own.
  REQUIREMENTS_CHANGED: 'requirements.changed',
  // A school, organization, Task Maker or VolunTrack admin turned optional
  // features on or off (#1832, server/featureSwitches.js).
  FEATURES_CHANGED: 'features.changed',
  // Mentor matching (#1837): a school approved or removed a mentor, paired
  // or un-paired a student, or read a pair's messages.
  MENTOR_CHANGED: 'mentor.changed',
  MENTOR_MESSAGES_READ: 'mentor.messages_read',
  // Hours that look unusual (#1842): an adviser read the flags, or marked one
  // fine; and a school's data retention choice, preview and delete run.
  ANOMALY_FLAGS_READ: 'student.anomaly_flags_read',
  ANOMALY_FLAG_REVIEWED: 'student.anomaly_flag_reviewed',
  RETENTION_CHANGED: 'retention.changed',
  RETENTION_PREVIEWED: 'retention.previewed',
  RETENTION_RUN: 'retention.run',
  // The admin downloaded the email waitlist (#1805): a list of addresses.
  WAITLIST_EXPORTED: 'admin.waitlist_exported',
  // A school moved its whole roster up a grade (or undid it): one write that
  // changes every student's record, so who did it and when is kept (#481).
  GRADES_ADVANCED: 'roster.grades_advanced',
  GRADES_ADVANCE_UNDONE: 'roster.grades_advance_undone',
  // An adviser connected Google Classroom, or imported classes from it or
  // Clever (#608): students' names and emails came in from outside.
  ROSTER_CONNECTED: 'roster.connected',
  ROSTER_SYNCED: 'roster.synced',
  // A OneRoster sync unlinked a student who left the school's roster, because
  // the adviser ticked them (#1856). Their account and hours stay.
  ROSTER_STUDENT_UNLINKED: 'roster.student_unlinked',
  // A public API key was made or revoked (#622). Never the key itself.
  INTEGRATION_ACCESS_GRANTED: 'api_key.created',
  INTEGRATION_ACCESS_REVOKED: 'api_key.revoked',
  // A webhook address was added, changed or removed (#1840): where students'
  // hours and names get sent changed. Never the signing secret.
  WEBHOOK_CHANGED: 'webhook.changed',
  // Students' records read through an API key (#622): actor = who made the key.
  API_STUDENTS_READ: 'api.students_read',
  API_HOURS_READ: 'api.hours_read',
  // Hours approved, sent back or added through a key with hours:write (#1382).
  API_HOURS_REVIEWED: 'api.hours_reviewed',
  API_HOURS_ADDED: 'api.hours_added',
  // An admin replaced or cleared an email provider key. Which keys, never the
  // values: whoever holds a key can send mail as VolunTrack.
  EMAIL_PROVIDER_CHANGED: 'email.provider_changed',
  // Students' emergency phone numbers shown to an event organizer (#639).
  EMERGENCY_CONTACTS_READ: 'emergency_contact.read',
  EMERGENCY_CONTACT_CHANGED: 'emergency_contact.changed',
  // A school changed an adult's background-check status, or an adviser
  // approved or turned down a parent's carpool post (#1839).
  BACKGROUND_CHECK_CHANGED: 'background_check.changed',
  CARPOOL_DECIDED: 'carpool.decided',
  // A linked parent looked at which volunteer tasks their child signed up
  // for — where a minor will be, and when.
  CHILD_TASKS_READ: 'child.tasks_read',
  // A student turned their public volunteer portfolio on or off, changed what
  // it shows, or replaced its link: who can see a minor's record changed.
  PORTFOLIO_CHANGED: 'portfolio.changed',
  // A linked parent set a new password for their child or removed the
  // child's unlock PIN, after their own two-step check (#1370).
  PARENT_ACCOUNT_HELP: 'parent.account_help',
  // A parent made an account for a child with no email (#1372).
  PARENT_CHILD_CREATED: 'parent.child_created',
}

// Correlates events by the same person after their account is deleted (the
// FKs null out, deliberately) without retaining the identity. Keyed off a
// dedicated secret so rotating it only breaks correlation, never data.
function actorHash(actorId) {
  if (!actorId) return null
  const key = process.env.AUDIT_HASH_KEY || process.env.JWT_SECRET
  if (!key) return null
  return createHmac('sha256', key).update(String(actorId)).digest('hex').slice(0, 32)
}

// req.ip, never the first entry of X-Forwarded-For (#1398): that one is
// whatever a direct caller typed. Behind the website, trust proxy plus
// server/siteProxy.js make req.ip the person's own address.
function clientIp(req) {
  return String(req?.ip || '').slice(0, 64) || null
}

/**
 * Record one audit event. Never throws and never blocks the caller's
 * response: a failed audit write must not turn a legitimate read into a 500.
 * It is logged loudly instead, so a broken trail is visible in the logs
 * rather than silently empty.
 *
 * Deliberately NOT awaited by route handlers — call it and move on.
 */
export function recordAudit(req, {
  action,
  outcome = 'allowed',
  subjectUserId = null,
  schoolId = null,
  organizationId = null,
  objectType = null,
  objectId = null,
  meta = null,
}) {
  if (!hasDatabase() || !action) return

  const auth = req?.auth || {}
  const actorId = auth.sub || null

  // Fire-and-forget by default: callers do not await this, and the .catch()
  // keeps it from ever becoming an unhandled rejection. The promise is
  // returned so recordAuditNow() can await the one case that needs the row
  // written before what it references disappears.
  return query(
    `INSERT INTO audit_events
       (id, actor_id, actor_role, actor_hash, action, outcome, subject_user_id,
        school_id, organization_id, object_type, object_id, ip, user_agent, meta)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [
      uid('aud'),
      actorId,
      auth.role || 'anonymous',
      actorHash(actorId),
      action,
      outcome,
      subjectUserId,
      schoolId,
      organizationId,
      objectType,
      objectId,
      clientIp(req),
      (req?.headers?.['user-agent'] || '').slice(0, 300) || null,
      // Never put a credential in here — notably not a presigned URL, which
      // is itself a live grant. Store the object key and expiry instead.
      meta ? JSON.stringify(meta) : null,
    ],
  ).catch((error) => {
    console.error('audit write failed:', action, error.message)
  })
}

/**
 * The same event, awaited. Used only where the row being recorded is about to
 * disappear — account deletion, whose actor_id references the user row being
 * deleted, so a late fire-and-forget insert would fail its foreign key and
 * lose the one event nobody can reconstruct afterwards.
 *
 * Still never throws: a failed audit write must not turn a completed delete
 * into a 500.
 */
export async function recordAuditNow(req, event) {
  await recordAudit(req, event)
}

// Events older than this are pruned. Long enough to investigate an incident
// reported a school year later; bounded so the table can't grow forever on a
// free-tier Postgres.
export function retentionDays() {
  const raw = Number(process.env.AUDIT_RETENTION_DAYS)
  return Number.isFinite(raw) && raw >= 30 ? Math.floor(raw) : 400
}

export async function pruneAuditEvents() {
  const days = retentionDays()
  const { rowCount } = await query(
    `DELETE FROM audit_events WHERE created_at < now() - ($1 || ' days')::interval`,
    [String(days)],
  )
  return { deleted: rowCount || 0, retentionDays: days }
}
