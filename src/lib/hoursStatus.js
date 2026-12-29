// How a school's reports and exports name each entry's status (#1797), so
// hours nobody has approved can never be read as approved: "Approved" only
// for approved entries, "Not yet approved" for everything still open, and
// approved totals never include them. Pure (tests/hoursStatus.test.js);
// English, like the rest of the CSV and PDF exports.

export const STATUS_EXPORT_LABELS = {
  approved: 'Approved',
  rejected: 'Rejected (not counted)',
  pending: 'Not yet approved',
}

/** The export label for a stored verification status (none, pending, approved, rejected, …). */
export function statusLabel(status) {
  if (status === 'approved') return STATUS_EXPORT_LABELS.approved
  if (status === 'rejected' || status === 'withdrawn') return STATUS_EXPORT_LABELS.rejected
  return STATUS_EXPORT_LABELS.pending
}

/** 'Yes' only for approved entries. */
export function countsAsApproved(status) {
  return status === 'approved' ? 'Yes' : 'No'
}

// Column headings for hour totals, shared by the CSVs and the PDF.
export const HOURS_HEADINGS = {
  approved: 'Approved Hours',
  pending: 'Not Yet Approved Hours (not final)',
  rejected: 'Rejected Hours (not counted)',
  all: 'All Logged (approved + not yet approved)',
}
