// Hours from past events (#1362): one school choice over the two rules that
// limit how far back an entry may be dated. "From a date on" is the lock date
// (logRules.lockedBefore, #569) and "within N days" is maxBackdateDays; the
// server's validator checks both, as before.

export function pastHoursMode(rules) {
  if (rules?.maxBackdateDays != null) return 'within'
  if (rules?.lockedBefore) return 'since'
  return 'any'
}

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// Aug 1 of the school year we're in (the same year start as reports).
export function schoolYearStart(today = new Date()) {
  const y = today.getMonth() >= 7 ? today.getFullYear() : today.getFullYear() - 1
  return `${y}-08-01`
}

// The earliest date Log Hours offers for a new entry, or '' for any.
export function earliestLogDate(rules, today = new Date()) {
  let min = ''
  if (rules?.lockedBefore) min = String(rules.lockedBefore)
  if (rules?.maxBackdateDays != null) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - Number(rules.maxBackdateDays))
    if (ymd(d) > min) min = ymd(d)
  }
  return min
}
