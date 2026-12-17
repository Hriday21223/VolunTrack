import { useCallback, useEffect, useState } from 'react'
import { MessagesSquare, ArrowLeft, CheckCircle2 } from 'lucide-react'
import Card from '@/components/Card.jsx'
import ChatThread from '@/components/ChatThread.jsx'
import ReactivatePin from '@/components/ReactivatePin.jsx'
import { tr } from '@/lib/i18n.js'
import { chatApi, POLL_MS, timeLabel } from '@/lib/schoolChat.js'
import Skeleton from '@/components/Skeleton.jsx'

// The school's side of Messages with your school (#1174): every student who
// wrote in, newest first, and the conversation with one of them. An inactive
// student can be made active again from here (PIN + school ID number).
export default function StudentChatsCard() {
  const [chats, setChats] = useState(null)
  const [error, setError] = useState(null)
  const [open, setOpen] = useState(null) // { chat, student, messages }
  const [notice, setNotice] = useState(null)

  const loadList = useCallback(async () => {
    try { const d = await chatApi('/school'); setChats(d.chats); setError(null) } catch (e) { setError(e.message) }
  }, [])
  const loadOne = useCallback(async (id) => {
    try { const d = await chatApi(`/school/${encodeURIComponent(id)}`); setOpen(d) } catch (e) { setError(e.message) }
  }, [])

  const openId = open?.chat?.id
  useEffect(() => {
    loadList()
    const t = setInterval(() => {
      if (document.visibilityState !== 'visible') return
      if (openId) loadOne(openId)
      else loadList()
    }, POLL_MS)
    return () => clearInterval(t)
  }, [loadList, loadOne, openId])

  const reply = async (body) => {
    const d = await chatApi(`/school/${encodeURIComponent(openId)}/messages`, { body })
    setOpen((o) => ({ ...o, messages: d.messages, chat: { ...o.chat, status: 'open' } }))
  }
  const close = async () => {
    try { await chatApi(`/school/${encodeURIComponent(openId)}/close`, {}); setOpen(null); loadList() } catch (e) { setError(e.message) }
  }
  const back = () => { setOpen(null); setNotice(null); loadList() }

  return (
    <Card>
      <h3 className="font-semibold mb-1 flex items-center gap-2">
        <MessagesSquare className="w-4 h-4 text-brand-600" aria-hidden="true" />
        {tr('Messages from students')}
      </h3>
      {error && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{error}</p>}

      {open ? (
        <div>
          <div className="flex items-center gap-2 mb-2">
            <button type="button" onClick={back} className="btn-ghost btn-sm" aria-label={tr('Back')}>
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <div className="flex-1 min-w-0">
              <p className="font-medium truncate">{open.student.name}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{open.student.email}</p>
            </div>
            {open.chat.status === 'open' && (
              <button type="button" onClick={close} className="btn-ghost btn-sm">
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> {tr('Mark done')}
              </button>
            )}
          </div>
          {notice && <p className="mb-2 text-sm text-green-700 dark:text-green-400" role="status">{notice}</p>}
          {open.student.inactive && (
            <div className="mb-3 rounded-xl border border-amber-300/50 bg-amber-50 dark:bg-[#2a2213] px-3 py-2 text-sm text-amber-900 dark:text-amber-100">
              <p>{tr('This account is inactive. To make it active again, email them a PIN and ask them for it here.')}</p>
              <ReactivatePin
                key={open.student.id}
                path={`/school/students/${encodeURIComponent(open.student.id)}/reactivate`}
                onDone={() => { setNotice(tr('Done. Their account is active again.')); loadOne(openId) }}
              />
            </div>
          )}
          <ChatThread messages={open.messages} mine="school" onSend={reply} placeholder={tr('Write a reply…')} />
        </div>
      ) : (
        <>
          <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">{tr('Students can write to your school from Help → Message my school. Only your school’s admins see these.')}</p>
          {chats === null && !error && <Skeleton rows={2} />}
          {chats?.length === 0 && <p className="text-sm text-gray-500 dark:text-gray-400">{tr('No messages yet.')}</p>}
          <ul className="divide-y divide-gray-100 dark:divide-white/10">
            {chats?.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => loadOne(c.id)} className="w-full text-left py-2.5 flex items-start gap-2 hover:bg-gray-50 dark:hover:bg-white/5 rounded-lg px-2">
                  {c.unread
                    ? <span className="mt-1.5 w-2 h-2 rounded-full bg-brand-600 shrink-0" aria-label={tr('New')} />
                    : <span className="mt-1.5 w-2 h-2 shrink-0" aria-hidden="true" />}
                  <span className="flex-1 min-w-0">
                    <span className={`block truncate ${c.unread ? 'font-semibold' : ''}`}>
                      {c.student.name}
                      {c.student.inactive && <span className="ml-2 text-xs rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-200 px-2 py-0.5">{tr('Inactive')}</span>}
                      {c.status === 'closed' && <span className="ml-2 text-xs text-gray-500">{tr('Done')}</span>}
                    </span>
                    {c.last && <span className="block text-sm text-gray-600 dark:text-gray-400 truncate">{c.last.sender === 'school' ? `${tr('You')}: ` : ''}{c.last.body}</span>}
                  </span>
                  <span className="text-xs text-gray-500 shrink-0">{timeLabel(c.updatedAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  )
}
