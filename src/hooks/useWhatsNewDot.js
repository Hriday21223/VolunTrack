import { useEffect, useState } from 'react'
import { hasUnseen } from '@/lib/whatsNew.js'
import { useAuth } from '@/hooks/useAuth.jsx'

// Whether to show the "What's new" dot (#708); clears when the page is opened.
export function useWhatsNewDot() {
  const { user } = useAuth()
  const role = user?.role
  const [unseen, setUnseen] = useState(() => hasUnseen(role))
  useEffect(() => {
    setUnseen(hasUnseen(role))
    const off = () => setUnseen(hasUnseen(role))
    window.addEventListener('voluntrack:whats-new-seen', off)
    return () => window.removeEventListener('voluntrack:whats-new-seen', off)
  }, [role])
  return unseen
}
