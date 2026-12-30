import { useEffect, useState } from 'react'
import { Mail, Download } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { adminDownload } from '@/lib/adminDownload.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

// Admin → System → Maintenance (#1805): how many people left an email for
// launch news, and the download (each row has that person's leave link, to
// put in every email sent to them). Turning the page off is the
// "Email waitlist" switch in Optional features below. English only, like the
// rest of the admin panel.
export default function WaitlistAdminCard() {
  const [info, setInfo] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    fetch(`${apiUrl}/admin/waitlist`, { headers: { Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setInfo(d) })
      .catch(() => {})
  }, [])

  if (!info) return null
  const download = async () => {
    setBusy(true); setError('')
    try { await adminDownload('/admin/waitlist/export', 'voluntrack-waitlist.csv') } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  return (
    <Card>
      <h3 className="font-display font-semibold flex items-center gap-2"><Mail className="w-4 h-4 text-brand-500" aria-hidden="true" /> Email waitlist</h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mt-1">
        {info.count} {info.count === 1 ? 'person' : 'people'} left an email for launch news on /waitlist ({info.open ? 'open' : 'closed'}).
        Nothing is emailed automatically. Each row in the download has a leave link: put it in every email you send them.
      </p>
      {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
      <button type="button" onClick={download} disabled={busy || info.count === 0} className="btn-secondary btn-sm mt-3" data-no-success>
        <Download className="w-4 h-4" aria-hidden="true" /> {busy ? 'Downloading…' : 'Download CSV'}
      </button>
    </Card>
  )
}
