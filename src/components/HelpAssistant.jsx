import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { MessageCircleQuestion, X, Send, ChevronDown, ChevronUp } from 'lucide-react'
import { tr } from '@/lib/i18n.js'
import HelpfulVote from '@/components/HelpfulVote.jsx'
import WhatsAppChat from '@/components/WhatsAppChat.jsx'
import { useAuth } from '@/hooks/useAuth.jsx'
import HelpLiveChat from '@/components/HelpLiveChat.jsx'
import { savedChat, readChat, learnedAnswers } from '@/lib/helpChat.js'
import { isNativeApp } from '@/lib/platform.js'

// Pages where a floating button would get in the way: full-screen tools for
// a door or a kiosk, printable pages, and one-time links opened from email.
const HIDDEN_ON = [
  /^\/events\/(checkin|kiosk)\//, /^\/kiosk/, /^\/checkin-helper/, /^\/school\/flyer/, /^\/badge\//, /^\/sign-certificate\//,
  /^\/admin/, /^\/y\//, /^\/online\//, /^\/checkin\//,
]

const SUGGESTIONS = [
  tr('How does supervisor verification work?'),
  tr('How do I let a parent see my hours?'),
  tr('How do I join a school?'),
]

function Answer({ item, open, onToggle }) {
  return (
    <div className="rounded-xl border border-earth-200 dark:border-white/10 bg-white dark:bg-white/5">
      <button type="button" onClick={onToggle} aria-expanded={open} className="w-full flex items-start gap-2 px-3 py-2 text-left text-sm font-semibold">
        <span className="flex-1">{item.q}</span>
        {open ? <ChevronUp className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" /> : <ChevronDown className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />}
      </button>
      {open && (
        <div className="px-3 pb-3">
          <p className="text-sm text-earth-700 dark:text-earth-200 whitespace-pre-line">{item.a}</p>
          <HelpfulVote id={item.id} className="mt-2" />
        </div>
      )}
    </div>
  )
}

const TEXT_FIELD = 'input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]), textarea, select, [contenteditable="true"]'
const isTextField = (el) => !!el?.matches?.(TEXT_FIELD)
const CONTENT = 'a, button, input, select, textarea, label, img, svg, video, canvas, [role="button"], [role="switch"]'

// True when something people read or tap is under the Help button. Plain
// containers (cards, backgrounds) don't count; text, links, fields, buttons
// and pictures do.
function fabCoversContent(fab) {
  const r = fab.getBoundingClientRect()
  if (!r.width || !r.height) return false
  for (const fx of [0.08, 0.3, 0.5, 0.7, 0.92]) {
    for (const fy of [0.15, 0.5, 0.85]) {
      const x = r.left + r.width * fx
      const y = r.top + r.height * fy
      for (const el of document.elementsFromPoint(x, y)) {
        if (fab.contains(el)) continue
        if (el === document.body || el === document.documentElement) break
        if (el.closest(CONTENT)) return true
        const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
        if (hasText) {
          // The text itself must reach this point, not just its box.
          const range = document.createRange()
          for (const n of el.childNodes) {
            if (n.nodeType !== 3 || !n.textContent.trim()) continue
            range.selectNodeContents(n)
            for (const b of range.getClientRects()) {
              if (x >= b.left && x <= b.right && y >= b.top && y <= b.bottom) return true
            }
          }
        }
      }
    }
  }
  return false
}

// The help assistant (#1122): a chat-style box on every page, for visitors
// and signed-in people alike, that answers from the FAQ. Free and private:
// no AI service, nothing typed leaves the device (src/lib/helpAssistant.js).
export default function HelpAssistant() {
  const loc = useLocation()
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  // Expanding button (#1396): the Help button shrinks to its icon while the
  // page scrolls down, and opens back out when scrolling up or hovering.
  const [collapsed, setCollapsed] = useState(false)
  useEffect(() => {
    let lastY = window.scrollY
    let raf = 0
    const onScroll = () => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        const y = window.scrollY
        if (Math.abs(y - lastY) > 12) { setCollapsed(y > lastY && y > 120); lastY = y }
      })
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf) }
  }, [])
  // Never cover the page (#1571): when the button would sit on top of text,
  // a link, a field or a button, or while the keyboard is up for typing, it
  // steps aside (fades out) until there's room again. Checked after each page
  // change, when scrolling stops and on resize.
  const fabRef = useRef(null)
  const [blocked, setBlocked] = useState(false)
  const [typing, setTyping] = useState(false)
  useEffect(() => {
    let timer = 0
    const check = () => {
      const fab = fabRef.current
      if (!fab) return
      setBlocked(fabCoversContent(fab))
    }
    const later = (ms = 150) => { clearTimeout(timer); timer = setTimeout(check, ms) }
    const t1 = setTimeout(check, 300)
    const t2 = setTimeout(check, 1500)
    const onFocusIn = (e) => { if (isTextField(e.target) && window.innerWidth < 768) setTyping(true) }
    const onFocusOut = () => { setTyping(false); later(300) }
    const onScroll = () => later()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', onFocusOut)
    return () => {
      clearTimeout(timer); clearTimeout(t1); clearTimeout(t2)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', onFocusOut)
    }
  }, [loc.pathname, loc.search])
  const [text, setText] = useState('')
  const [turns, setTurns] = useState([]) // { id, question, result }
  const nextId = useRef(0)
  const [expanded, setExpanded] = useState({}) // `${turn}:${i}` → bool
  // The FAQ and the search load on the first open, so the button costs
  // nothing on pages where nobody asks.
  const [engine, setEngine] = useState(null) // { index, ask }
  useEffect(() => {
    if (!open || engine) return
    // Answers the team saved from the help desk (#1128) join the FAQ.
    Promise.all([import('@/lib/faqItems.js'), import('@/lib/helpAssistant.js'), learnedAnswers()])
      .then(([faq, search, learned]) => setEngine({ index: search.buildIndex([...faq.FAQ_ITEMS, ...learned]), ask: search.ask }))
      .catch(() => {})
  }, [open, engine])
  const listRef = useRef(null)
  const inputRef = useRef(null)
  // Live help desk (#1128): 'bot' answers from the FAQ, 'live' is the chat
  // with the team. The chat lives on the device until it's over.
  const [mode, setMode] = useState('bot')
  const [chat, setChat] = useState(() => savedChat())
  const [unread, setUnread] = useState(false)
  const seenTeam = useRef(0) // team messages seen in the open chat
  const onActivity = useCallback((msgs) => {
    seenTeam.current += msgs.filter((m) => m.sender === 'admin').length
  }, [])
  useEffect(() => { seenTeam.current = 0 }, [chat])
  // With the box closed, check the chat now and then for a team reply.
  useEffect(() => {
    if (open || !chat) return undefined
    const check = () => {
      if (document.visibilityState !== 'visible') return
      readChat(chat).then((d) => {
        const team = d.messages.filter((m) => m.sender === 'admin').length
        if (team > seenTeam.current) setUnread(true)
      }).catch(() => {})
    }
    const t = setInterval(check, 15000)
    return () => clearInterval(t)
  }, [open, chat])

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [turns])

  useEffect(() => {
    if (open) inputRef.current?.focus()
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    if (open) window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  if (HIDDEN_ON.some((re) => re.test(loc.pathname))) return null

  function submit(question) {
    const q = String(question || '').trim().slice(0, 300)
    if (!q || !engine) return
    const result = engine.ask(engine.index, q, { role: user?.role })
    const id = nextId.current++
    setTurns((t) => [...t.slice(-9), { id, question: q, result }])
    // Open the best answer straight away.
    setExpanded((e) => ({ ...e, [`${id}:0`]: true }))
    setText('')
  }

  function talkToPerson() {
    setMode('live')
  }

  function openPanel() {
    if (chat) setMode('live')
    setUnread(false)
    setOpen(true)
  }

  // In the app, signed-in pages have Help in the More sheet, so the floating
  // button shows only on Help itself or while a chat with our team is open (#1549).
  const nativeHide = isNativeApp && !!user && loc.pathname !== '/help' && !chat
  if (!open) {
    return (
      <button
        type="button"
        onClick={openPanel}
        ref={fabRef}
        aria-hidden={blocked || typing ? 'true' : undefined}
        tabIndex={blocked || typing ? -1 : undefined}
        className={`help-fab fixed z-40 right-4 ${isNativeApp && !user ? 'bottom-6' : 'bottom-24'} md:right-6 md:bottom-6 flex items-center gap-2 rounded-full bg-brand-600 hover:bg-brand-700 text-white shadow-lg px-4 py-3 text-sm font-semibold print:hidden transition-opacity ${collapsed ? 'is-collapsed' : ''} ${nativeHide ? 'native-hide' : ''} ${blocked || typing ? 'opacity-0 pointer-events-none' : ''}`}
        aria-label={tr('Help assistant')}
        onMouseEnter={() => setCollapsed(false)}
        onFocus={() => setCollapsed(false)}
      >
        <MessageCircleQuestion className="w-5 h-5" aria-hidden="true" />
        <span className="expand-label">{tr('Help')}</span>
        {unread && <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-red-500 ring-2 ring-white dark:ring-[#0b161c]" aria-label={tr('New message from our team')} />}
      </button>
    )
  }

  return (
    <section
      className="fixed z-50 inset-x-2 bottom-20 md:inset-x-auto md:right-6 md:bottom-6 md:w-96 max-h-[75vh] flex flex-col rounded-2xl border border-earth-200 dark:border-white/10 bg-earth-50 dark:bg-[#0b161c] shadow-2xl print:hidden"
      role="dialog"
      aria-label={tr('Help assistant')}
    >
      <header className="flex items-center gap-2 px-4 py-3 border-b border-earth-200 dark:border-white/10">
        <MessageCircleQuestion className="w-5 h-5 text-brand-500" aria-hidden="true" />
        <h2 className="font-semibold flex-1">{mode === 'live' ? tr('Live chat with our team') : tr('Help assistant')}</h2>
        <button type="button" onClick={() => setOpen(false)} className="p-1.5 rounded-md hover:bg-earth-200 dark:hover:bg-white/10" aria-label={tr('Close')}>
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </header>

      {mode === 'live' ? (
        <HelpLiveChat
          chat={chat}
          setChat={setChat}
          defaultName={user?.name ? String(user.name).split(/\s+/)[0] : ''}
          draft={turns.at(-1)?.question || ''}
          page={loc.pathname}
          onBack={() => setMode('bot')}
          onClosePanel={() => setOpen(false)}
          onActivity={onActivity}
        />
      ) : (<>
      <div ref={listRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-3" aria-live="polite">
        <div className="rounded-2xl bg-earth-100 dark:bg-white/5 px-3 py-2 text-sm">
          {tr('Hi! Ask me a question about VolunTrack. I answer from our Help pages.')}
        </div>
        {user?.role === 'student' && user?.schoolId && (
          <Link to="/school-chat" onClick={() => setOpen(false)} className="block rounded-2xl border border-brand-500/40 px-3 py-2 text-sm hover:bg-brand-500/10">
            {tr('Message my school')}
          </Link>
        )}
        {turns.length === 0 && (
          <div>
            <p className="text-xs text-earth-500 mb-1.5">{tr('Try asking:')}</p>
            <div className="flex flex-wrap gap-1.5">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" onClick={() => submit(s)} disabled={!engine} className="text-xs rounded-full border border-brand-500/40 px-2.5 py-1 hover:bg-brand-500/10 text-left">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.map((t) => (
          <div key={t.id} className="space-y-2">
            <div className="flex justify-end">
              <div className="max-w-[85%] rounded-2xl bg-brand-600 text-white px-3 py-2 text-sm whitespace-pre-wrap break-words">{t.question}</div>
            </div>
            {t.result.kind === 'answers' ? (
              <div className="space-y-2">
                <p className="text-sm">{tr("Here's what I found:")}</p>
                {t.result.answers.map((item, i) => (
                  <Answer
                    key={item.q}
                    item={item}
                    open={Boolean(expanded[`${t.id}:${i}`])}
                    onToggle={() => setExpanded((e) => ({ ...e, [`${t.id}:${i}`]: !e[`${t.id}:${i}`] }))}
                  />
                ))}
                <Link to={`/help?q=${encodeURIComponent(t.result.answers[0].q.slice(0, 60))}`} onClick={() => setOpen(false)} className="inline-block text-xs underline">
                  {tr('Read more in Help')}
                </Link>
              </div>
            ) : (
              <div className="rounded-2xl bg-earth-100 dark:bg-white/5 px-3 py-2 text-sm">
                {t.result.kind === 'greeting'
                  ? tr('Hi! What can I help you with?')
                  : t.result.kind === 'thanks'
                    ? tr("You're welcome! Anything else?")
                    : (
                      // Nothing matched (#1180): no "I couldn't find it", just
                      // the way to a person who can answer. "Message my school"
                      // is already at the top of the chat, so it isn't repeated.
                      <div className="space-y-2">
                        <p>{tr('Our team can help you with that. Tap below and a person will answer.')}</p>
                        <div className="flex flex-wrap gap-1.5">
                          <button type="button" onClick={talkToPerson} className="btn-primary btn-sm">{chat ? tr('Back to your chat') : tr('Talk to our team')}</button>
                        </div>
                      </div>
                    )}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="px-4 pt-2 pb-3 border-t border-earth-200 dark:border-white/10 space-y-2">
        <form onSubmit={(e) => { e.preventDefault(); submit(text) }} className="flex gap-2">
          <label htmlFor="help-assistant-input" className="sr-only">{tr('Type your question')}</label>
          <input
            id="help-assistant-input"
            ref={inputRef}
            className="input flex-1"
            value={text}
            maxLength={300}
            onChange={(e) => setText(e.target.value)}
            placeholder={tr('Type your question')}
            autoComplete="off"
          />
          <button type="submit" className="btn-primary" disabled={!text.trim() || !engine} aria-label={tr('Ask')}>
            <Send className="w-4 h-4" aria-hidden="true" />
          </button>
        </form>
        <div className="flex items-center justify-between gap-2 text-xs text-earth-500">
          <span>{tr('Nothing you type here is sent anywhere.')}</span>
          <button type="button" onClick={talkToPerson} className="underline shrink-0">{chat ? tr('Back to your chat') : tr('Talk to a person')}</button>
        </div>
        <WhatsAppChat compact />
      </div>
      </>)}
    </section>
  )
}
