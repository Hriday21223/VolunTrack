import { Link } from 'react-router-dom'
import { MessagesSquare } from 'lucide-react'
import { tr } from '@/lib/i18n.js'
import { eventChatPath } from '@/lib/eventChat.js'

// Opens an event's group messages (#1625). Shown to its organizer and
// co-hosts (My Tasks), its approved volunteers (Attendance) and their parents.
export default function EventChatButton({ taskId, className = '' }) {
  return (
    <Link to={eventChatPath(taskId)} className={`btn-secondary btn-sm inline-flex items-center gap-1 ${className}`}>
      <MessagesSquare className="w-4 h-4" aria-hidden="true" /> {tr('Event messages')}
    </Link>
  )
}
