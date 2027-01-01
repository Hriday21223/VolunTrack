import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryParam, useSetQuery } from '@/lib/useQueryParam.js'
import { Users, User, UsersRound, NotebookPen, Search, Pin, PinOff, ImagePlus, Send, Trash2, Pencil, Plus, LogOut, X, Check, CheckCheck, Reply, Smile } from 'lucide-react'
import { seenBy, receiptLine, receiptTitle, typingText } from '@/lib/chatReceipts.js'

// Emoji reactions (#1241); the server keeps the same list (REACTIONS).
const REACTIONS = ['👍', '❤️', '😂', '🎉', '😮', '🙏', '✅', '👀']
import Card from '@/components/Card.jsx'
import MakeVideoLink from '@/components/MakeVideoLink.jsx'
import ChatImage from '@/components/ChatImage.jsx'
import { shrinkImage } from '@/lib/helpChat.js'
import { lastSeenText, offText, isOffNow } from '@/lib/adminPresence.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const POLL_MS = 5000
// While someone in the room is typing, check more often so the dots feel live (#1302).
const TYPING_POLL_MS = 2000
const TYPING_PING_MS = 3000

const MAX_BODY = 2000
const MAX_GROUP_NAME = 60

function authHeaders(json = false) {
  const h = { Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` }
  if (json) h['Content-Type'] = 'application/json'
  return h
}

async function call(path, options = {}) {
  const r = await fetch(`${apiUrl}/admin/chat${path}`, { ...options, headers: authHeaders(Boolean(options.body)) })
  const d = r.status === 204 ? {} : await r.json().catch(() => ({}))
  if (!r.ok) {
    const err = new Error(d.error || 'Something went wrong. Try again.')
    err.gone = Boolean(d.gone)
    throw err
  }
  return d
}

function timeLabel(iso) {
  const d = new Date(iso)
  const sameDay = d.toDateString() === new Date().toDateString()
  return sameDay
    ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

// Put changed rows (new, edited or deleted) into the list, in time order.
function mergeMessages(prev, changed) {
  const byId = new Map(prev.map((m) => [m.id, m]))
  for (const m of changed) {
    if (m.deleted) byId.delete(m.id)
    else byId.set(m.id, m)
  }
  return [...byId.values()].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
}

const ROOM_ICON = { team: Users, group: UsersRound, dm: User, self: NotebookPen }

// A dot on the person icon: green = online, grey = not (#1247).
// A picture in Team chat (#1310), fetched with the admin's sign-in.
function TeamImage({ id, onLoad }) {
  const load = useCallback(async () => {
    const r = await fetch(`${apiUrl}/admin/chat/messages/${encodeURIComponent(id)}/image`, { headers: { Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` } })
    if (!r.ok) throw new Error('Picture not found')
    return URL.createObjectURL(await r.blob())
  }, [id])
  return <ChatImage load={load} alt="Picture" className="mb-1" onLoad={onLoad} />
}

