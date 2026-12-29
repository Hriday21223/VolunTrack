import { useMemo } from 'react'
import { Repeat, UserX, Hourglass, Users, Send } from 'lucide-react'
import Card from '@/components/Card.jsx'
import EventChatButton from '@/components/EventChatButton.jsx'
import { buildPeople } from '@/lib/taskPeople.js'
import { todayLocal, fmtDate } from '@/utils/date.js'
import { tr } from '@/lib/i18n.js'

// My Tasks → People (#1796): repeat volunteers, no-shows and waitlists across
// the Task Maker's events, from the task list already loaded (names only, no
// emails). Messaging uses what exists: the event's group messages and the
// task's "Message volunteers" panel.
function PersonRow({ p, onOpen }) {
  return (
    <li className="py-2 border-t border-earth-200 dark:border-white/10 first:border-t-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium">{p.name}</span>
        <span className="text-xs text-earth-500">
          {tr('{n} signed up', { n: p.signedUp })} · {tr('{n} attended', { n: p.attended })}{p.noShows > 0 ? ` · ${tr('{n} no-shows', { n: p.noShows })}` : ''}
        </span>
      </div>
      <div className="mt-1 flex flex-wrap gap-1">
        {p.events.map((e) => (
          <button key={e.id} type="button" onClick={() => onOpen(e.id)} className="text-[0.6875rem] px-2 py-0.5 rounded-full border border-earth-200 dark:border-white/10 hover:border-brand-400">
            {fmtDate(e.date)} · {e.title}{e.noShow ? ` · ${tr('no-show')}` : e.attended ? ` · ${tr('came')}` : ''}
          </button>
        ))}
      </div>
    </li>
  )
}

export default function TaskPeople({ tasks, onOpen, onMessage }) {
  const today = todayLocal()
  const { people, repeat, noShows, waitlist } = useMemo(() => buildPeople(tasks, today), [tasks, today])
  const upcoming = (tasks || []).filter((t) => t.status !== 'cancelled' && String(t.date || '') >= today && !t.is_cohost)
    .sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(0, 10)

  return (
    <div className="space-y-4">
      <p className="text-xs text-earth-500">
        {tr('Built from your events that are still open. Once an event is signed off, its volunteers leave this list to protect their privacy; the totals stay on Stats.')}
      </p>

      <Card>
        <h3 className="font-semibold flex items-center gap-2 mb-2"><Repeat className="w-4 h-4 text-brand-600" /> {tr('Repeat volunteers')}</h3>
        {repeat.length === 0
          ? <p className="text-sm text-earth-500">{tr('Nobody has signed up for two or more of these events yet.')}</p>
          : <ul>{repeat.map((p) => <PersonRow key={p.id} p={p} onOpen={onOpen} />)}</ul>}
      </Card>

      <Card>
        <h3 className="font-semibold flex items-center gap-2 mb-2"><UserX className="w-4 h-4 text-red-500" /> {tr('No-shows')}</h3>
        {noShows.length === 0
          ? <p className="text-sm text-earth-500">{tr('Nobody is marked absent.')}</p>
          : <ul>{noShows.map((p) => <PersonRow key={p.id} p={p} onOpen={onOpen} />)}</ul>}
      </Card>

      <Card>
        <h3 className="font-semibold flex items-center gap-2 mb-2"><Hourglass className="w-4 h-4 text-amber-500" /> {tr('Waitlist')}</h3>
        {waitlist.length === 0
          ? <p className="text-sm text-earth-500">{tr('Nobody is waiting for a spot at an upcoming event.')}</p>
          : (
            <ul className="space-y-3">
              {waitlist.map((w) => (
                <li key={w.id}>
                  <button type="button" onClick={() => onOpen(w.id)} className="font-medium hover:underline text-left">{fmtDate(w.date)} · {w.title}</button>
                  <ol className="mt-1 ml-5 list-decimal text-sm">
                    {w.people.map((p) => <li key={p.id}>{p.name}</li>)}
                  </ol>
                </li>
              ))}
            </ul>
          )}
      </Card>

      <Card>
        <h3 className="font-semibold flex items-center gap-2 mb-2"><Send className="w-4 h-4 text-brand-600" /> {tr('Message your volunteers')}</h3>
        {upcoming.length === 0
          ? <p className="text-sm text-earth-500">{tr('No upcoming events to message about.')}</p>
          : (
            <ul className="space-y-2">
              {upcoming.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm">{fmtDate(t.date)} · {t.title}</span>
                  <span className="flex gap-2">
                    <EventChatButton taskId={t.id} />
                    <button type="button" className="btn-sm btn-ghost" onClick={() => onMessage(t.id)}>{tr('Email update')}</button>
                  </span>
                </li>
              ))}
            </ul>
          )}
      </Card>

      <Card>
        <h3 className="font-semibold flex items-center gap-2 mb-2"><Users className="w-4 h-4 text-brand-600" /> {tr('Everyone')} <span className="text-xs text-earth-500 font-normal">({people.length})</span></h3>
        {people.length === 0
          ? <p className="text-sm text-earth-500">{tr('No sign-ups on your open events yet.')}</p>
          : <ul>{people.map((p) => <PersonRow key={p.id} p={p} onOpen={onOpen} />)}</ul>}
      </Card>
    </div>
  )
}
