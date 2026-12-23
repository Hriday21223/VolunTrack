import { useEffect, useRef, useState } from 'react'
import { Smartphone, ArrowRight } from 'lucide-react'
import { tr } from '@/lib/i18n.js'

const API = import.meta.env.VITE_API_URL || '/api'

async function post(path, body) {
  const res = await fetch(`${API}/auth/phone-approval${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || tr('Could not reach your phone.'))
  return data
}

// Phone sign-in approval (Dec 22, 2026), the computer's side: sends the
// request to the phone app, shows the number to tap there, and checks every
// 2 seconds until the phone answers. onApproved(id) finishes the sign-in.
export default function PhoneApprovalStep({ tempToken, onApproved, onDenied }) {
  const [state, setState] = useState('starting') // starting | waiting | denied | expired | error
  const [number, setNumber] = useState(null)
  const [err, setErr] = useState('')
  const [run, setRun] = useState(0)
  const done = useRef(false)

  useEffect(() => {
    let live = true
    let timer = null
    done.current = false
    setState('starting')
    setErr('')
    setNumber(null)
    ;(async () => {
      try {
        const started = await post('/start', { tempToken })
        if (!live) return
        setNumber(started.number)
        setState('waiting')
        const check = async () => {
          if (!live || done.current) return
          try {
            const { status } = await post(`/${encodeURIComponent(started.id)}/status`, { tempToken })
            if (!live) return
            if (status === 'approved') {
              done.current = true
              onApproved(started.id)
              return
            }
            if (status === 'denied') { setState('denied'); onDenied?.(); return }
            if (status === 'expired' || status === 'cancelled') { setState('expired'); return }
          } catch (e) {
            if (!live) return
            setErr(e.message)
            setState('error')
            return
          }
          timer = setTimeout(check, 2000)
        }
        timer = setTimeout(check, 2000)
      } catch (e) {
        if (!live) return
        setErr(e.message)
        setState('error')
      }
    })()
    return () => { live = false; clearTimeout(timer) }
    // onApproved/onDenied are read when the phone answers; a new run only on "Send again".
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tempToken, run])

  return (
    <div className="space-y-5" data-testid="phone-approval">
      <div className="text-center mb-2">
        <Smartphone className="w-10 h-10 text-sky-400 mx-auto mb-2" />
        {state === 'waiting' && (
          <>
            <p className="text-sm text-slate-300">{tr('Open VolunTrack on your phone and tap this number:')}</p>
            <p className="mt-3 text-6xl font-bold tracking-wider text-white" aria-live="polite">{number}</p>
            <p className="mt-3 text-xs text-slate-400">{tr('Waiting for your phone…')}</p>
          </>
        )}
        {state === 'starting' && <p className="text-sm text-slate-300">{tr('Sending a request to your phone…')}</p>}
        {state === 'denied' && (
          <p role="alert" className="text-sm text-red-200">{tr('Your phone said this wasn’t you, so this sign-in was turned down.')}</p>
        )}
        {state === 'expired' && <p className="text-sm text-slate-300">{tr('The request to your phone ended.')}</p>}
        {state === 'error' && <p role="alert" className="text-sm text-red-200">{err}</p>}
      </div>
      {(state === 'expired' || state === 'error') && (
        <button type="button" className="btn-primary w-full py-3 text-sm font-semibold" onClick={() => setRun((n) => n + 1)}>
          {tr('Send again')}{' '}<ArrowRight className="w-4 h-4" />
        </button>
      )}
    </div>
  )
}
