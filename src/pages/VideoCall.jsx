import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Clock, Hand, Image as ImageIcon, MessageSquare, Mic, MicOff, MonitorUp, PhoneOff, SmilePlus, Users, Video, VideoOff, Volume2 } from 'lucide-react'
import Card from '@/components/Card.jsx'
import BrandMark from '@/components/BrandMark.jsx'
import BackgroundPicker from '@/components/BackgroundPicker.jsx'
import { ChatPanel, PeoplePanel, Door } from '@/components/CallPanels.jsx'
import { videoApi, setInCall } from '@/lib/videoCall.js'
import { useCallMessages } from '@/lib/useCallMessages.js'
import { chime, unlockSound } from '@/lib/helpDeskAlerts.js'
import { REACTIONS } from '@/lib/callMessages.js'
import { countdown, SOON_MS } from '@/lib/callCountdown.js'
import { backgroundsWork, backgroundProcessor, setBackground, savedBackground, saveBackground, NO_BACKGROUND } from '@/lib/callBackground.js'
import { isNativeApp } from '@/lib/platform.js'
import { useSeo } from '@/hooks/useSeo.js'
import { tr, language } from '@/lib/i18n.js'

// /call/<code>: a VolunTrack video call (server/routes/videoCalls.js). First a
// look at your own camera and your name, then the call. A guest waits until
// someone from our team is in and lets them in, with a countdown to the time of a booked call. The video itself goes through LiveKit; its
// library loads only when someone joins.
const WAIT_MS = 4000
const HERE_MS = 20000
const EARLY_MS = 15000
const DOOR_MS = 4000
// Up when someone comes in, down when they leave.
const cameIn = () => chime([587, 880], 0.15)
const wentOut = () => chime([587, 392], 0.15)
// For our team: a guest is waiting to be let in.
const knocked = () => chime([784, 784, 1047], 0.25)
const ALONE_MS = 15 * 60 * 1000 // an empty call closes itself
const sorry = (e) => e.message || tr('We couldn’t connect to the call. Check your internet and try again.')
// How far this device's clock is from the server's.
const withSkew = (d) => ({ ...d, skew: new Date(d.now).getTime() - Date.now() || 0 })
const isTeam = (p) => p.identity.startsWith('team-')

function Shell({ children }) {
  return (
    <main id="main" className="min-h-screen grid place-items-center p-4 bg-earth-50 dark:bg-[#08110c]">
      <Card className="w-full max-w-md text-center">
        <div className="flex justify-center mb-4"><BrandMark /></div>
        {children}
      </Card>
    </main>
  )
}

// When the call is, and how long until then.
function Countdown({ startsAt, left }) {
  const c = countdown(left)
  return (
    <div className="mt-4" data-testid="call-countdown">
      <p className="text-sm text-earth-600 dark:text-earth-300">{new Date(startsAt).toLocaleString(language, { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })}</p>
      {c && (
        <div role="timer">
          <p className="mt-2 text-sm flex items-center justify-center gap-1"><Clock className="w-4 h-4" aria-hidden="true" /> {tr('Your call starts in')}</p>
          {c.days > 0 && <p className="text-lg font-semibold">{new Intl.NumberFormat(language, { style: 'unit', unit: 'day', unitDisplay: 'long' }).format(c.days)}</p>}
          <p className="text-4xl font-semibold tabular-nums" dir="ltr">{c.clock}</p>
        </div>
      )}
    </div>
  )
}

