import { useState } from 'react'

// A school's logo that never shows the browser's broken-picture icon (#1711).
// When the picture can't be loaded (a dead link, a site that blocks other
// sites from showing its images), `fallback` is drawn instead (null = nothing).
export default function SchoolLogo({ src, className = '', fallback = null }) {
  const [failedSrc, setFailedSrc] = useState(null)
  if (!src || failedSrc === src) return fallback
  return <img src={src} alt="" className={className} onError={() => setFailedSrc(src)} referrerPolicy="no-referrer" />
}
