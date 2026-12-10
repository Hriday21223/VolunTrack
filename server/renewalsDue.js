// Renewals due (#1316): a school or organization is due when its renewal date
// (payment_due_date) or an unpaid invoice's due date falls on or before the
// last day of this Chicago month — so ones already late count too. One SQL
// rule for the Today card and the customer lists' "Due this month" filter.
// A free club or a school its organization pays for has no renewal of its own.

export const MONTH_END = `(date_trunc('month', now() AT TIME ZONE 'America/Chicago') + interval '1 month - 1 day')::date`

export function renewalDueSql(alias, entityType) {
  if (!['s', 'o'].includes(alias) || !['school', 'organization'].includes(entityType)) throw new Error('bad renewalDueSql args')
  const ownRenewal = entityType === 'school'
    ? `(${alias}.plan IS DISTINCT FROM 'club' AND ${alias}.organization_id IS NULL AND ${alias}.payment_due_date <= ${MONTH_END})`
    : `(${alias}.payment_due_date <= ${MONTH_END})`
  return `(COALESCE(${ownRenewal}, false) OR EXISTS (SELECT 1 FROM invoices i WHERE i.entity_type = '${entityType}' AND i.entity_id = ${alias}.id
    AND i.status NOT IN ('paid', 'void') AND i.due_date <= ${MONTH_END}))`
}
