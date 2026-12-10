import { createContext, useContext } from 'react'
import { useQueryParam } from '@/lib/useQueryParam.js'
import { useAuth } from '@/hooks/useAuth.jsx'
import { LEGAL_AUDIENCES, legalAudienceFor } from '@/lib/legal.js'

// Which version of the Terms / Privacy pages is shown (#1343): ?for=student|
// parent|organizer|school|org, or ?for=all for the full text; with neither,
// the signed-in account's own kind, else everyone. One legal text: each
// version only hides what doesn't apply, never says anything different.
export const AUDIENCE_LABEL = { all: 'Everyone', student: 'Students', parent: 'Parents', organizer: 'Volunteer Task Makers', school: 'Schools', org: 'Organizations' }

// Short codes for marking sections: S student, P parent, V organizer
// (Volunteer Task Maker), C school, O organization.
const CODE = { S: 'student', P: 'parent', V: 'organizer', C: 'school', O: 'org' }

export const LegalAudienceContext = createContext('all')

export function useLegalAudience() {
  const { user } = useAuth()
  const [raw, setRaw] = useQueryParam('for')
  const audience = raw === 'all' || LEGAL_AUDIENCES.includes(raw) ? raw : legalAudienceFor(user?.role) || 'all'
  return [audience, (a) => setRaw(a)]
}

/** Does a part marked `who` ("S V", or nothing = everyone) show for this audience? */
export function showsFor(who, audience) {
  if (!who || audience === 'all') return true
  return who.split(/\s+/).some((c) => CODE[c] === audience)
}

export const useShows = (who) => showsFor(who, useContext(LegalAudienceContext))