// One person's camera, or the screen they're sharing.
function Tile({ participant, source, isMe, lib, hand = false, reactions = [] }) {
  const ref = useRef(null)
  const pub = participant.getTrackPublication(source)
  const track = pub && !pub.isMuted ? pub.videoTrack : null
  const screen = source === lib.Track.Source.ScreenShare
  useEffect(() => {
    const el = ref.current
    if (!track || !el) return undefined
    track.attach(el)
    return () => { track.detach(el) }
  }, [track])
  const name = participant.name || tr('Guest')
  return (
    <li className={`relative overflow-hidden rounded-xl bg-black min-h-0 ${screen ? 'col-span-full' : ''} ${participant.isSpeaking ? 'ring-2 ring-brand-400' : ''}`} data-testid={screen ? 'call-screen' : 'call-tile'}>
      {track
        ? <video ref={ref} autoPlay playsInline muted className={`w-full h-full ${screen ? 'object-contain' : 'object-cover'} ${isMe && !screen ? '-scale-x-100' : ''}`} />
        : <div className="w-full h-full min-h-[8rem] grid place-items-center"><span className="grid place-items-center w-20 h-20 rounded-full bg-brand-700 text-white text-3xl font-semibold" aria-hidden="true">{name.trim().charAt(0).toUpperCase()}</span></div>}
      {hand && <span className="absolute left-2 top-2 rounded-full bg-amber-400 text-black p-1.5" data-testid="hand-up"><Hand className="w-5 h-5" aria-label={tr('Hand raised')} /></span>}
      {reactions.length > 0 && <span role="status" className="absolute right-2 top-2 text-3xl" data-testid="reactions">{reactions.slice(-5).map((r) => <span key={r.id}>{r.emoji}</span>)}</span>}
      <span className="absolute left-2 bottom-2 max-w-[90%] truncate rounded-md bg-black/70 text-white text-sm px-2 py-0.5 inline-flex items-center gap-1">
        {!screen && !participant.isMicrophoneEnabled && <MicOff className="w-3.5 h-3.5 shrink-0" aria-label={tr('Microphone off')} />}
        <span className="truncate">{isMe ? tr('{name} (you)', { name }) : name}{isTeam(participant) ? ' · VolunTrack' : ''}</span>
      </span>
    </li>
  )
}

function Sound({ participant, source }) {
  const ref = useRef(null)
  const track = participant.getTrackPublication(source)?.audioTrack
  useEffect(() => {
    const el = ref.current
    if (!track || !el) return undefined
    track.attach(el)
    return () => { track.detach(el) }
  }, [track])
  return <audio ref={ref} autoPlay />
}

