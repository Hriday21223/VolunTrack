import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowRight, Calendar, Globe, MapPin, Users, HeartHandshake, Loader2 } from 'lucide-react'
import Card from '@/components/Card.jsx'
import Footer from '@/components/Footer.jsx'
import PublicHeader from '@/components/PublicHeader.jsx'
import { useAuth } from '@/hooks/useAuth.jsx'
import { useSeo } from '@/hooks/useSeo.js'
import { tr } from '@/lib/i18n.js'
import { fmtClock, fmtDate } from '@/utils/date.js'
import { cleanInviteCode, rememberInvite } from '@/lib/invite.js'
import { cleanTaskId, rememberVolunteerWith, volunteerWithPath } from '@/lib/volunteerWith.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

// /with/:code/:taskId (#1445): a friend's "Volunteer with me" link. Shows
// their first name and the task (only what the public opportunities list
// shows), keeps the link on this device, and sends the visitor to sign up for
// that task: straight there when signed in, else through sign-in or a new
// account. When the friend isn't going any more, or it has ended, it offers
// the rest of the list instead.
export default function VolunteerWith() {
  const params = useParams()
  const code = cleanInviteCode(params.code)
  const taskId = cleanTaskId(params.taskId)
  const { user } = useAuth()
  const [data, setData] = useState(null) // { firstName, task } | { firstName: '', task: null }
  const [loading, setLoading] = useState(Boolean(code && taskId))

  const name = data?.firstName || ''
  const task = data?.task || null
  useSeo({
    title: name && task ? tr('Volunteer with {name}: {title}', { name, title: task.title }) : tr('Volunteer with a friend'),
    description: tr('Your friend is volunteering and invited you to come along. Sign up free on VolunTrack.'),
    path: `/with/${code}/${taskId}`,
  })

  useEffect(() => {
    if (!code || !taskId) return
    rememberInvite(code)
    let cancelled = false
    fetch(`${apiUrl}/invites/${encodeURIComponent(code)}/task/${encodeURIComponent(taskId)}`)
      .then((r) => (r.ok ? r.json() : {}))
      .then((d) => {
        if (cancelled) return
        setData({ firstName: d.firstName || '', task: d.task || null })
        if (d.task) rememberVolunteerWith({ code, taskId, name: d.firstName || '', title: d.task.title })
      })
      .catch(() => !cancelled && setData({ firstName: '', task: null }))
      .finally(() => !cancelled && setLoading(false))
    return () => { cancelled = true }
  }, [code, taskId])

  const signUpPath = volunteerWithPath(code, taskId)
  const isStudent = user?.role === 'student'

  return (
    <div className="min-h-screen page-shell flex flex-col">
      <PublicHeader />
      <main id="main" className="flex-1 max-w-xl w-full mx-auto px-4 pb-16">
        <Card className="py-8 px-6">
          <div className="mx-auto mb-4 w-12 h-12 rounded-2xl bg-brand-500/15 grid place-items-center">
            <HeartHandshake className="w-6 h-6 text-brand-500" aria-hidden="true" />
          </div>
          {loading ? (
            <p className="flex items-center justify-center gap-2 text-earth-500"><Loader2 className="w-4 h-4 animate-spin" /> {tr('Loading…')}</p>
          ) : task ? (
            <>
              <h1 className="text-2xl md:text-3xl font-bold text-center">
                {name ? tr('Volunteer with {name}', { name }) : tr('Volunteer with a friend')}
              </h1>
              <p className="mt-2 text-center text-earth-500 dark:text-earth-400">
                {name ? tr('{name} is going and invited you to come along.', { name }) : tr('Your friend is going and invited you to come along.')}
              </p>
              <div className="mt-6 rounded-2xl border border-earth-200 dark:border-white/10 p-4">
                <h2 className="font-display font-semibold text-lg">{task.title}</h2>
                {task.organizer && <p className="text-sm text-earth-500 mt-0.5">{tr('Posted by')}{' '}{task.organizer}</p>}
                {task.category && <span className="chip mt-2">{tr(task.category)}</span>}
                {task.description && <p className="text-sm text-earth-600 dark:text-earth-300 mt-2 whitespace-pre-line">{task.description}</p>}
                <ul className="mt-3 space-y-1.5 text-sm">
                  <li className="flex items-center gap-2"><Calendar className="w-4 h-4 text-brand-500" aria-hidden="true" /> {fmtDate(task.date)}{task.time ? ` · ${fmtClock(task.time)}` : ''}</li>
                  <li className="flex items-center gap-2">
                    {task.isOnline
                      ? <><Globe className="w-4 h-4 text-brand-500" aria-hidden="true" /> {tr('Online')}</>
                      : <><MapPin className="w-4 h-4 text-brand-500" aria-hidden="true" /> {task.location}</>}
                  </li>
                  <li className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-brand-500" aria-hidden="true" />
                    {task.spotsLeft > 0 ? tr('{n} spots left', { n: task.spotsLeft }) : tr('Full right now: you can join the waitlist')}
                  </li>
                </ul>
              </div>
              {user ? (
                isStudent ? (
                  <div className="mt-6 text-center">
                    <Link to={signUpPath} className="btn-primary">
                      {name ? tr('Sign up with {name}', { name }) : tr('Sign up')} <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>
                ) : (
                  <p className="mt-6 text-center text-sm text-earth-500">{tr('Volunteer sign-ups are for student accounts.')}</p>
                )
              ) : (
                <div className="mt-6 flex flex-col sm:flex-row justify-center gap-3">
                  <Link to={`/register?invite=${code}`} className="btn-primary">
                    {tr('Create my free account')} <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link
                    to="/login"
                    state={{ from: { pathname: '/opportunities', search: `?task=${encodeURIComponent(taskId)}&with=${encodeURIComponent(code)}` } }}
                    className="btn-ghost"
                  >
                    {tr('I have an account: sign in')}
                  </Link>
                </div>
              )}
              {!user && (
                <p className="mt-4 text-xs text-center text-earth-500">{tr("It's free. After you make your account, we'll bring you back to this event.")}</p>
              )}
            </>
          ) : (
            <div className="text-center">
              <h1 className="text-2xl md:text-3xl font-bold">{tr('This event is no longer open')}</h1>
              <p className="mt-2 text-earth-500 dark:text-earth-400">
                {tr("The link may be old, or your friend isn't going any more. There are more ways to help near you.")}
              </p>
              <Link to="/volunteer-opportunities" className="btn-primary mt-6">
                {tr('See volunteer opportunities')} <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          )}
        </Card>
      </main>
      <Footer />
    </div>
  )
}