function PresenceDot({ p, className = '' }) {
  if (!p) return null
  return (
    <span className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-earth-900 ${p.online ? 'bg-green-500' : 'bg-earth-400'} ${className}`}
      title={lastSeenText(p)} aria-label={p.online ? 'Online' : 'Offline'} data-testid="presence-dot" data-online={p.online ? '1' : '0'} />
  )
}

function OffChip({ p }) {
  const text = offText(p)
  if (!text) return null
  return <span className={`block truncate text-xs ${isOffNow(p) ? 'text-amber-600' : 'text-earth-500'}`} data-testid="off-chip">{text}</span>
}

function RoomButton({ r, active, onPick }) {
  const Icon = ROOM_ICON[r.kind] || User
  const p = r.kind === 'dm' ? r.presence : null
  return (
    <button
      type="button"
      onClick={() => onPick(r.id)}
      aria-current={active ? 'true' : undefined}
      className={`w-full flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${active ? 'bg-brand-100 dark:bg-brand-900/40 font-semibold' : 'hover:bg-earth-100 dark:hover:bg-earth-800'}`}
    >
      <span className="relative shrink-0"><Icon className="w-4 h-4" /><PresenceDot p={p} /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{r.name}</span>
        {p?.role && <span className="block truncate text-[0.7rem] text-brand-600 dark:text-brand-300" data-testid="room-role">{p.role}</span>}
        <OffChip p={p} />
        {r.last && <span className="block truncate text-xs text-earth-500">{r.last.mine ? 'You: ' : ''}{r.last.body}</span>}
      </span>
      {r.unread > 0 && (
        <span className="shrink-0 min-w-5 h-5 px-1.5 rounded-full bg-red-500 text-white text-xs flex items-center justify-center font-bold" aria-label={`${r.unread} unread`}>{r.unread > 99 ? '99+' : r.unread}</span>
      )}
    </button>
  )
}

function NewGroupForm({ admins, onCancel, onCreated }) {
  const [name, setName] = useState('')
  const [picked, setPicked] = useState(() => new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const toggle = (id) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  async function create(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const d = await call('/groups', { method: 'POST', body: JSON.stringify({ name, members: [...picked] }) })
      onCreated(d.room)
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={create} className="p-3 space-y-3 border-t border-earth-200 dark:border-earth-700">
      <div>
        <label htmlFor="admin-chat-group-name" className="block text-xs font-semibold mb-1">Group name</label>
        <input id="admin-chat-group-name" className="input w-full" value={name} maxLength={MAX_GROUP_NAME} onChange={(e) => setName(e.target.value)} placeholder="e.g. Billing" />
      </div>
      <fieldset>
        <legend className="text-xs font-semibold mb-1">Who's in it</legend>
        {admins.length === 0 && <p className="text-xs text-earth-500">There are no other admins yet.</p>}
        {admins.map((a) => (
          <label key={a.id} className="flex items-center gap-2 text-sm py-0.5">
            <input type="checkbox" checked={picked.has(a.id)} onChange={() => toggle(a.id)} />
            {a.name}
          </label>
        ))}
      </fieldset>
      {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" className="btn-primary btn-sm" disabled={busy || !name.trim() || picked.size === 0}>Make group</button>
        <button type="button" className="btn-ghost btn-sm" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}

// Admin → Team chat (#1116, #1120): every admin can talk to all admins, to a
// group of admins, or to one other admin, without leaving VolunTrack. Polls
// while the tab is open and the page is visible.
// @mentions (#1271): names in a message drawn bold; the server decides who
// is notified (adminRoster.js findMentions).
const escapeRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// Links open in a new tab; everything else is drawn by withMentions.
function withLinks(text, names) {
  return text.split(/(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]'])/g).map((part, i) => (i % 2
    ? <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="underline break-all">{part}</a>
    : <span key={i}>{withMentions(part, names)}</span>))
}
function withMentions(text, names) {
  const list = [...new Set(names.filter(Boolean))].sort((a, b) => b.length - a.length)
  if (!list.length || !text.includes('@')) return text
  const firsts = list.map((n) => n.split(' ')[0])
  const re = new RegExp(`@(${[...list, ...firsts].map(escapeRe).join('|')})(?![\\p{L}\\p{N}])`, 'giu')
  const out = []
  let last = 0
  for (const m of text.matchAll(re)) {
    if (m.index > last) out.push(text.slice(last, m.index))
    out.push(<span key={m.index} className="font-semibold text-brand-500 dark:text-brand-300" data-testid="chat-mention">{m[0]}</span>)
    last = m.index + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

export default function AdminChatPanel({ onUnreadChange }) {
  const [data, setData] = useState(null) // { rooms, admins, isMain }
  // ?room= (from a Team chat notification, #1275) opens that room.
  // The open chat is in the address (#1308): ?room=<id>, and &msg=<id> opens
  // it at that message (a search result or a link someone sent).
  const [room, setRoom] = useQueryParam('room', 'team')
  const [msgParam, setMsgParam] = useQueryParam('msg')
  const setQuery = useSetQuery()
  const loadedRoom = useRef(null)
  const loadSeq = useRef(0)
  const [find, setFind] = useState('')
  const [found, setFound] = useState(null) // null = not searching
  const [messages, setMessages] = useState([])
  // Read receipts: when each other person in the room last had it open.
  const [reads, setReads] = useState([])
  const [typing, setTyping] = useState([]) // names of others typing in this room
  const [pins, setPins] = useState([]) // pinned messages in this room (#1309)
  const [showPins, setShowPins] = useState(false)
  const [picture, setPicture] = useState(null) // a data: URL waiting to be sent (#1310)
  const fileRef = useRef(null)
  const typingRef = useRef(false)
  typingRef.current = typing.length > 0
  const lastPing = useRef(0)
  const selfId = data?.rooms?.find((r) => r.kind === 'self')?.id
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const [newGroup, setNewGroup] = useState(false)
  const [editing, setEditing] = useState(null) // { id, body }
  const [replyTo, setReplyTo] = useState(null) // { id, senderName, body } (#1241)
  const [picker, setPicker] = useState(null) // message id with the emoji list open
  const [confirm, setConfirm] = useState(null) // 'delete' | 'leave'
  const [undo, setUndo] = useState(null) // { text, until, path, body }
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!undo) return undefined
    const id = setInterval(() => {
      if (Date.now() >= undo.until) setUndo(null)
      else setTick((t) => t + 1)
    }, 1000)
    return () => clearInterval(id)
  }, [undo])
  const listRef = useRef(null)
  const cursor = useRef(null)
  const roomRef = useRef(room)
  roomRef.current = room

  const loadRooms = useCallback(async () => {
    try {
      const d = await call('/rooms')
      setData(d)
      onUnreadChange?.(d.total)
    } catch (e) { setError(e.message) }
  }, [onUnreadChange])

  const markRead = useCallback((r) => {
    call('/read', { method: 'POST', body: JSON.stringify({ room: r }) }).then(loadRooms).catch(() => {})
  }, [loadRooms])

  const leaveRoom = useCallback(() => {
    setRoom('team')
    loadRooms()
  }, [loadRooms, setRoom])

  // Full load when the room changes, or around a message when ?msg= is set.
  useEffect(() => {
    if (!msgParam && loadedRoom.current === room) return undefined
    loadedRoom.current = room
    // Only the newest load counts. (Not an effect cleanup: the effect also
    // re-runs when its callbacks change, which mustn't throw a load away.)
    const seq = ++loadSeq.current
    const stale = () => seq !== loadSeq.current
    const target = msgParam
    setMessages([])
    setReads([])
    setTyping([])
    setPins([])
    setPicture(null)
    lastPing.current = 0
    setEditing(null)
    setReplyTo(null)
    setPicker(null)
    setConfirm(null)
    cursor.current = null
    call(`/messages?room=${encodeURIComponent(room)}${target ? `&around=${encodeURIComponent(target)}` : ''}`)
      .then((d) => {
        if (stale()) return
        setMessages(d.messages)
        setReads(d.reads || [])
        setTyping(d.typing || [])
        setPins(d.pins || [])
        cursor.current = d.cursor
        setError('')
        markRead(room)
        if (target) {
          setMsgParam('')
          setTimeout(() => jumpTo(target, false), 150)
        }
      })
      .catch((e) => {
        if (stale()) return
        if (e.gone && room !== 'team') leaveRoom()
        else setError(e.message)
      })
    return undefined
    // eslint-disable-next-line react-hooks/exhaustive-deps -- jumpTo and setMsgParam don't change what's loaded
  }, [room, msgParam, markRead, leaveRoom])

  // Search every chat I can see (#1308), a moment after typing stops.
  useEffect(() => {
    const q = find.trim()
    if (q.length < 2) { setFound(null); return undefined }
    const id = setTimeout(() => {
      call(`/search?q=${encodeURIComponent(q)}`).then((d) => setFound(d.results)).catch((e) => setError(e.message))
    }, 300)
    return () => clearTimeout(id)
  }, [find])
  const openResult = (r) => {
    if (r.room === room && document.getElementById(`msg-${r.id}`)) jumpTo(r.id)
    else { loadedRoom.current = null; setQuery({ room: r.room, msg: r.id }) }
  }

  // Poll for new, edited and deleted messages and unread counts while visible.
  useEffect(() => {
    loadRooms()
    let lastFetch = Date.now()
    const tick = async () => {
      if (document.hidden) return
      if (Date.now() - lastFetch < (typingRef.current ? TYPING_POLL_MS : POLL_MS)) return
      lastFetch = Date.now()
      const r = roomRef.current
      const after = cursor.current ? `&after=${encodeURIComponent(cursor.current)}` : ''
      try {
        const d = await call(`/messages?room=${encodeURIComponent(r)}${after}`)
        if (roomRef.current !== r) return
        if (d.cursor) cursor.current = d.cursor
        if (d.reads) setReads(d.reads)
        setTyping(d.typing || [])
        if (d.pins) setPins(d.pins)
        if (d.messages.length) {
          setMessages((prev) => mergeMessages(prev, d.messages))
          markRead(r)
        } else {
          loadRooms()
        }
      } catch (e) {
        if (e.gone && roomRef.current === r && r !== 'team') leaveRoom()
      }
    }
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [loadRooms, markRead, leaveRoom])

  const lastId = messages.at(-1)?.id
  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [lastId])

  // Tell the others I'm typing: a ping every few seconds while there's text,
  // and a stop when the box is emptied. Sending ends it on the server.
  useEffect(() => {
    if (selfId && room === selfId) return // nobody else is in Notes to self
    const hasText = draft.trim().length > 0
    if (hasText && Date.now() - lastPing.current > TYPING_PING_MS) {
      lastPing.current = Date.now()
      call('/typing', { method: 'POST', body: JSON.stringify({ room, typing: true }) }).catch(() => {})
    } else if (!hasText && lastPing.current) {
      lastPing.current = 0
      call('/typing', { method: 'POST', body: JSON.stringify({ room, typing: false }) }).catch(() => {})
    }
  }, [draft, room, selfId])

  async function send(e) {
    e.preventDefault()
    const body = draft.trim()
    if ((!body && !picture) || sending) return
    setSending(true)
    setError('')
    try {
      const d = await call('/messages', { method: 'POST', body: JSON.stringify({ room, body, replyTo: replyTo?.id || null, image: picture || undefined }) })
      setMessages((prev) => mergeMessages(prev, [d.message]))
      lastPing.current = 0
      setPicture(null)
      setDraft('')
      setReplyTo(null)
      loadRooms()
    } catch (err) {
      if (err.gone) leaveRoom()
      setError(err.message)
    } finally { setSending(false) }
  }

  // A picture arriving makes the list taller: stay at the bottom if we were there.
  function pictureLoaded() {
    const el = listRef.current
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 400) el.scrollTop = el.scrollHeight
  }

  async function pickPicture(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try { setPicture(await shrinkImage(file)) } catch { setError('Could not add that picture. Try another one.') }
  }

  async function togglePin(m) {
    try {
      const d = await call(`/messages/${encodeURIComponent(m.id)}/pin`, { method: 'POST', body: JSON.stringify({ pinned: !m.pinned }) })
      setMessages((prev) => mergeMessages(prev, [d.message]))
      setPins(d.pins || [])
    } catch (err) { setError(err.message) }
  }

  async function saveEdit() {
    if (!editing) return
    try {
      const d = await call(`/messages/${encodeURIComponent(editing.id)}`, { method: 'PATCH', body: JSON.stringify({ body: editing.body }) })
      setMessages((prev) => mergeMessages(prev, [d.message]))
      setEditing(null)
      loadRooms()
    } catch (err) { setError(err.message) }
  }

  async function react(id, emoji) {
    setPicker(null)
    try {
      const d = await call(`/messages/${encodeURIComponent(id)}/reactions`, { method: 'POST', body: JSON.stringify({ emoji }) })
      setMessages((prev) => mergeMessages(prev, [d.message]))
    } catch (err) { setError(err.message) }
  }

  // Clicking a quote jumps to the message it answers, if it's loaded.
  function jumpTo(id, smooth = true) {
    const el = document.getElementById(`msg-${id}`)
    if (!el) return
    el.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' })
    el.classList.add('ring-2', 'ring-amber-400')
    setTimeout(() => el.classList.remove('ring-2', 'ring-amber-400'), 1500)
  }

  // Undo a delete for 30 seconds (#1247). The server keeps the text that long.
  const reloadRoom = useCallback(async () => {
    const r = roomRef.current
    const d = await call(`/messages?room=${encodeURIComponent(r)}`)
    if (roomRef.current !== r) return
    setMessages(d.messages)
    cursor.current = d.cursor
    loadRooms()
  }, [loadRooms])

  async function removeMessage(id) {
    try {
      const d = await call(`/messages/${encodeURIComponent(id)}`, { method: 'DELETE' })
      setMessages((prev) => prev.filter((m) => m.id !== id))
      setUndo({ text: 'Message deleted.', until: Date.now() + (d.undoSeconds || 30) * 1000, path: `/messages/${encodeURIComponent(id)}/restore`, body: null })
      loadRooms()
    } catch (err) { setError(err.message) }
  }

  async function deleteChat() {
    try {
      await call(`/rooms/${encodeURIComponent(room)}`, { method: 'DELETE' })
      setConfirm(null)
      leaveRoom()
    } catch (err) { setError(err.message) }
  }

  async function undoDelete() {
    const u = undo
    setUndo(null)
    try {
      await call(u.path, { method: 'POST', body: JSON.stringify(u.body || {}) })
      await reloadRoom()
    } catch (err) { setError(err.message) }
  }

  async function leaveGroup() {
    try {
      await call(`/groups/${encodeURIComponent(room.slice(2))}/leave`, { method: 'POST' })
      setConfirm(null)
      leaveRoom()
    } catch (err) { setError(err.message) }
  }

  const rooms = data?.rooms || [{ id: 'team', kind: 'team', name: 'All admins', unread: 0 }]
  const current = rooms.find((r) => r.id === room)
  const groups = rooms.filter((r) => r.kind === 'group')
  const dms = rooms.filter((r) => r.kind === 'dm')
  const selfRoom = rooms.find((r) => r.kind === 'self')
  const dmPresence = current?.kind === 'dm' ? current.presence : null
  const subtitle = room === 'team'
    ? 'Every admin sees this chat.'
    : current?.kind === 'self'
      ? 'Only you see this. Keep notes, links and drafts here.'
      : current?.kind === 'group'
        ? `Members: ${(current.members || []).join(', ')}`
        : dmPresence ? `${lastSeenText(dmPresence)} · Only the two of you see this chat.` : 'Only the two of you see this chat.'
  const people = data?.people || []
  const roomKind = current?.kind || (room === 'team' ? 'team' : 'dm')
  const lastMineId = [...messages].reverse().find((m) => m.mine && !m.deleted)?.id
  const roleOf = Object.fromEntries(people.map((p) => [p.id, p.role]))
  const mentionNames = (data?.admins || []).map((a) => a.name).concat(people.map((p) => p.name))
  // Who @ could name in this room: everyone in All admins and groups, the other person in a private chat.
  const mentionable = (data?.admins || []).filter((a) => room === 'team' || current?.kind === 'group' || a.id === room)
  const atMatch = /(^|\s)@([\p{L}\p{N}]*)$/u.exec(draft)
  const suggestions = atMatch ? mentionable.filter((a) => a.name.toLowerCase().startsWith(atMatch[2].toLowerCase())).slice(0, 5) : []
  const pickMention = (a) => { setDraft(draft.replace(/@([\p{L}\p{N}]*)$/u, `@${a.name} `)); document.getElementById('admin-chat-input')?.focus() }
  const deleteWarning = 'Delete this group and all its messages for everyone in it?'

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-[16rem_1fr] [&>*]:min-w-0">
      <Card className="p-2 h-fit">
        <label className="relative block mb-2" htmlFor="admin-chat-search">
          <span className="sr-only">Search the chats</span>
          <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-earth-400" aria-hidden="true" />
          <input id="admin-chat-search" type="search" className="input w-full pl-8 py-1.5 text-sm" placeholder="Search messages"
            value={find} onChange={(e) => setFind(e.target.value)} />
        </label>
        {found && (
          <div className="mb-2" data-testid="chat-search-results">
            <p className="px-3 pb-1 text-xs text-earth-500">{found.length ? `${found.length}${found.length >= 30 ? '+' : ''} found` : 'Nothing found.'}</p>
            <ul className="space-y-1 max-h-96 overflow-y-auto">
              {found.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => openResult(r)} className="w-full text-left rounded-lg px-3 py-2 text-sm hover:bg-earth-100 dark:hover:bg-earth-800">
                    <span className="block text-xs text-earth-500 truncate">{r.roomName} · {r.senderName} · {timeLabel(r.createdAt)}</span>
                    <span className="block line-clamp-2">{r.body}</span>
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" className="px-3 text-xs hover:underline" onClick={() => setFind('')}>Clear search</button>
          </div>
        )}
        <ul className="space-y-1" aria-label="Chats">
          {rooms.filter((r) => r.kind === 'team').map((r) => (
            <li key={r.id}><RoomButton r={r} active={room === r.id} onPick={setRoom} /></li>
          ))}
        </ul>
        <div className="flex items-center justify-between px-3 pt-3 pb-1">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-earth-500">Groups</h3>
          <button type="button" onClick={() => setNewGroup((v) => !v)} className="text-xs flex items-center gap-1 hover:underline" aria-expanded={newGroup}>
            <Plus className="w-3.5 h-3.5" /> New group
          </button>
        </div>
        {newGroup && (
          <NewGroupForm
            admins={data?.admins || []}
            onCancel={() => setNewGroup(false)}
            onCreated={(id) => { setNewGroup(false); loadRooms(); setRoom(id) }}
          />
        )}
        <ul className="space-y-1" aria-label="Group chats">
          {groups.length === 0 && !newGroup && <li className="px-3 py-1 text-xs text-earth-500">No groups yet.</li>}
          {groups.map((r) => <li key={r.id}><RoomButton r={r} active={room === r.id} onPick={setRoom} /></li>)}
        </ul>
        <h3 className="px-3 pt-3 pb-1 text-xs font-semibold uppercase tracking-wide text-earth-500">Private</h3>
        <ul className="space-y-1" aria-label="Private chats">
          {selfRoom && <li><RoomButton r={selfRoom} active={room === selfRoom.id} onPick={setRoom} /></li>}
          {dms.map((r) => <li key={r.id}><RoomButton r={r} active={room === r.id} onPick={setRoom} /></li>)}
        </ul>
        {data && dms.length === 0 && (
          <p className="px-3 py-2 text-xs text-earth-500">You're the only admin right now. Invite one from System → Admin team, and they'll show up here.</p>
        )}
      </Card>

      <Card className="p-0 flex flex-col h-[32rem]">
        <div className="px-4 py-3 border-b border-earth-200 dark:border-earth-700 flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold truncate">{current?.name || 'All admins'}{dmPresence?.role && <span className="ml-2 text-xs font-medium text-brand-600 dark:text-brand-300" data-testid="chat-role">{dmPresence.role}</span>}</h2>
            <p className="text-xs text-earth-500 truncate" data-testid="chat-subtitle">{subtitle}</p>
            {dmPresence && offText(dmPresence) && <p className={`text-xs ${isOffNow(dmPresence) ? 'text-amber-600' : 'text-earth-500'}`}>{offText(dmPresence)}</p>}
            {room === 'team' && people.length > 1 && (
              <ul className="flex flex-wrap gap-x-3 gap-y-1 mt-1.5 text-xs" aria-label="Who's here" data-testid="who-is-here">
                {people.map((p) => (
                  <li key={p.id} className="inline-flex items-center gap-1.5" title={[lastSeenText(p), offText(p)].filter(Boolean).join(' · ')}>
                    <span className={`w-2 h-2 rounded-full ${p.online ? 'bg-green-500' : 'bg-earth-400'}`} aria-hidden="true" />
                    <span>{p.me ? 'You' : p.name}{p.role && <span className="text-earth-500"> · {p.role}</span>}</span>
                    {offText(p) && <span className={isOffNow(p) ? 'text-amber-600' : 'text-earth-500'}>({offText(p)})</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
          {current?.kind === 'group' && !current.mine && (
            <button type="button" className="btn-ghost btn-sm" onClick={() => setConfirm('leave')}>
              <LogOut className="w-3.5 h-3.5 mr-1" /> Leave group
            </button>
          )}
          {current?.kind === 'group' && current?.canDelete && (
            <button type="button" className="btn-ghost btn-sm text-red-600" onClick={() => setConfirm('delete')}>
              <Trash2 className="w-3.5 h-3.5 mr-1" /> Delete group
            </button>
          )}
        </div>
        {confirm && (
          <div className="px-4 py-3 bg-red-50 dark:bg-red-900/20 border-b border-red-200 dark:border-red-900/40 flex flex-wrap items-center gap-2" role="alertdialog" aria-label="Are you sure?">
            <p className="text-sm flex-1">{confirm === 'leave' ? 'Leave this group? You won\'t see its messages any more.' : `${deleteWarning} This can't be undone.`}</p>
            <button type="button" className="btn-sm bg-red-600 text-white rounded-lg px-3 py-1.5" onClick={confirm === 'leave' ? leaveGroup : deleteChat}>
              {confirm === 'leave' ? 'Leave' : 'Delete'}
            </button>
            <button type="button" className="btn-ghost btn-sm" onClick={() => setConfirm(null)}>Cancel</button>
          </div>
        )}
        {undo && (
          <div className="px-4 py-2 bg-earth-100 dark:bg-earth-800 border-b border-earth-200 dark:border-earth-700 flex items-center gap-3 text-sm" role="status" data-testid="undo-bar">
            <span className="flex-1">{undo.text}</span>
            <button type="button" className="btn-primary btn-sm py-0.5" onClick={undoDelete}>Undo ({Math.max(0, Math.ceil((undo.until - Date.now()) / 1000))}s)</button>
            <button type="button" className="text-earth-500 hover:text-earth-700" aria-label="Dismiss" onClick={() => setUndo(null)}><X className="w-4 h-4" /></button>
          </div>
        )}
        {pins.length > 0 && (
          <div className="px-4 py-2 border-b border-earth-200 dark:border-earth-700 text-sm" data-testid="chat-pins">
            <button type="button" className="flex items-center gap-1.5 text-xs font-semibold text-earth-600 dark:text-earth-300 w-full text-left" onClick={() => setShowPins((v) => !v)} aria-expanded={showPins}>
              <Pin className="w-3.5 h-3.5" aria-hidden="true" /> {pins.length} pinned
              {!showPins && <span className="font-normal truncate text-earth-500">· {pins[0].body || '📷 Picture'}</span>}
            </button>
            {showPins && (
              <ul className="mt-1 space-y-1">
                {pins.map((pn) => (
                  <li key={pn.id}>
                    <button type="button" className="w-full text-left rounded-lg px-2 py-1 hover:bg-earth-100 dark:hover:bg-earth-800" onClick={() => openResult({ room, id: pn.id })}>
                      <span className="block truncate">{pn.body || '📷 Picture'}</span>
                      <span className="block text-[0.6875rem] text-earth-500">{pn.senderName} · pinned by {pn.pinnedBy}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <div ref={listRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-3" aria-live="polite">
          {messages.length === 0 && <p className="text-sm text-earth-500 text-center mt-8">No messages yet. Say hi.</p>}
          {messages.map((m) => (
            <div key={m.id} className={`flex flex-col ${m.mine ? 'items-end' : 'items-start'}`}>
              <div id={`msg-${m.id}`} data-testid="chat-message" className={`max-w-[80%] rounded-2xl px-3 py-2 transition-shadow ${m.mine ? 'bg-brand-600 text-white' : 'bg-earth-100 dark:bg-earth-800'}`}>
                {!m.mine && <div className="text-xs font-semibold mb-0.5">{m.senderName}{roleOf[m.senderId] && <span className="font-normal opacity-70" data-testid="sender-role"> · {roleOf[m.senderId]}</span>}</div>}
                {m.replyTo && (
                  <button type="button" onClick={() => jumpTo(m.replyTo.id)} data-testid="chat-quote"
                    className={`block w-full text-left text-xs mb-1 pl-2 border-l-2 rounded-sm ${m.mine ? 'border-white/60 text-white/85' : 'border-brand-500 text-earth-600 dark:text-earth-300'}`}>
                    {m.replyTo.deleted
                      ? <span className="italic">Message deleted</span>
                      : <><span className="font-semibold">{m.replyTo.senderName}</span><span className="block truncate">{m.replyTo.body}</span></>}
                  </button>
                )}
                {editing?.id === m.id ? (
                  <div className="space-y-2 min-w-[16rem]">
                    <label htmlFor={`edit-${m.id}`} className="sr-only">Edit message</label>
                    <textarea
                      id={`edit-${m.id}`}
                      className="input w-full text-earth-900"
                      rows={3}
                      value={editing.body}
                      onChange={(e) => setEditing({ id: m.id, body: e.target.value.slice(0, MAX_BODY) })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveEdit() }
                        if (e.key === 'Escape') setEditing(null)
                      }}
                      autoFocus
                    />
                    <div className="flex gap-2 justify-end">
                      <button type="button" className="btn-sm bg-white/20 rounded-lg px-2 py-1 flex items-center gap-1" onClick={() => setEditing(null)}><X className="w-3.5 h-3.5" /> Cancel</button>
                      <button type="button" className="btn-sm bg-white text-brand-700 rounded-lg px-2 py-1 flex items-center gap-1" onClick={saveEdit} disabled={!editing.body.trim()}><Check className="w-3.5 h-3.5" /> Save</button>
                    </div>
                  </div>
                ) : (
                  <>
                    {m.image && <TeamImage id={m.id} onLoad={pictureLoaded} />}
                    {m.body && <div className="text-sm whitespace-pre-wrap break-words">{withLinks(m.body, mentionNames)}</div>}
                  </>
                )}
                {m.pinned && <div className={`text-[0.6875rem] mt-0.5 flex items-center gap-1 ${m.mine ? 'text-white/75' : 'text-earth-500'}`} data-testid="chat-pinned"><Pin className="w-3 h-3" aria-hidden="true" /> Pinned by {m.pinnedBy}</div>}
                {m.reactions?.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-1" data-testid="chat-reactions">
                    {m.reactions.map((r) => (
                      <button key={r.emoji} type="button" onClick={() => react(m.id, r.emoji)} title={r.names.join(', ')}
                        aria-label={`${r.emoji} ${r.count}: ${r.names.join(', ')}${r.mine ? '. Press to take yours off' : ''}`}
                        className={`text-xs rounded-full px-1.5 py-0.5 border ${r.mine ? 'border-amber-400 bg-amber-400/20' : m.mine ? 'border-white/30 bg-white/10' : 'border-earth-300 dark:border-earth-600 bg-white/60 dark:bg-earth-900/40'}`}>
                        {r.emoji} {r.count}
                      </button>
                    ))}
                  </div>
                )}
                {picker === m.id && (
                  <div className="flex flex-wrap gap-1 mt-1 p-1 rounded-xl bg-white dark:bg-earth-900 shadow" role="group" aria-label="Pick a reaction">
                    {REACTIONS.map((e) => (
                      <button key={e} type="button" onClick={() => react(m.id, e)} className="text-base px-1 rounded hover:bg-earth-100 dark:hover:bg-earth-800" aria-label={`React with ${e}`}>{e}</button>
                    ))}
                  </div>
                )}
                <div className={`flex items-center gap-2 mt-1 text-[0.6875rem] ${m.mine ? 'text-white/75' : 'text-earth-500'}`}>
                  <span>{timeLabel(m.createdAt)}{m.edited ? ' · edited' : ''}</span>
                  {m.mine && !m.deleted && reads.length > 0 && (() => {
                    const { seen, all } = seenBy(m.createdAt, reads)
                    const title = receiptTitle(m.createdAt, reads, roomKind)
                    const Tick = seen.length ? CheckCheck : Check
                    return (
                      <span title={title} aria-label={title} data-testid="chat-receipt" data-seen={all ? 'all' : seen.length ? 'some' : 'none'}
                        className={all ? 'text-sky-200' : ''}>
                        <Tick className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                    )
                  })()}
                  {editing?.id !== m.id && (
                    <>
                      <button type="button" onClick={() => { setReplyTo({ id: m.id, senderName: m.mine ? 'You' : m.senderName, body: m.body }); document.getElementById('admin-chat-input')?.focus() }}
                        className="opacity-70 hover:opacity-100" aria-label="Reply to this message" title="Reply">
                        <Reply className="w-3 h-3" />
                      </button>
                      <button type="button" onClick={() => setPicker(picker === m.id ? null : m.id)} className="opacity-70 hover:opacity-100" aria-label="Add a reaction" aria-expanded={picker === m.id} title="React">
                        <Smile className="w-3 h-3" />
                      </button>
                      <button type="button" onClick={() => togglePin(m)} className="opacity-70 hover:opacity-100" aria-label={m.pinned ? 'Unpin this message' : 'Pin this message'} title={m.pinned ? 'Unpin' : 'Pin'}>
                        {m.pinned ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
                      </button>
                    </>
                  )}
                  {m.mine && editing?.id !== m.id && (
                    <>
                      {/* Editable for 24 hours after sending (#1123); the server checks too. */}
                      {m.canEdit && Date.now() - new Date(m.createdAt).getTime() < 24 * 60 * 60 * 1000 && (
                      <button type="button" onClick={() => setEditing({ id: m.id, body: m.body })} className="opacity-70 hover:opacity-100" aria-label="Edit this message" title="Edit">
                        <Pencil className="w-3 h-3" />
                      </button>
                      )}
                      <button type="button" onClick={() => removeMessage(m.id)} className="opacity-70 hover:opacity-100" aria-label="Delete this message" title="Delete">
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </>
                  )}
                </div>
              </div>
              {m.id === lastMineId && reads.length > 0 && (
                <p className="text-[0.6875rem] text-earth-500 mt-0.5 mr-1" data-testid="chat-receipt-line" title={receiptTitle(m.createdAt, reads, roomKind)}>
                  {receiptLine(m.createdAt, reads, roomKind)}
                </p>
              )}
            </div>
          ))}
        </div>
        {typing.length > 0 && (
          <div className="px-4 pb-1 flex items-center gap-2 text-xs text-earth-500" data-testid="chat-typing" aria-live="polite">
            <span className="inline-flex items-center gap-0.5 rounded-full bg-earth-100 dark:bg-earth-800 px-2 py-1.5" aria-hidden="true">
              {[0, 150, 300].map((d) => <span key={d} className="w-1.5 h-1.5 rounded-full bg-earth-400 animate-bounce" style={{ animationDelay: `${d}ms` }} />)}
            </span>
            <span>{typingText(typing)}</span>
          </div>
        )}
        {error && <p className="px-4 pb-1 text-sm text-red-600" role="alert">{error}</p>}
        {replyTo && (
          <div className="mx-3 mt-2 flex items-start gap-2 text-xs rounded-lg bg-earth-100 dark:bg-earth-800 px-2 py-1.5 border-l-2 border-brand-500" data-testid="chat-replying">
            <Reply className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
            <span className="flex-1 min-w-0"><span className="font-semibold">Replying to {replyTo.senderName}</span><span className="block truncate text-earth-500">{replyTo.body}</span></span>
            <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel reply" className="text-earth-500 hover:text-earth-800 dark:hover:text-earth-200"><X className="w-3.5 h-3.5" /></button>
          </div>
        )}
        {suggestions.length > 0 && (
          <div className="mx-3 mt-2 flex flex-wrap gap-1 text-xs" role="listbox" aria-label="Mention someone" data-testid="mention-suggestions">
            <span className="text-earth-500 self-center">Mention:</span>
            {suggestions.map((a) => (
              <button key={a.id} type="button" role="option" aria-selected="false" className="rounded-full border border-brand-500/50 px-2 py-0.5 hover:bg-brand-500/10" onClick={() => pickMention(a)}>@{a.name}</button>
            ))}
          </div>
        )}
        {picture && (
          <div className="mx-3 mt-2 flex items-start gap-2" data-testid="chat-picture-preview">
            <img src={picture} alt="Picture to send" className="max-h-24 rounded-lg" />
            <button type="button" onClick={() => setPicture(null)} aria-label="Remove the picture" className="text-earth-500 hover:text-earth-800 dark:hover:text-earth-200"><X className="w-4 h-4" /></button>
          </div>
        )}
        <form onSubmit={send} className="flex gap-2 p-3 border-t border-earth-200 dark:border-earth-700">
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif" className="hidden" onChange={pickPicture} data-testid="chat-picture-input" />
          <button type="button" onClick={() => fileRef.current?.click()} className="btn-ghost px-2" aria-label="Add a picture" title="Add a picture" disabled={sending}><ImagePlus className="w-5 h-5" /></button>
          <MakeVideoLink icon kind="team" onError={setError} onLink={(link) => { setDraft((x) => `${x.trim() ? `${x.trimEnd()} ` : ''}Join my video call: ${link}`.slice(0, MAX_BODY)); document.getElementById('admin-chat-input')?.focus() }} />
          <label htmlFor="admin-chat-input" className="sr-only">Message</label>
          <textarea
            id="admin-chat-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value.slice(0, MAX_BODY))}
            onKeyDown={(e) => {
              if ((e.key === 'Tab' || e.key === 'Enter') && !e.shiftKey && suggestions.length > 0) { e.preventDefault(); pickMention(suggestions[0]); return }
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(e) }
              if (e.key === 'Escape' && replyTo) setReplyTo(null)
            }}
            rows={1}
            placeholder={room === 'team' ? 'Message all admins (type @ to mention someone)' : current?.kind === 'self' ? 'Write a note to yourself' : `Message ${current?.name || ''}`}
            className="input flex-1 resize-none"
          />
          <button type="submit" className="btn-primary" disabled={(!draft.trim() && !picture) || sending} aria-label="Send">
            <Send className="w-4 h-4" />
          </button>
        </form>
      </Card>
    </div>
  )
}
