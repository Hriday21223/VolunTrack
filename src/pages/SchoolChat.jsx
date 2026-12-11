import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Loader2, MessageSquare, AlertTriangle, ArrowLeft } from 'lucide-react'
import AppLayout from '@/components/AppLayout.jsx'
import { useAuth } from '@/hooks/useAuth.jsx'
import Card from '@/components/Card.jsx'
import ChatThread from '@/components/ChatThread.jsx'
import { tr } from '@/lib/i18n.js'
import { useSeo } from '@/hooks/useSeo.js'
import { chatApi, POLL_MS } from '@/lib/schoolChat.js'

// /school-chat (#1174): a student's messages with their school. Signed in, or
// an inactive student holding the chat token the sign-in page handed out.
export default function SchoolChat() {
  useSeo({ title: tr('Messages with your school'), path: '/school-chat' })
  const [state, setState] = useState({ status: 'loading' })
  const { user } = useAuth()
  const navigate = useNavigate()
  // Back to wherever they came from (Help, the Help button, sign-in), or home
  // when the chat was opened straight from a link.
  const goBack = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/'))

  const load = useCallback(async () => {
    try {
      const d = await chatApi('/mine')
      setState({ status: 'ready', ...d })
    } catch (e) {
      setState((s) => (s.status === 'ready' ? s : { status: 'error', code: e.status, error: e.message }))
    }
  }, [])

  useEffect(() => {
    load()
    const id = setInterval(() => { if (document.visibilityState === 'visible') load() }, POLL_MS)
    return () => clearInterval(id)
  }, [load])

  const send = async (body) => {
    const d = await chatApi('/mine/messages', { body })
    setState((s) => ({ ...s, messages: d.messages, chat: s.chat || { id: d.chatId, status: 'open' } }))
  }

  const body = (
    <>
      {state.status === 'loading' && <Loader2 className="w-6 h-6 animate-spin text-brand-600 mt-6" aria-label={tr('Loading…')} />}

      {state.status === 'error' && (
        <Card>
          <p className="text-sm">{state.code === 401 ? tr('Sign in to message your school.') : state.error}</p>
          <Link to="/login" className="btn-primary mt-3 inline-flex">{tr('Sign in')}</Link>
        </Card>
      )}

      {state.status === 'ready' && (
        <Card>
          {state.inactive && (
            <div className="mb-3 rounded-xl border border-amber-300/50 bg-amber-50 dark:bg-[#2a2213] px-3 py-2 text-sm text-amber-900 dark:text-amber-100 flex gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{tr('Your account is inactive. Ask your school to make it active again: they’ll email you a PIN, and you tell them the PIN and your school ID number.')}</span>
            </div>
          )}
          <ChatThread
            messages={state.messages || []}
            mine="student"
            onSend={send}
            placeholder={tr('Write to your school…')}
          />
          <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">{tr('Your school’s admins can read and answer this. Messages are kept for one year.')}</p>
        </Card>
      )}
    </>
  )

  // Signed in: the usual app page, with the side menu and a Back button.
  if (user) {
    return (
      <AppLayout title={tr('Messages with your school')} subtitle={state.status === 'ready' ? state.schoolName : undefined}>
        <div className="max-w-2xl">
          <button type="button" onClick={goBack} className="btn-ghost btn-sm mb-3 inline-flex items-center gap-1.5">
            <ArrowLeft className="w-4 h-4" aria-hidden="true" /> {tr('Back')}
          </button>
          {body}
        </div>
      </AppLayout>
    )
  }

  // An inactive student with only the chat token can't open the app, so the
  // way back is the sign-in page.
  return (
    <div className="max-w-2xl mx-auto px-4 py-8">
      <Link to="/login" className="btn-ghost btn-sm mb-3 inline-flex items-center gap-1.5">
        <ArrowLeft className="w-4 h-4" aria-hidden="true" /> {tr('Back to sign in')}
      </Link>
      <h1 className="text-2xl font-bold mb-1 flex items-center gap-2">
        <MessageSquare className="w-6 h-6 text-brand-600" aria-hidden="true" />
        {tr('Messages with your school')}
      </h1>
      {state.status === 'ready' && <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">{state.schoolName}</p>}
      {body}
    </div>
  )
}
