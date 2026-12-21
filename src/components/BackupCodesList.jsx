import { useState } from 'react'
import { Copy, Download } from 'lucide-react'
import { tr } from '@/lib/i18n.js'

// The backup codes, big enough to read and copy (#1716), with Copy all and
// Download. Used wherever a new set is shown: two-step setup, a first passkey
// and the Backup codes card in Settings.
export default function BackupCodesList({ codes }) {
  const [copied, setCopied] = useState(false)
  if (!codes?.length) return null
  const text = codes.join('\n')
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* the codes stay selectable */ }
  }
  const download = () => {
    const blob = new Blob([`VolunTrack backup codes\n\n${text}\n`], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'voluntrack-backup-codes.txt'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <div data-testid="backup-codes-list">
      <ol className="grid grid-cols-2 gap-1.5 select-all">
        {codes.map((code) => (
          <li key={code} className="text-sm sm:text-base font-mono tracking-wider text-amber-100 bg-slate-900/60 px-2 py-1.5 rounded text-center">{code}</li>
        ))}
      </ol>
      <div className="flex gap-2 mt-2">
        <button type="button" onClick={copy} className="btn-ghost btn-sm text-xs" data-no-success>
          <Copy className="w-3.5 h-3.5" /> {copied ? tr('Copied!') : tr('Copy all')}
        </button>
        <button type="button" onClick={download} className="btn-ghost btn-sm text-xs" data-no-success>
          <Download className="w-3.5 h-3.5" /> {tr('Download')}
        </button>
      </div>
    </div>
  )
}
