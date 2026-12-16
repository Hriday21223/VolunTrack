import { useEffect, useRef, useState } from 'react'
import { Mic, Square, Wand2 } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { tr } from '@/lib/i18n.js'
import { todayLocal } from '@/utils/date.js'
import { parseSpokenEntry, speechRecognitionClass } from '@/lib/voiceLog.js'

// "Say it to log it" (#1524): one sentence, spoken or typed, fills the Log
// Hours form. The words are read on this device; nothing is saved until the
// student checks the form and presses Save.
const FIELD_NAMES = {
  activity: tr('what you did'),
  category: tr('category'),
  date: tr('date'),
  times: tr('times'),
  hours: tr('how long'),
  place: tr('organization'),
}

export default function SayItCard({ categories, onFill }) {
  const Recognition = speechRecognitionClass()
  const [text, setText] = useState('')
  const [listening, setListening] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const recRef = useRef(null)
  const textRef = useRef('')

  useEffect(() => () => recRef.current?.abort?.(), [])

  const fill = (sentence) => {
    setError('')
    const parsed = parseSpokenEntry(sentence, { today: todayLocal(), categories })
    if (parsed.found.length === 0) {
      setResult(null)
      setError(tr('We couldn’t read that. Try something like “I sorted food for 3 hours at the food bank on Saturday.”'))
      return
    }
    setResult(parsed)
    onFill(parsed)
  }

  const listen = () => {
    if (!Recognition) return
    if (listening) { recRef.current?.stop(); return }
    setError('')
    const rec = new Recognition()
    rec.lang = 'en-US'
    rec.interimResults = true
    rec.maxAlternatives = 1
    rec.continuous = false
    rec.onresult = (e) => {
      const said = Array.from(e.results).map((r) => r[0].transcript).join(' ')
      textRef.current = said
      setText(said)
    }
    rec.onerror = (e) => {
      setListening(false)
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') setError(tr('Allow the microphone for this site to talk, or type it instead.'))
      else if (e.error === 'no-speech') setError(tr('We didn’t hear anything. Tap the mic and try again.'))
      else if (e.error !== 'aborted') setError(tr('Voice didn’t work this time. You can type it instead.'))
    }
    rec.onend = () => {
      setListening(false)
      if (textRef.current.trim()) fill(textRef.current)
    }
    textRef.current = ''
    setText('')
    setResult(null)
    recRef.current = rec
    try {
      rec.start()
      setListening(true)
    } catch {
      setError(tr('Voice didn’t work this time. You can type it instead.'))
    }
  }

  return (
    <Card>
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-brand-100 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300 flex items-center justify-center shrink-0">
          <Mic className="w-5 h-5" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="font-display font-bold text-lg">{tr('Say it to log it')}</h2>
          <p className="text-sm text-earth-500 dark:text-earth-400">
            {Recognition
              ? tr('Tap the mic and say what you did in one sentence, or type it.')
              : tr('Type what you did in one sentence and we’ll fill in the form.')}
          </p>
        </div>
      </div>
      <div className="mt-3 flex gap-2 items-start">
        <textarea
          aria-label={tr('What you did, in one sentence')}
          className="input min-h-[3.5rem] flex-1"
          rows={2}
          maxLength={400}
          placeholder={tr('I sorted food for 3 hours at the food bank on Saturday')}
          value={text}
          onChange={(e) => { setText(e.target.value); textRef.current = e.target.value }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (text.trim()) fill(text) } }}
        />
        {Recognition && (
          <button
            type="button"
            onClick={listen}
            className={`btn ${listening ? 'btn-primary animate-pulse' : 'btn-ghost'} shrink-0 h-14 w-14 !p-0 justify-center`}
            aria-label={listening ? tr('Stop listening') : tr('Talk')}
            aria-pressed={listening}
          >
            {listening ? <Square className="w-5 h-5" /> : <Mic className="w-6 h-6" />}
          </button>
        )}
      </div>
      {listening && <p className="text-sm text-brand-700 dark:text-brand-300 mt-2" role="status">{tr('Listening… say what you did, where, when and for how long.')}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" className="btn-sm btn-primary" disabled={!text.trim() || listening} onClick={() => fill(text)}>
          <Wand2 className="w-4 h-4 mr-1" aria-hidden />{tr('Fill in the form')}
        </button>
        {Recognition && (
          <span className="text-xs text-earth-400">
            {tr('Your browser turns your voice into text (Chrome uses Google, Safari uses Apple). VolunTrack only gets the words.')}
          </span>
        )}
      </div>
      {error && <p className="text-sm text-red-600 dark:text-red-400 mt-3" role="alert">{error}</p>}
      {result && (
        <div className="mt-3 rounded-xl bg-brand-50 dark:bg-brand-900/20 p-3 text-sm" role="status">
          <p>
            {tr('Filled in: {fields}.', { fields: result.found.map((f) => FIELD_NAMES[f]).join(', ') })}{' '}
            {tr('Check them below before you save.')}
          </p>
          {result.hours && !result.startTime && (
            <p className="mt-1 text-earth-600 dark:text-earth-300">
              {tr('You said {hours} hours. Pick the start time and the end time fills itself.', { hours: result.hours })}
            </p>
          )}
        </div>
      )}
    </Card>
  )
}
