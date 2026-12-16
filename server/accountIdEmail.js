import { query } from './db.js'
import { sendAccountIdEmail } from './email.js'

// Sends a new account its account ID email (#1502), reading the codes from the
// database (users.account_code is set by a trigger, so it's there after the
// insert; a school's or organization's customer code too). Fire and forget:
// never throws, so a failed email can't fail a sign-up.
export function emailAccountId(userId, language = null) {
  ;(async () => {
    const { rows } = await query(
      `SELECT u.email, u.name, u.role, u.account_code, u.language,
              s.account_code AS school_code, o.account_code AS org_code
         FROM users u
         LEFT JOIN schools s ON s.id = u.school_id AND u.role = 'school'
         LEFT JOIN organizations o ON o.id = u.organization_id AND u.role = 'org'
        WHERE u.id = $1`,
      [userId],
    )
    const u = rows[0]
    if (!u?.account_code) return
    await sendAccountIdEmail({
      to: u.email,
      name: u.name,
      accountCode: u.account_code,
      customerCode: u.school_code || u.org_code || null,
      customerKind: u.org_code ? 'org' : u.school_code ? 'school' : null,
      language: language || u.language,
    })
  })().catch((e) => console.error('account id email failed:', e.message))
}
