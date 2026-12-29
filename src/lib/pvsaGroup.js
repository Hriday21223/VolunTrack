// The age group for the President's Volunteer Service Award (#1534), kept
// on this device only (never in the account). '' = not picked yet, 'none' =
// hide PVSA. Shared by the dashboard's awards card and Settings (#1795).
export const PVSA_GROUP_KEY = 'voluntrack:pvsa-group'

export function readPvsaGroup() {
  try { return localStorage.getItem(PVSA_GROUP_KEY) || '' } catch { return '' }
}

export function savePvsaGroup(value) {
  try {
    if (value) localStorage.setItem(PVSA_GROUP_KEY, value)
    else localStorage.removeItem(PVSA_GROUP_KEY)
  } catch { /* private mode: it just isn't kept */ }
}
