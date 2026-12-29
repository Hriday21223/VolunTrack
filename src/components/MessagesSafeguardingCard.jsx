import { ShieldCheck } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { tr } from '@/lib/i18n.js'

// Kept in step with server/routes/schoolChat.js KEEP_DAYS and the audit
// trail's default AUDIT_RETENTION_DAYS (server/audit.js).
export const MESSAGE_KEEP_DAYS = 365

// The rules for Messages, shown above the chats on the school dashboard's
// Messages tab (#1797): who can read them, how to keep them safe, and how
// long they are kept.
export default function MessagesSafeguardingCard() {
  return (
    <Card data-testid="messages-safeguarding">
      <h3 className="font-semibold mb-2 flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-brand-600" />{' '}{tr('Safeguarding and how long messages are kept')}</h3>
      <ul className="text-sm space-y-1.5 text-earth-600 dark:text-earth-300">
        <li>• {tr('Each chat is between one student and your school, not one adult. Every adviser and co-adviser at your school can read it (a co-adviser limited to some students sees only theirs).')}</li>
        <li>• {tr('Keep messages about volunteering and school. Don’t share personal phone numbers or social media, and don’t move a conversation to another app.')}</li>
        <li>• {tr('If a student tells you something that worries you about their safety, follow your school’s child protection policy and tell your safeguarding lead. VolunTrack is not watched for emergencies: if someone is in danger, call 911.')}</li>
        <li>• {tr('Messages are deleted automatically after {days} days.', { days: MESSAGE_KEEP_DAYS })}</li>
        <li>• {tr('VolunTrack keeps a record of who opened students’ records for about 13 months.')}</li>
      </ul>
    </Card>
  )
}
