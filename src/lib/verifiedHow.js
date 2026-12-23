import { tr } from '@/lib/i18n.js'

// Who confirmed an approved entry on the college link (#1804). The kinds come
// from verifiedHow() in server/routes/portfolio.js; never a person's name.
export function verifiedHowLabel(how) {
  switch (how) {
    case 'transcript': return tr('From a signed VolunTrack transcript')
    case 'school': return tr('Approved by the school')
    case 'organizer': return tr('Confirmed by the event organizer')
    case 'organization': return tr('Approved by the school district')
    case 'supervisor_in_person': return tr('Signed by the supervisor in person')
    case 'supervisor_email': return tr('Confirmed by the supervisor by email')
    default: return tr('Approved')
  }
}
