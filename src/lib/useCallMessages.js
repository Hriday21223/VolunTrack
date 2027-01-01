import { useCallback, useEffect, useRef, useState } from 'react'
import { pack, unpack } from '@/lib/callMessages.js'

const TOPIC = 'vt'
const SHOW_MS = 4000
const KEEP = 200

/** Chat, reactions and raised hands in a joined call (src/lib/callMessages.js). */
export function useCallMessages(room, { RoomEvent }) {
  const [chat, setChat] = useState([]) // { id, name, mine, text }
  const [reactions, setReactions] = useState([]) // { id, identity, emoji }
  const [hands, setHands] = useState([]) // identities, first up first
  const count = useRef(0)
  const handUp = useRef(false)
  const timers = useRef(new Set())

  const take = useCallback((m, from, mine) => {
    const id = ++count.current
    if (m.t === 'chat') setChat((l) => [...l, { id, name: from.name, mine, text: m.text }].slice(-KEEP))
    else if (m.t === 'hand') setHands((l) => (m.up ? (l.includes(from.identity) ? l : [...l, from.identity]) : l.filter((x) => x !== from.identity)))
    else if (m.t === 'react') {
      setReactions((l) => [...l, { id, identity: from.identity, emoji: m.emoji }].slice(-20))
      const t = setTimeout(() => { timers.current.delete(t); setReactions((l) => l.filter((r) => r.id !== id)) }, SHOW_MS)
      timers.current.add(t)
    }
  }, [])
  const post = useCallback((m, to) => room.localParticipant.publishData(pack(m), { reliable: true, topic: TOPIC, ...(to ? { destinationIdentities: [to] } : {}) }), [room])

  useEffect(() => {
    const got = (bytes, from, _kind, topic) => {
      const m = from && topic === TOPIC ? unpack(bytes) : null
      if (!m) return
      if (m.t === 'hi') { if (handUp.current) post({ t: 'hand', up: true }, from.identity).catch(() => {}) } else take(m, from, false)
    }
    const gone = (p) => setHands((l) => l.filter((x) => x !== p.identity))
    room.on(RoomEvent.DataReceived, got)
    room.on(RoomEvent.ParticipantDisconnected, gone)
    post({ t: 'hi' }).catch(() => {})
    const waiting = timers.current
    return () => {
      room.off(RoomEvent.DataReceived, got)
      room.off(RoomEvent.ParticipantDisconnected, gone)
      for (const t of waiting) clearTimeout(t)
    }
  }, [room, RoomEvent, post, take])

  // Sends it, then shows it here too (LiveKit doesn't echo your own).
  const send = useCallback(async (m) => {
    await post(m)
    if (m.t === 'hand') handUp.current = m.up
    take(m, room.localParticipant, true)
  }, [post, take, room])
  return { chat, reactions, hands, send }
}