function Control({ on = true, danger = false, badge = 0, label, Icon, ...props }) {
  return (
    <button type="button" aria-label={label} title={label}
      className={`relative grid place-items-center w-12 h-12 rounded-full text-white ${danger ? 'bg-red-600 hover:bg-red-700' : on ? 'bg-white/15 hover:bg-white/25' : 'bg-red-600/80 hover:bg-red-600'}`} {...props}>
      <Icon className="w-5 h-5" aria-hidden="true" />
      {badge > 0 && <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-amber-400 text-black text-xs font-semibold grid place-items-center">{badge}</span>}
    </button>
  )
}

const canBlur = backgroundsWork()
const noBackgrounds = () => tr('Backgrounds don’t work on this device.')

function InCall({ room, lib, code, team, bg, onBg, onLeft }) {
  const [, redraw] = useState(0)
  const [picking, setPicking] = useState(false)
  const [changing, setChanging] = useState(false)
  const [error, setError] = useState('')
  const { RoomEvent, Track, DisconnectReason } = lib
  const { chat, reactions, hands, send } = useCallMessages(room, lib)
  const [panel, setPanel] = useState(null) // chat | people
  const [reacting, setReacting] = useState(false)
  const [read, setRead] = useState(0) // the newest chat message seen
  const [waiting, setWaiting] = useState([])
  const [answering, setAnswering] = useState(false)

  useEffect(() => {
    const draw = () => redraw((n) => n + 1)
    const gone = (reason) => onLeft(reason === DisconnectReason.ROOM_DELETED ? 'ended' : reason === DisconnectReason.PARTICIPANT_REMOVED ? 'removed' : reason === DisconnectReason.CLIENT_INITIATED || reason === undefined ? 'left' : 'lost')
    const events = [RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected, RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed, RoomEvent.TrackMuted, RoomEvent.TrackUnmuted,
      RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished, RoomEvent.ActiveSpeakersChanged, RoomEvent.AudioPlaybackStatusChanged, RoomEvent.Reconnecting, RoomEvent.Reconnected]
    for (const e of events) room.on(e, draw)
    room.on(RoomEvent.Disconnected, gone)
    room.on(RoomEvent.ParticipantConnected, cameIn)
    room.on(RoomEvent.ParticipantDisconnected, wentOut)
    setInCall(true)
    draw()
    return () => {
      for (const e of events) room.off(e, draw)
      room.off(RoomEvent.Disconnected, gone)
      room.off(RoomEvent.ParticipantConnected, cameIn)
      room.off(RoomEvent.ParticipantDisconnected, wentOut)
      setInCall(false)
    }
  }, [room, RoomEvent, DisconnectReason, onLeft])

  // Our team's page keeps the door open for guests.
  useEffect(() => {
    if (!team) return undefined
    const here = () => videoApi(`/${code}/here`, {}).catch(() => {})
    const t = setInterval(here, HERE_MS)
    return () => clearInterval(t)
  }, [team, code])

  // Who's asking to come in. An answer given meanwhile wins over an older list.
  const answers = useRef(0)
  const heard = useRef(new Set()) // one sound per guest
  useEffect(() => {
    if (!team) return undefined
    const look = () => {
      const n = answers.current
      videoApi(`/${code}/door`).then((d) => {
        if (n !== answers.current) return
        setWaiting(d.waiting)
        if (d.waiting.some((w) => !heard.current.has(w.id))) knocked()
        for (const w of d.waiting) heard.current.add(w.id)
      }).catch(() => {})
    }
    look()
    const t = setInterval(look, DOOR_MS)
    return () => clearInterval(t)
  }, [team, code])
  const answer = async (w, letIn) => {
    setAnswering(true); setError('')
    try { answers.current++; const d = await videoApi(`/${code}/door`, { id: w.id, letIn }); answers.current++; setWaiting(d.waiting) } catch (e) { setError(sorry(e)) } finally { setAnswering(false) }
  }

  const others = [...room.remoteParticipants.values()]
  const alone = others.length === 0
  useEffect(() => {
    if (!alone) return undefined
    const t = setTimeout(() => onLeft('alone'), ALONE_MS)
    return () => clearTimeout(t)
  }, [alone, onLeft])

  const me = room.localParticipant
  const act = async (f) => {
    setError('')
    try { await f() } catch (e) {
      // Closing the "pick a window" box isn't a mistake.
      if (e?.name !== 'NotAllowedError' || !/display|screen/i.test(String(e?.message))) setError(tr('We couldn’t use your camera or microphone. Allow them in your browser, or join without them.'))
    }
    redraw((n) => n + 1)
  }
  // A camera that starts with a background never shows the room first.
  const camera = () => me.getTrackPublication(Track.Source.Camera)
  const toggleCam = async () => {
    const processor = me.isCameraEnabled || camera() ? undefined : await backgroundProcessor(bg)
    await me.setCameraEnabled(!me.isCameraEnabled, processor ? { processor } : undefined)
  }
  const pickBg = async (next) => {
    setChanging(true); setError('')
    try {
      const track = camera()?.track
      if (track && me.isCameraEnabled) await setBackground(track, next)
      // Off for now: start it afresh, with this background, when it's turned on.
      else if (track) await me.unpublishTrack(track)
      onBg(next)
    } catch { setError(noBackgrounds()) } finally { setChanging(false) }
  }
  const say = async (m) => {
    setError('')
    try { await send(m); return true } catch { setError(tr('That didn’t send. Try again.')); return false }
  }
  const newest = chat.at(-1)?.id || 0
  const unread = panel === 'chat' ? 0 : chat.filter((m) => !m.mine && m.id > read).length
  const openPanel = (p) => { setRead(newest); setPanel((v) => (v === p ? null : p)) }
  const closePanel = () => { setRead(newest); setPanel(null) }
  const myHand = hands.includes(me.identity)
  const mute = async (p) => {
    const trackSid = p.getTrackPublication(Track.Source.Microphone)?.trackSid
    setError('')
    try { await videoApi(`/${code}/mute`, { identity: p.identity, trackSid }) } catch (e) { setError(sorry(e)) }
  }
  const remove = async (p) => {
    if (!window.confirm(`Remove ${p.name || 'this guest'} from the call?`)) return
    setError('')
    try { await videoApi(`/${code}/remove`, { identity: p.identity }) } catch (e) { setError(sorry(e)) }
  }
  const endAll = async () => {
    if (!window.confirm('End the call for everyone?')) return
    try { await videoApi(`/${code}/end`, {}); onLeft('ended') } catch (e) { setError(sorry(e)) }
  }

  const people = [me, ...others]
  const screens = people.filter((p) => p.getTrackPublication(Track.Source.ScreenShare)?.videoTrack)
  const cols = people.length === 1 ? 'grid-cols-1' : people.length <= 4 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2 lg:grid-cols-3'
  const canShare = Boolean(navigator.mediaDevices?.getDisplayMedia)
  return (
    <main id="main" className="fixed inset-0 flex flex-col bg-[#08110c] text-white" data-testid="in-call">
      {team && <Door waiting={waiting} busy={answering} onAnswer={answer} />}
      <div className="relative flex-1 min-h-0 flex">
      <ul className={`flex-1 min-w-0 min-h-0 grid gap-2 p-2 auto-rows-fr overflow-y-auto ${cols}`}>
        {screens.map((p) => <Tile key={`s-${p.identity}`} participant={p} source={Track.Source.ScreenShare} isMe={p === me} lib={lib} />)}
        {people.map((p) => <Tile key={p.identity} participant={p} source={Track.Source.Camera} isMe={p === me} lib={lib} hand={hands.includes(p.identity)} reactions={reactions.filter((r) => r.identity === p.identity)} />)}
      </ul>
      {panel === 'chat' && <ChatPanel chat={chat} onSend={say} onClose={closePanel} />}
      {panel === 'people' && <PeoplePanel people={people} me={me} hands={hands} isTeam={isTeam} onMute={mute} onRemove={remove} onClose={closePanel} />}
      </div>
      {others.map((p) => <Sound key={p.identity} participant={p} source={Track.Source.Microphone} />)}
      {others.map((p) => <Sound key={`s-${p.identity}`} participant={p} source={Track.Source.ScreenShareAudio} />)}
      <div className="p-3 space-y-2 text-center text-sm">
        {room.state === lib.ConnectionState.Reconnecting || room.state === lib.ConnectionState.SignalReconnecting
          ? <p role="status">{tr('Connecting…')}</p>
          : alone && <p role="status">{tr('You’re the only one here so far.')}</p>}
        {error && <p role="alert" className="text-red-300">{error}</p>}
        {!room.canPlaybackAudio && <button type="button" className="btn-primary btn-sm" onClick={() => room.startAudio()}><Volume2 className="w-4 h-4 mr-1" aria-hidden="true" /> {tr('Turn on the sound')}</button>}
        {reacting && (
          <div role="group" aria-label={tr('Reactions')} className="flex justify-center gap-1">
            {REACTIONS.map((e) => <button key={e} type="button" className="text-2xl p-1.5 rounded-lg hover:bg-white/15" onClick={() => say({ t: 'react', emoji: e })}>{e}</button>)}
          </div>
        )}
        {picking && <BackgroundPicker value={bg} busy={changing} onPick={pickBg} onError={setError} />}
        {changing && <p role="status">{tr('Getting your background ready…')}</p>}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Control on={me.isMicrophoneEnabled} label={me.isMicrophoneEnabled ? tr('Turn off microphone') : tr('Turn on microphone')} Icon={me.isMicrophoneEnabled ? Mic : MicOff} onClick={() => act(() => me.setMicrophoneEnabled(!me.isMicrophoneEnabled))} />
          <Control on={me.isCameraEnabled} label={me.isCameraEnabled ? tr('Turn off camera') : tr('Turn on camera')} Icon={me.isCameraEnabled ? Video : VideoOff} onClick={() => act(toggleCam)} />
          {canBlur && <Control label={tr('Background')} aria-expanded={picking} Icon={ImageIcon} onClick={() => setPicking((v) => !v)} />}
          {canShare && <Control label={me.isScreenShareEnabled ? tr('Stop sharing my screen') : tr('Share my screen')} aria-pressed={me.isScreenShareEnabled} Icon={MonitorUp} onClick={() => act(() => me.setScreenShareEnabled(!me.isScreenShareEnabled))} />}
          <Control label={myHand ? tr('Lower your hand') : tr('Raise your hand')} aria-pressed={myHand} Icon={Hand} onClick={() => say({ t: 'hand', up: !myHand })} />
          <Control label={tr('Reactions')} aria-expanded={reacting} Icon={SmilePlus} onClick={() => setReacting((v) => !v)} />
          <Control label={unread ? tr('Chat, {n} new', { n: unread }) : tr('Chat')} badge={unread} aria-expanded={panel === 'chat'} Icon={MessageSquare} onClick={() => openPanel('chat')} />
          {team && <Control label="People" aria-expanded={panel === 'people'} Icon={Users} onClick={() => openPanel('people')} />}
          <Control danger label={tr('Leave the call')} Icon={PhoneOff} onClick={() => onLeft('left')} />
          {team && <button type="button" className="text-sm underline text-white/80 hover:text-white" onClick={endAll}>End for everyone</button>}
        </div>
      </div>
    </main>
  )
}

const LEFT = {
  left: 'You left the call.',
  ended: 'The call has ended.',
  alone: 'Nobody else joined, so the call closed.',
  removed: 'The host took you out of the call.',
  refused: 'The host didn’t let you in.',
  lost: 'We couldn’t connect to the call. Check your internet and try again.',
}

// What our server gave this tab when it first asked to come in, so a refresh
// doesn't put someone who was let in back outside.
const knockKey = (code) => `voluntrack:call-knock:${code}`
const keep = {
  get: (code) => { try { return sessionStorage.getItem(knockKey(code)) || undefined } catch { return undefined } },
  set: (code, v) => { try { if (v) sessionStorage.setItem(knockKey(code), v); else sessionStorage.removeItem(knockKey(code)) } catch { /* private mode */ } },
}

export default function VideoCall() {
  const { code } = useParams()
  useSeo({ title: tr('Video call'), path: '/call' })
  const [info, setInfo] = useState(null)
  const [problem, setProblem] = useState(null) // { text, signIn }
  const [name, setName] = useState('')
  const [want, setWant] = useState({ mic: true, cam: true })
  const [stage, setStage] = useState('door') // door | waiting | joining | in | left
  const [why, setWhy] = useState('left')
  const [error, setError] = useState('')
  const [call, setCall] = useState(null) // { room, lib }
  const [hostIn, setHostIn] = useState(false)
  const mine = useRef(undefined) // the knock, where sessionStorage is blocked
  const [clock, setClock] = useState(Date.now)
  const [bg, setBg] = useState(() => (canBlur ? savedBackground() : NO_BACKGROUND))
  const [picking, setPicking] = useState(false)
  const [changing, setChanging] = useState(false)
  const pickBg = useCallback((next) => { setBg(next); saveBackground(next) }, [])
  const preview = useRef(null)

  useEffect(() => {
    let live = true
    videoApi(`/${encodeURIComponent(code)}`).then((d) => { if (live) { setInfo(withSkew(d)); setName(d.me.name) } })
      .catch((e) => { if (live) setProblem({ text: sorry(e), signIn: e.signIn }) })
    return () => { live = false }
  }, [code])

  // Counting down to a booked call, by the server's clock.
  const before = stage === 'door' || stage === 'waiting'
  const startsAt = info?.startsAt
  const left0 = startsAt ? new Date(startsAt).getTime() - (clock + info.skew) : 0
  useEffect(() => {
    if (!startsAt || !before) return undefined
    const t = setInterval(() => setClock(Date.now()), 1000)
    return () => clearInterval(t)
  }, [startsAt, before])
  // Too early and nobody from our team is in: just the countdown. Asks again
  // now and then, in case the call was moved or they start it sooner.
  const early = Boolean(info) && !info.me.team && !info.hostHere && left0 > SOON_MS
  useEffect(() => {
    if (!early) return undefined
    const t = setInterval(() => videoApi(`/${encodeURIComponent(code)}`).then((d) => setInfo(withSkew(d))).catch(() => {}), EARLY_MS)
    return () => clearInterval(t)
  }, [early, code])

  // Your own camera before you join. Off as soon as you're in.
  const showing = Boolean(info) && !isNativeApp && want.cam && before && !early
  useEffect(() => {
    if (!showing) return undefined
    if (bg.id !== 'none') {
      let track = null
      let over = false
      const end = () => { track?.detach(); track?.stop() }
      setChanging(true)
      Promise.all([import('livekit-client'), backgroundProcessor(bg)]).then(([lib, processor]) => (over ? null : lib.createLocalVideoTrack({ processor }))).then((t) => {
        track = t
        if (over) { end(); return }
        if (preview.current) t.attach(preview.current)
        setChanging(false)
      }).catch((e) => {
        if (over) return
        setChanging(false)
        const blocked = /NotAllowed|NotFound|NotReadable/.test(e?.name)
        if (blocked) setWant((w) => ({ ...w, cam: false }))
        else setBg(NO_BACKGROUND)
        setError(blocked ? tr('We couldn’t use your camera or microphone. Allow them in your browser, or join without them.') : noBackgrounds())
      })
      return () => { over = true; setChanging(false); end() }
    }
    let stream = null
    let done = false
    const stop = () => stream?.getTracks().forEach((t) => t.stop())
    Promise.resolve(navigator.mediaDevices?.getUserMedia({ video: true })).then((s) => {
      stream = s
      if (done) { stop(); return }
      if (!s) throw new Error('no camera')
      if (preview.current) preview.current.srcObject = s
    }).catch(() => { if (!done) { setWant((w) => ({ ...w, cam: false })); setError(tr('We couldn’t use your camera or microphone. Allow them in your browser, or join without them.')) } })
    return () => { done = true; stop() }
  }, [showing, bg])

  // Hung up here, not in InCall, so the call ends however the page is left.
  const live = useRef(null)
  const hangUp = useCallback(() => { const room = live.current; live.current = null; room?.disconnect() }, [])
  useEffect(() => hangUp, [hangUp])
  const left = useCallback((reason) => { hangUp(); setWhy(reason); setStage('left'); setCall(null) }, [hangUp])

  const join = useCallback(async () => {
    const d = await videoApi(`/${encodeURIComponent(code)}/join`, { name, knock: mine.current || keep.get(code) })
    if (d.refused) { mine.current = undefined; keep.set(code, null); setWhy('refused'); setStage('left'); return }
    if (d.knock) { mine.current = d.knock; keep.set(code, d.knock) }
    if (d.waiting) { setHostIn(Boolean(d.hostHere)); setStage('waiting'); return }
    setStage('joining')
    const lib = await import('livekit-client')
    const room = new lib.Room({ adaptiveStream: true, dynacast: true })
    live.current = room
    await room.connect(d.url, d.token)
    // No camera or microphone still lets you watch and listen.
    try { await room.localParticipant.setMicrophoneEnabled(want.mic) } catch { /* shown as off */ }
    try {
      const processor = want.cam ? await backgroundProcessor(bg) : undefined
      await room.localParticipant.setCameraEnabled(want.cam, processor ? { processor } : undefined)
    } catch { /* shown as off */ }
    setCall({ room, lib }); setStage('in')
  }, [code, name, want, bg])
  const asking = useRef(false)
  const tryJoin = useCallback(async () => {
    if (asking.current) return
    asking.current = true
    try { await join() } catch (e) { hangUp(); setError(e.status ? sorry(e) : tr('We couldn’t connect to the call. Check your internet and try again.')); setStage('door') } finally { asking.current = false }
  }, [join, hangUp])

  useEffect(() => {
    if (stage !== 'waiting') return undefined
    const t = setInterval(tryJoin, WAIT_MS)
    return () => clearInterval(t)
  }, [stage, tryJoin])

  if (problem) {
    return (
      <Shell>
        <p role="alert">{problem.text}</p>
        {problem.signIn && <Link to="/login" className="btn-primary mt-4">{tr('Sign in')}</Link>}
      </Shell>
    )
  }
  if (!info) return <Shell><p role="status">{tr('Connecting…')}</p></Shell>
  if (isNativeApp) {
    return (
      <Shell>
        <p>{tr('To join a video call, open it in your phone’s browser.')}</p>
        <a className="btn-primary mt-4" target="_blank" rel="noopener noreferrer" href={`${(import.meta.env.VITE_SITE_URL || 'https://volunteer-track-two.vercel.app').replace(/\/$/, '')}/call/${encodeURIComponent(code)}`}>{tr('Open in browser')}</a>
      </Shell>
    )
  }
  if (stage === 'in' && call) return <InCall room={call.room} lib={call.lib} code={code} team={info.me.team} bg={bg} onBg={pickBg} onLeft={left} />
  if (stage === 'left') {
    return (
      <Shell>
        <p role="status" className="text-lg font-semibold">{tr(LEFT[why])}</p>
        <button type="button" className="btn-primary mt-4" onClick={() => { setError(''); setStage('door') }}>{tr('Join again')}</button>
      </Shell>
    )
  }
  const waiting = stage === 'waiting'
  const timer = startsAt ? <Countdown startsAt={startsAt} left={left0} /> : null
  if (early && !waiting) {
    return (
      <Shell>
        <h1 className="font-display font-semibold text-xl">{tr('Video call with VolunTrack')}</h1>
        {timer}
        <p className="mt-4 text-sm text-earth-600 dark:text-earth-300">{tr('Your link works. You can join once someone from VolunTrack starts the call. Keep this page open, or come back then.')}</p>
      </Shell>
    )
  }
  return (
    <Shell>
      <h1 className="font-display font-semibold text-xl">{info.kind === 'team' ? 'Team video call' : tr('Video call with VolunTrack')}</h1>
      {timer}
      <div className="relative mt-4 aspect-video rounded-xl overflow-hidden bg-black grid place-items-center text-white">
        {want.cam ? <video ref={preview} autoPlay playsInline muted className="w-full h-full object-cover -scale-x-100" /> : <VideoOff className="w-10 h-10 opacity-70" aria-hidden="true" />}
        <div className="absolute bottom-2 inset-x-0 flex justify-center gap-3">
          <Control on={want.mic} label={want.mic ? tr('Turn off microphone') : tr('Turn on microphone')} Icon={want.mic ? Mic : MicOff} onClick={() => setWant((w) => ({ ...w, mic: !w.mic }))} />
          <Control on={want.cam} label={want.cam ? tr('Turn off camera') : tr('Turn on camera')} Icon={want.cam ? Video : VideoOff} onClick={() => { setError(''); setWant((w) => ({ ...w, cam: !w.cam })) }} />
          {canBlur && <Control label={tr('Background')} aria-expanded={picking} Icon={ImageIcon} onClick={() => setPicking((v) => !v)} />}
        </div>
        {changing && <p role="status" className="absolute top-2 inset-x-2 text-sm rounded-md bg-black/70 px-2 py-1">{tr('Getting your background ready…')}</p>}
      </div>
      {picking && <div className="mt-3"><BackgroundPicker value={bg} busy={changing} onPick={(b) => { setError(''); pickBg(b) }} onError={setError} /></div>}
      {waiting ? (
        <>
          <p role="status" className="mt-4 flex items-center justify-center gap-2"><Users className="w-4 h-4 shrink-0" aria-hidden="true" /> {hostIn ? tr('The host will let you in soon. Keep this page open.') : tr('Waiting for someone from VolunTrack to start the call. Keep this page open.')}</p>
          <button type="button" className="btn-ghost mt-3" onClick={() => setStage('door')}>{tr('Cancel')}</button>
        </>
      ) : (
        <form className="mt-4 space-y-3 text-left" onSubmit={(e) => { e.preventDefault(); unlockSound(); setError(''); setStage('joining'); tryJoin() }}>
          {!info.me.team && <label className="block">{tr('Your name')}<input className="input w-full" required maxLength={60} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></label>}
          <button type="submit" className="btn-primary w-full" disabled={stage === 'joining'}>{stage === 'joining' ? tr('Connecting…') : tr('Join the call')}</button>
        </form>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-300">{error}</p>}
      <p className="mt-3 text-xs text-earth-500">{tr('We don’t record calls.')}</p>
    </Shell>
  )
}
