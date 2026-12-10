import { useEffect, useState } from 'react'

// A picture in a help chat (#1130). Pictures need a token or sign-in header,
// so `load` fetches one and resolves an object URL; it's freed on unmount.
// A click opens it full size in a new tab.
export default function ChatImage({ load, alt, className = '', onLoad }) {
  const [url, setUrl] = useState(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let made = null
    let gone = false
    load().then((u) => { if (gone) URL.revokeObjectURL(u); else { made = u; setUrl(u) } }).catch(() => { if (!gone) setFailed(true) })
    return () => { gone = true; if (made) URL.revokeObjectURL(made) }
  }, [load])
  if (failed) return null
  if (!url) return <div className={`w-40 h-28 rounded-lg bg-black/10 dark:bg-white/10 animate-pulse ${className}`} />
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="block">
      <img src={url} alt={alt} onLoad={onLoad} className={`max-w-full max-h-56 rounded-lg object-contain ${className}`} />
    </a>
  )
}
