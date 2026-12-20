import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { MailX, MailCheck } from 'lucide-react'
import Card from '@/components/Card.jsx'
import BrandMark from '@/components/BrandMark.jsx'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

// /email-preferences?k=&id=&t= (#1641): opened from the unsubscribe link in a
// marketing email to a school or organization. Opening it changes nothing;
// the button does (so a mail scanner can't unsubscribe anyone).
export default function EmailPreferences() {
  const [params] = useSearchParams()
  const link = { k: params.get('k') || '', id: params.get('id') || '', t: params.get('t') || '' }
  const qs = new URLSearchParams(link).toString()
  const [info, setInfo] = useState(null) // { name, unsubscribed }
  const [state, setState] = useState('loading') // loading | ready | gone | error
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    fetch(`${apiUrl}/customer-emails/info?${qs}`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}))
        if (r.status === 404) { setState('gone'); return }
        if (!r.ok) throw new Error(d.error)
        setInfo(d); setState('ready')
      })
      .catch(() => setState('error'))
  }, [qs])

  const choose = async (off) => {
    setBusy(true); setError('')
    try {
      const r = await fetch(`${apiUrl}/customer-emails/${off ? 'unsubscribe' : 'resubscribe'}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(link),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || tr('Could not save that. Please try again.'))
      setInfo((i) => ({ ...i, unsubscribed: off }))
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen grid place-items-center p-4 bg-earth-50 dark:bg-[#08110c]">
      <Card className="w-full max-w-md text-center">
        <div className="flex justify-center mb-4"><BrandMark /></div>
        {state === 'loading' && <p className="text-sm text-earth-500">{tr('Loading…')}</p>}
        {state === 'gone' && <p className="text-sm">{tr('This link doesn’t work. Ask us from the Contact page instead.')} <Link to="/contact" className="text-brand-700 dark:text-brand-300 hover:underline">{tr('Contact us')}</Link></p>}
        {state === 'error' && <p role="alert" className="text-sm text-red-600">{tr('Could not load that. Please try again.')}</p>}
        {state === 'ready' && info && (
          <>
            {info.unsubscribed ? <MailX className="w-8 h-8 mx-auto text-earth-400" aria-hidden="true" /> : <MailCheck className="w-8 h-8 mx-auto text-brand-600" aria-hidden="true" />}
            <h1 className="mt-2 font-display font-semibold text-lg">{info.name}</h1>
            <p className="mt-2 text-sm text-earth-600 dark:text-earth-300">
              {info.unsubscribed
                ? tr('You’re unsubscribed from VolunTrack’s offers and news emails. Invoices, receipts and account emails still come.')
                : tr('Stop VolunTrack’s offers and news emails, like referral invites? Invoices, receipts and account emails still come.')}
            </p>
            {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
            <button type="button" disabled={busy} onClick={() => choose(!info.unsubscribed)} className={`${info.unsubscribed ? 'btn-secondary' : 'btn-primary'} mt-5 w-full`} data-no-success>
              {busy ? tr('Saving…') : info.unsubscribed ? tr('Subscribe again') : tr('Unsubscribe')}
            </button>
          </>
        )}
      </Card>
    </div>
  )
}
