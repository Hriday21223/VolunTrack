// Video tutorials for Help → Videos (#1805, optional feature video_tutorials).
// Add a video here: { id: '<11-character YouTube id>', title: tr(<the title>),
// for: ['student', 'parent', 'volunteer', 'school', 'school_staff', 'org'] or
// omit `for` for everyone }. Titles go in all 10 src/locales/ files.
// Videos play from youtube-nocookie.com, and only after someone presses play
// (until then it's our own picture-free card), so nothing loads from YouTube
// just by opening Help.
// (import tr from '@/lib/i18n.js' when the first video is added)

export const TUTORIALS = []

const ID_RE = /^[A-Za-z0-9_-]{11}$/

export function tutorialsFor(role, list = TUTORIALS) {
  return list.filter((t) => t && ID_RE.test(t.id) && (!Array.isArray(t.for) || !role || t.for.includes(role)))
}

export function embedUrl(id) {
  return ID_RE.test(id) ? `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0` : null
}
