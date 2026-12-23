import { useEffect, useState } from 'react'
import { Star, Heart, X } from 'lucide-react'
import { useData } from '@/hooks/useData.jsx'
import { useAuth } from '@/hooks/useAuth.jsx'
import { anonymousReviewerName } from '@/lib/reviewerLabel.js'
import { tr } from '@/lib/i18n.js'

const LABELS = ['', 'Needs work', 'Okay', 'Pretty good', 'Great', 'Amazing!']

// Logging the first hours also earns badges, whose pop-ups come at the same
// moment. Wait until they've had time to be read before asking for a review.
const DELAY_MS = 9000

export default function ReviewPopup() {
  const { showReview, submitReview, dismissReview } = useData()
  const { user } = useAuth()
  const [rating, setRating] = useState(0)
  const [hover, setHover] = useState(0)
  const [comment, setComment] = useState('')
  const [wantsName, setWantsName] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (!showReview) { setReady(false); return }
    const timer = setTimeout(() => setReady(true), DELAY_MS)
    return () => clearTimeout(timer)
  }, [showReview])

  useEffect(() => {
    if (!showReview || !ready) return
    const onKeyDown = (e) => { if (e.key === 'Escape') dismissReview() }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [showReview, ready, dismissReview])

  if (!showReview || !ready) return null

  const onSubmit = () => {
    if (rating === 0) return
    setBusy(true)
    submitReview(rating, comment.trim(), wantsName ? name.trim() : null)
  }

  return (
    <div
      className="fixed inset-0 z-[100] grid place-items-center bg-black/70 backdrop-blur-sm p-4"
      onClick={(e) => { if (e.target === e.currentTarget) dismissReview() }}
    >
      <div className="relative w-full max-w-md rounded-2xl border border-white/10 bg-[#0f1813] p-6 sm:p-8 shadow-soft text-white max-h-[85vh] overflow-y-auto">
        <button
          type="button"
          onClick={dismissReview}
          aria-label="Close"
          className="absolute top-4 right-4 p-1 text-earth-400 hover:text-white transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
        <div className="text-center">
          <div className="w-14 h-14 rounded-full bg-brand-900/40 border border-brand-700/30 grid place-items-center mx-auto mb-4">
            <Heart className="w-7 h-7 text-brand-400" />
          </div>
          <h2 className="text-2xl font-bold">{tr('Love VolunTrack?')}</h2>
          <p className="mt-2 text-sm text-earth-400 leading-6">
            {tr("You've logged your first volunteer session. We'd love to hear how it's going for you!")}
          </p>
        </div>

        <div className="mt-6 text-center">
          <p className="text-sm font-medium text-earth-300 mb-3">{tr('Rate your experience')}</p>
          <div className="flex justify-center gap-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setRating(n)}
                onMouseEnter={() => setHover(n)}
                onMouseLeave={() => setHover(0)}
                className="p-1 transition-transform hover:scale-110"
              >
                <Star
                  className={`w-8 h-8 ${
                    n <= (hover || rating)
                      ? 'fill-brand-400 text-brand-400'
                      : 'text-earth-600'
                  } transition-colors`}
                />
              </button>
            ))}
          </div>
          {rating > 0 && (
            <p className="mt-2 text-xs text-brand-300 font-medium">{LABELS[rating]}</p>
          )}
        </div>

        <div className="mt-5">
          <label className="text-sm text-earth-300 mb-2 block">{tr('Anything to add? (optional)')}</label>
          <textarea
            className="w-full rounded-xl border border-white/10 bg-slate-900/70 px-4 py-3 text-sm text-white placeholder-earth-500 resize-none min-h-[80px] focus:outline-none focus:ring-2 focus:ring-brand-500/50"
            placeholder={tr('Tell us what you like or what could be better...')}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
        </div>

        <div className="mt-4">
          <label className="flex items-center gap-2 text-sm text-earth-300">
            <input
              type="checkbox"
              checked={wantsName}
              onChange={(e) => setWantsName(e.target.checked)}
              className="w-4 h-4 rounded border-white/20 bg-slate-900/70 accent-brand-500"
            />
            {tr('Add my name if this is shown in the app')}
          </label>
          <p className="mt-1 text-xs text-earth-500">
            If you leave this unchecked (or don&apos;t sign your name), we&apos;ll show it as &quot;{anonymousReviewerName(user?.role)}&quot; instead — never your real name.
          </p>
          {wantsName && (
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={tr('Your name')}
              className="mt-2 w-full rounded-xl border border-white/10 bg-slate-900/70 px-4 py-2.5 text-sm text-white placeholder-earth-500 focus:outline-none focus:ring-2 focus:ring-brand-500/50"
            />
          )}
        </div>

        <p className="mt-4 text-xs text-earth-500 text-center">
          {tr('Reviews are checked by our team before they appear anywhere in the app.')}
        </p>

        <button
          onClick={onSubmit}
          disabled={rating === 0 || busy}
          className="mt-3 w-full rounded-xl bg-brand-600 py-3 text-sm font-semibold text-white hover:bg-brand-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          {busy ? 'Submitting...' : 'Submit review'}
        </button>
      </div>
    </div>
  )
}
