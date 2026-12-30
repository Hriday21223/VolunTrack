import { useState } from 'react'
import { PlayCircle } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth.jsx'
import { tutorialsFor, embedUrl } from '@/lib/tutorials.js'
import { tr } from '@/lib/i18n.js'

// One video: a plain card until play is pressed, then the privacy-enhanced
// YouTube player (youtube-nocookie.com) in a frame.
function Video({ video }) {
  const [playing, setPlaying] = useState(false)
  const src = embedUrl(video.id)
  if (!src) return null
  return (
    <div className="rounded-xl border border-white/10 bg-white/5 overflow-hidden">
      <div className="aspect-video bg-black/40 grid place-items-center">
        {playing ? (
          <iframe
            src={src}
            title={video.title}
            className="w-full h-full"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        ) : (
          <button type="button" onClick={() => setPlaying(true)} className="flex flex-col items-center gap-2 text-white p-6" aria-label={tr('Play video: {title}', { title: video.title })}>
            <PlayCircle className="w-12 h-12 text-brand-400" aria-hidden="true" />
            <span className="text-xs text-earth-300">{tr('Plays from YouTube (privacy-enhanced mode)')}</span>
          </button>
        )}
      </div>
      <p className="p-3 text-sm font-medium text-white">{video.title}</p>
    </div>
  )
}

// Help → Videos (#1805). Help only shows this tab while video_tutorials is on.
export default function VideoTutorials({ list }) {
  const { user } = useAuth()
  const videos = tutorialsFor(user?.role, list)
  return (
    <div>
      <h2 className="text-2xl font-bold text-white mb-1">{tr('Video tutorials')}</h2>
      <p className="text-sm text-earth-400 mb-5">{tr('Short videos that show how VolunTrack works.')}</p>
      {videos.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/15 p-8 text-center text-sm text-earth-400" data-testid="tutorials-empty">
          <PlayCircle className="w-8 h-8 mx-auto mb-2 text-earth-500" aria-hidden="true" />
          {tr('No videos yet. They are on the way; the handbooks and FAQ cover everything in the meantime.')}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {videos.map((v) => <Video key={v.id} video={v} />)}
        </div>
      )}
    </div>
  )
}
