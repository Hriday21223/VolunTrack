import { useEffect, useState } from 'react'

// Whether sign-up is invite-only right now (Dec 22, 2026): the public
// early-access switch, asked once per page load. False until it answers, so
// a slow or failed request just shows the page as if it were open.
let cached = null
export function useEarlyAccessOn() {
  const [on, setOn] = useState(cached === true)
  useEffect(() => {
    if (cached !== null) return undefined
    let live = true
    fetch(`${import.meta.env.VITE_API_URL || '/api'}/settings/early-access`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { cached = Boolean(d?.on); if (live) setOn(cached) })
      .catch(() => {})
    return () => { live = false }
  }, [])
  return on
}

// Where someone without a code can ask for one: each post says a word to
// comment, and the automation DMs a code (the word changes from post to post).
export const EARLY_ACCESS_INSTAGRAM = 'https://www.instagram.com/volunteertrackofficial'
