// The owner's OK (#1166): a co-admin's risky action answers 202 with
// `approvalNeeded` instead of happening. Returns the message to show (and
// tells the approvals card to reload), or null when the action went through.
export function approvalMessage(d) {
  if (!d?.approvalNeeded) return null
  window.dispatchEvent(new Event('voluntrack:approvals-changed'))
  return d.message || 'Sent to the main admin to approve.'
}

// For a fetch Response: the message when it was sent to the owner instead of
// done (202), else null. Reads a clone, so the caller can still read the body.
export async function ownerOkNeeded(res) {
  if (res.status !== 202) return null
  return approvalMessage(await res.clone().json().catch(() => ({})))
}
