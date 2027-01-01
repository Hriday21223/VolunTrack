import { MessageCircle } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { useAuth } from '@/hooks/useAuth.jsx'
import { WHATSAPP_NUMBER, WHATSAPP_URL } from '@/lib/business.js'
import { tr } from '@/lib/i18n.js'

// "Chat on WhatsApp": a card on Contact, one line (`compact`) in the Help box.
// Not shown to a signed-in student under 13: WhatsApp is for 13 and up.
export default function WhatsAppChat({ compact = false }) {
  const { user } = useAuth()
  if (user?.under13) return null
  const note = tr('Messages only. We can’t take calls or texts on this number.')
  if (compact) {
    return (
      <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" title={note} className="flex items-center justify-center gap-1.5 text-xs text-brand-700 dark:text-brand-300 hover:underline" data-testid="whatsapp-chat">
        <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" /> {tr('Chat on WhatsApp')} · <span dir="ltr">{WHATSAPP_NUMBER}</span>
      </a>
    )
  }
  return (
    <Card data-testid="whatsapp-chat">
      <h3 className="font-display font-semibold flex items-center gap-2 mb-2"><MessageCircle className="w-4 h-4 text-brand-600" /> WhatsApp</h3>
      <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="btn-secondary btn-sm">{tr('Chat on WhatsApp')}</a>
      <p className="text-sm font-medium mt-2" dir="ltr">{WHATSAPP_NUMBER}</p>
      <p className="text-sm text-earth-500 dark:text-earth-400 mt-1">{note}</p>
    </Card>
  )
}
