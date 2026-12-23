import { useEffect, useState } from 'react'

// Whether card payments (#899, Stripe) are switched on at the backend. Shared
// by PayByCard.jsx, the customer's HowPaymentWorks and Admin → Money (#1800).
// Asked once per page load.

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const token = () => localStorage.getItem('voluntrack:auth_token')

let enabledPromise = null
function cardPaymentsEnabled() {
  if (!enabledPromise) {
    enabledPromise = fetch(`${apiUrl}/invoices/card-payments`, { headers: { Authorization: `Bearer ${token()}` } })
      .then((r) => (r.ok ? r.json() : { enabled: false }))
      .then((d) => Boolean(d.enabled))
      .catch(() => false)
  }
  return enabledPromise
}

/** Whether card payments are on (false until known). */
export function useCardPayments() {
  const [enabled, setEnabled] = useState(false)
  useEffect(() => {
    let alive = true
    cardPaymentsEnabled().then((on) => { if (alive) setEnabled(on) })
    return () => { alive = false }
  }, [])
  return enabled
}
