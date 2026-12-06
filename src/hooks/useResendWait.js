import { useEffect, useState } from 'react'
import { resendLeft } from '@/lib/resendWait'

// Seconds left before a new emailed code may be asked for (#1212). `sentAt`
// is when the last code went out (ms); 0 or null means no wait.
export default function useResendWait(sentAt) {
  const [now, setNow] = useState(() => Date.now())
  const left = resendLeft(sentAt, now)
  useEffect(() => {
    if (sentAt) setNow(Date.now())
  }, [sentAt])
  useEffect(() => {
    if (left <= 0) return undefined
    const t = setTimeout(() => setNow(Date.now()), 1000)
    return () => clearTimeout(t)
  }, [left, now])
  return left
}
