import { Link } from 'react-router-dom'
import { CalendarPlus, QrCode, PenLine, ArrowRight } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth.jsx'

// After a supervisor signs a student's hours (#1451): the people who sign are
// food bank, library and shelter coordinators, so this is where we tell them
// VolunTrack is free for them too. Shown only to visitors who aren't signed
// in, after the signing is done, never before it. English like the signing
// pages it sits on.
export default function OrganizerPitch({ className = '' }) {
  const { user } = useAuth()
  if (user) return null
  const points = [
    [CalendarPlus, 'Post your volunteer events and shifts, with a sign-up list and waitlist.'],
    [QrCode, 'Volunteers check in and out with a QR code at the door.'],
    [PenLine, 'Their hours are signed off for you, so no more signing sheets one by one.'],
  ]
  return (
    <div className={`rounded-2xl border border-brand-500/30 bg-brand-500/5 p-5 text-left ${className}`}>
      <p className="font-display font-semibold">Do you run volunteer events?</p>
      <p className="text-sm text-earth-500 dark:text-earth-400 mt-1">VolunTrack is free for nonprofits, libraries, shelters and anyone who hosts volunteers.</p>
      <ul className="mt-3 space-y-1.5">
        {points.map(([Icon, text]) => (
          <li key={text} className="flex items-start gap-2 text-sm"><Icon className="w-4 h-4 mt-0.5 text-brand-500 shrink-0" aria-hidden="true" /> {text}</li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link to="/register/organizer" className="btn-primary btn-sm" data-insight="Organizer pitch: post events">
          Post events free <ArrowRight className="w-4 h-4" />
        </Link>
        <Link to="/volunteer-opportunities" className="btn-ghost btn-sm" data-insight="Organizer pitch: see examples">See events on VolunTrack</Link>
      </div>
    </div>
  )
}
