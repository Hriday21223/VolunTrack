// Wrong kind of account (Dec 21, 2026): a person who made a student account
// but is really a parent (or the other way round) can switch it themselves,
// only while it's still empty, so nothing that belongs to one kind of account
// ends up on another. Once per account, and an adult account (parent, event
// host) needs a date of birth showing 18 or older, as at sign-up. Pure, so it's tested without a database.
export const SWITCHABLE_ROLES = ['student', 'parent', 'volunteer']

// What stops this account switching to `to`, as a message, or null.
// `row`: the account (role, school_id, organization_id, username,
// turns_13_on, parental_consent_status, account_type_changed_at); `usage`: counts of what it owns.
export function accountTypeProblem(row, to, usage = {}, today = new Date()) {
  if (!row) return 'Account not found.'
  if (!SWITCHABLE_ROLES.includes(to)) return 'Pick a student, parent or event host account.'
  if (!SWITCHABLE_ROLES.includes(row.role)) return 'This kind of account can\'t be switched here. Contact us.'
  if (row.role === to) return 'Your account is already that kind.'
  if (row.username) return 'An account a parent made can\'t be switched. Ask your parent.'
  if (row.account_type_changed_at) return 'You already changed your account type once. Contact us if it needs to change again.'
  if (row.parental_consent_status === 'pending') return 'A parent still needs to approve this account.'
  // A parent approved it as their child's account, so it stays one.
  if (row.parental_consent_status === 'approved' && row.role === 'student') return 'A parent approved this as a child\'s account, so it can\'t be switched. Ask your parent.'
  if (row.turns_13_on && new Date(row.turns_13_on) > today) return 'Ask a parent or guardian for help with this.'
  if (row.school_id || row.organization_id) return 'Your account is linked to a school. Leave the school first, or ask your school.'
  if ((usage.logs || 0) > 0) return 'Your account already has hours logged, so it can\'t be switched. Make a new account of the right kind instead.'
  if ((usage.tasks || 0) > 0) return 'Your account has events you posted, so it can\'t be switched.'
  if ((usage.links || 0) > 0) return 'Your account is linked to a parent or child, so it can\'t be switched.'
  if ((usage.signups || 0) > 0) return 'Your account is signed up for events, so it can\'t be switched.'
  return null
}
