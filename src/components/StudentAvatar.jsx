import { useEffect, useRef, useState } from 'react'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
// Pictures already fetched this visit, by student id (#1661).
const cache = new Map()

// A student's profile picture on the school dashboard (#1661), or their first
// initial. The picture is asked for only when the row comes into view, so a
// long list doesn't load every picture at once.
export default function StudentAvatar({ student, size = 'w-9 h-9' }) {
  const ref = useRef(null)
  const [src, setSrc] = useState(() => cache.get(student.id) || null)

  useEffect(() => {
    if (!student.has_avatar || cache.has(student.id)) return undefined
    const el = ref.current
    if (!el) return undefined
    let cancelled = false
    const load = async () => {
      try {
        const token = localStorage.getItem('voluntrack:auth_token')
        const res = await fetch(`${apiUrl}/school/students/${encodeURIComponent(student.id)}/avatar`, { headers: { Authorization: `Bearer ${token}` } })
        if (!res.ok) return
        const { avatar } = await res.json()
        if (!avatar) return
        cache.set(student.id, avatar)
        if (!cancelled) setSrc(avatar)
      } catch { /* the initial stays */ }
    }
    if (typeof IntersectionObserver === 'undefined') { load(); return () => { cancelled = true } }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); load() }
    }, { rootMargin: '200px' })
    io.observe(el)
    return () => { cancelled = true; io.disconnect() }
  }, [student.id, student.has_avatar])

  return (
    <div ref={ref} className={`${size} shrink-0 rounded-full overflow-hidden bg-gradient-to-br from-brand-400 to-brand-600 grid place-items-center text-white text-sm font-bold`} aria-hidden="true">
      {src ? <img src={src} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" /> : (student.name?.trim()?.[0]?.toUpperCase() || '?')}
    </div>
  )
}
