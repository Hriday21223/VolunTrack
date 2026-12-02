import { useEffect, useState } from 'react'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

// The emails of the parents linked to this student (#1095), so the Log Hours
// form can refuse one as the supervisor before saving. The server checks it
// too (routes/logs.js), including the parent-consent email.
export function useLinkedParentEmails(user) {
  const [emails, setEmails] = useState([])
  const isStudent = user?.role === 'student'
  useEffect(() => {
    if (!isStudent) return undefined
    const token = localStorage.getItem('voluntrack:auth_token')
    if (!token) return undefined
    let alive = true
    fetch(`${apiUrl}/parent/my-parents`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : { parents: [] }))
      .then((d) => { if (alive) setEmails((d.parents || []).map((p) => p.email).filter(Boolean)) })
      .catch(() => {})
    return () => { alive = false }
  }, [isStudent, user?.id])
  return emails
}
