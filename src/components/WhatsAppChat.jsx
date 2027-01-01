import { MessageCircle } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth.jsx'
import { WHATSAPP_NUMBER, WHATSAPP_URL } from '@/lib/business.js'
import { tr } from '@/lib/i18n.js'

// "Chat on WhatsApp": one line in the Help box. Not shown to a signed-in
// student under 13: WhatsApp is for 13 and up.
export default function WhatsAppChat() {
  const { user } = useAuth()
  if (user?.under13) return null
  return (
    <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" title={tr('Messages only. We can’t take calls or texts on this number.')} className="flex items-center justify-center gap-1.5 text-xs text-brand-700 dark:text-brand-300 hover:underline" data-testid="whatsapp-chat">
      <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" /> {tr('Chat on WhatsApp')} · <span dir="ltr">{WHATSAPP_NUMBER}</span>
    </a>
  )
}
