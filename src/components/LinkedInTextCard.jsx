import { useMemo, useState } from 'react'
import { Linkedin, Copy, Check, ExternalLink } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { useFeature } from '@/lib/useFeature.js'
import { linkedinVolunteerEntries, linkedinEntryText, LINKEDIN_VOLUNTEER_ADD_URL } from '@/lib/linkedin.js'
import { tr } from '@/lib/i18n.js'

// Reports → LinkedIn volunteer text (#1837, switch `linkedin_text`): approved
// hours as LinkedIn volunteer experience entries to copy. No LinkedIn API:
// the button only opens LinkedIn's own add form.
export default function LinkedInTextCard({ logs }) {
  const on = useFeature('linkedin_text')
  const entries = useMemo(() => linkedinVolunteerEntries(logs), [logs])
  const [copied, setCopied] = useState(null)
  if (!on) return null

  const copy = async (e) => {
    try {
      await navigator.clipboard.writeText(linkedinEntryText(e))
      setCopied(e.key)
      setTimeout(() => setCopied(null), 1500)
    } catch { /* the text stays on screen to copy by hand */ }
  }

  return (
    <Card>
      <h3 className="font-display font-semibold flex items-center gap-2"><Linkedin className="w-4 h-4 text-brand-600" />{' '}{tr('LinkedIn volunteer experience')}</h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mt-0.5">{tr('Your approved hours as entries to paste into LinkedIn. Nothing is sent to LinkedIn.')}</p>
      {entries.length === 0 ? (
        <p className="text-sm mt-3">{tr('No approved hours yet. Ask a supervisor to sign your hours first.')}</p>
      ) : (
        <div className="mt-3 space-y-3">
          {entries.map((e) => (
            <div key={e.key} className="rounded-xl border border-earth-200 dark:border-earth-700 p-3">
              <div className="flex items-start justify-between gap-3">
                <pre className="text-xs whitespace-pre-wrap font-sans min-w-0">{linkedinEntryText(e)}</pre>
                <button type="button" className="btn-secondary btn-sm shrink-0" onClick={() => copy(e)}>
                  {copied === e.key ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}{' '}{copied === e.key ? tr('Copied') : tr('Copy')}
                </button>
              </div>
            </div>
          ))}
          <a href={LINKEDIN_VOLUNTEER_ADD_URL} target="_blank" rel="noopener noreferrer" className="btn-primary btn-sm inline-flex items-center gap-1">
            <ExternalLink className="w-4 h-4" />{' '}{tr('Open LinkedIn’s add form')}
          </a>
          <p className="text-xs text-earth-500">{tr('If the form doesn’t open, go to your LinkedIn profile, then Add profile section, then Volunteer experience.')}</p>
        </div>
      )}
    </Card>
  )
}
