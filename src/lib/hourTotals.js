// Hours split by where they stand (#1795), for Reports and its PDF. Rejected
// hours count nowhere (like countedLogs). `pending` = waiting for a
// supervisor, organizer or school to answer; `notSent` = never sent to
// anyone (self-reported).
export function hourTotals(logs) {
  const out = { total: 0, approved: 0, pending: 0, notSent: 0 }
  for (const l of logs || []) {
    const s = l?.verificationStatus || l?.verification_status
    if (s === 'rejected') continue
    const h = Number(l?.hours) || 0
    out.total += h
    if (s === 'approved') out.approved += h
    else if (s === 'pending') out.pending += h
    else out.notSent += h
  }
  for (const k of Object.keys(out)) out[k] = Math.round(out[k] * 100) / 100
  return out
}
