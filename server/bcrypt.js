// The bcrypt used for every password and code hash (#1473). The native
// `bcrypt` package does the same work as `bcryptjs` about three times faster
// and off the main thread, which matters on a small server; the hashes are
// the same format, so existing ones keep working. If the native build can't
// load (an odd platform), it falls back to bcryptjs so sign-in never breaks.
import bcryptjs from 'bcryptjs'

let impl = bcryptjs
try {
  impl = (await import('bcrypt')).default
} catch (e) {
  console.warn('Native bcrypt unavailable, using bcryptjs:', e.message)
}

export default {
  hash: (data, rounds) => impl.hash(data, rounds),
  compare: (data, hash) => impl.compare(data, hash),
}
