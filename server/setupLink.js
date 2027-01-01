// The one-time link that sets a password on an account we made for someone:
// a parent after approving their child (#1099), or a school or organization
// after a call (server/bookingAccount.js). Only the token's hash is stored.
import { createHash } from 'node:crypto'

// The prefix is from when only parents had one; changing it would end links already sent.
export const setupHash = (t) => createHash('sha256').update(`voluntrack-parent-setup:${t}`).digest('hex')
