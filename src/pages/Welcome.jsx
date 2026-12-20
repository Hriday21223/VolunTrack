import GradePicker from '@/components/GradePicker.jsx'
import { joinExtras } from '@/lib/joinExtras.js'
import { useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { ArrowRight, CalendarDays, Check, Hash, School } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth.jsx'
import { useData } from '@/hooks/useData.jsx'
import Card from '@/components/Card.jsx'
import { clearWelcomePending, readWelcomePending } from '@/lib/welcome.js'
import { tr } from '@/lib/i18n.js'
import { todayLocal } from '@/utils/date.js'
import { rememberedTenantCode, rememberedAppCode, forgetAppCode } from '@/lib/tenant.js'
import { STARTER_GOALS, starterGoal } from '@/lib/starterGoals.js'
import StarterGoalChips from '@/components/StarterGoalChips.jsx'

// One-time setup after sign-up (#284): a goal so the dashboard ring means
// something on day one, and — for students with a server account — the result
// of the school code they typed at sign-up, which used to be dropped silently.
export default function Welcome() {
  const { user, refreshUser } = useAuth()
  const { goals, saveGoal } = useData()
  const nav = useNavigate()
  // The goal and school steps are for students; a Task Maker who lands here
  // goes to My Tasks.
  useEffect(() => { if (user?.role === 'volunteer') nav('/my-tasks', { replace: true }) }, [user?.role, nav])
  const apiUrl = import.meta.env.VITE_API_URL || '/api'

  // Read once, then clear, so Home() stops sending this tab here — leaving
  // /welcome any way at all (finish, skip, the address bar) ends the step.
  const [pending] = useState(() => readWelcomePending())
  useEffect(() => { clearWelcomePending() }, [])

  const hasServerAccount = Boolean(localStorage.getItem('voluntrack:auth_token'))
  // POST /school/join is student-only; volunteers and local-only accounts
  // have no school to join here.
  const showSchool = user?.role === 'student' && hasServerAccount
  const steps = showSchool ? ['goal', 'school'] : ['goal']
  const [step, setStep] = useState(0)

  // Starter goals (#1447): one tap on a common goal saves it and moves on;
  // only "My own goal" opens the form.
  const [custom, setCustom] = useState(false)
  const [goal, setGoal] = useState({ title: '', targetHours: '25', deadline: '' })
  const [goalErr, setGoalErr] = useState('')

  const [schoolCode, setSchoolCode] = useState(pending?.schoolCode || rememberedAppCode() || rememberedTenantCode() || '')
  // idle | busy | linked | transfer | error
  const [join, setJoin] = useState({ status: 'idle', message: '' })

  // A school that set its grades asks for one (#581).
  const [gradeAsk, setGradeAsk] = useState(null)
  const joinSchool = async (code, extra = null) => {
    const pin = String(code || '').trim()
    if (!pin) return
    setJoin({ status: 'busy', message: '' })
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ pin, ...joinExtras(extra) }),
      })
      const data = await res.json().catch(() => ({}))
      if (data.needsGrade || data.needsStudentId) { setGradeAsk({ pin, grades: data.grades || [], schoolName: data.schoolName, needsGrade: !!data.needsGrade, needsStudentId: !!data.needsStudentId }); setJoin({ status: 'idle', message: '' }); return }
      setGradeAsk(null)
      // 409 means this account is already on that school's roster — the
      // outcome the student wanted, so it reads as success.
      if (res.status === 409) { setJoin({ status: 'linked', message: '', schoolName: data.schoolName || '' }); return }
      if (!res.ok) throw new Error(data.error || tr('Could not join that school.'))
      if (data.pending) { setJoin({ status: 'transfer', message: data.message || '' }); return }
      setJoin({ status: 'linked', message: '', schoolName: data.schoolName || '' })
      forgetAppCode()
      refreshUser()
    } catch (e) {
      setJoin({ status: 'error', message: e.message })
    }
  }

  // Try the sign-up code straight away, so the school step opens on an answer.
  const triedSignupCode = useRef(false)
  useEffect(() => {
    // A one-time app code from the school (#1645) is tried the same way.
    const auto = pending?.schoolCode || rememberedAppCode()
    if (triedSignupCode.current || !showSchool || !auto) return
    triedSignupCode.current = true
    joinSchool(auto)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showSchool])

  if (!user) return <Navigate to="/login" replace />

  const finish = () => nav('/', { replace: true })
  const next = () => (step + 1 < steps.length ? setStep(step + 1) : finish())

  // Don't take the dashboard ring away from a goal that already has it.
  const pickStarter = (id) => {
    const s = STARTER_GOALS.find((g) => g.id === id)
    const g = starterGoal(id, { today: todayLocal(), title: s ? tr(s.title) : '' })
    if (!g) return
    saveGoal({ ...g, primary: !goals.some((x) => x.primary) })
    next()
  }

  const saveAndContinue = (e) => {
    e.preventDefault()
    const hours = Number(goal.targetHours)
    if (!goal.title.trim()) { setGoalErr(tr('Give your goal a name.')); return }
    if (!(hours > 0) || hours > 10000) { setGoalErr(tr('Enter how many hours you are aiming for.')); return }
    saveGoal({
      title: goal.title.trim(),
      targetHours: hours,
      deadline: goal.deadline || null,
      // Don't take the dashboard ring away from a goal that already has it.
      primary: !goals.some((g) => g.primary),
    })
    next()
  }

  const firstName = (user.name || '').split(' ')[0]

  return (
    <div className="min-h-screen grid place-items-center px-4 py-8 page-shell">
      <div className="w-full max-w-lg">
        <div className="flex items-center gap-2.5 justify-center mb-6">
          <img src={`${import.meta.env.BASE_URL}logo-icon.webp`} alt="" className="w-10 h-10 object-contain" />
          <span className="font-display font-bold text-2xl">{tr('VolunTrack')}</span>
        </div>

        <Card padded={false} className="p-7 animate-fade-in-up">
          {steps.length > 1 && (
            <div className="flex items-center gap-2 mb-5" aria-label={tr('Step {n} of {total}', { n: step + 1, total: steps.length })}>
              {steps.map((s, i) => (
                <span key={s} className={`h-1.5 flex-1 rounded-full ${i <= step ? 'bg-brand-500' : 'bg-earth-200 dark:bg-earth-800'}`} />
              ))}
            </div>
          )}

          {steps[step] === 'goal' && (
            <form onSubmit={saveAndContinue} className="space-y-5">
              <div>
                <h1 className="text-2xl font-bold mb-1">{firstName ? tr('Welcome, {name}! What are you working toward?', { name: firstName }) : tr('Welcome! What are you working toward?')}</h1>
                <p className="text-sm text-earth-500 dark:text-earth-400">
                  {tr('Tap one and your dashboard will show how close you are. These are common targets: check the number your school or program asks for, and change it any time in Settings.')}
                </p>
              </div>

              <StarterGoalChips onPick={pickStarter} onCustom={() => { setCustom(true); setGoalErr('') }} customPressed={custom} />

              {custom && (
                <div className="space-y-4 animate-fade-in-up">
                  <div>
                    <label className="label" htmlFor="welcome-goal-title">{tr('Goal name')}</label>
                    <input id="welcome-goal-title" className="input" value={goal.title} onChange={(e) => setGoal({ ...goal, title: e.target.value })} placeholder={tr('e.g. Summer service hours')} autoFocus />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="label" htmlFor="welcome-goal-hours">{tr('Hours')}</label>
                      <input id="welcome-goal-hours" className="input" type="number" min="1" max="10000" step="any" inputMode="decimal" value={goal.targetHours} onChange={(e) => setGoal({ ...goal, targetHours: e.target.value })} />
                    </div>
                    <div>
                      <label className="label" htmlFor="welcome-goal-deadline">{tr('Due by (optional)')}</label>
                      <div className="relative">
                        <CalendarDays className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-earth-400 pointer-events-none" />
                        <input id="welcome-goal-deadline" className="input pl-9" type="date" value={goal.deadline} onChange={(e) => setGoal({ ...goal, deadline: e.target.value })} />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {goalErr && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 dark:text-red-300 px-3 py-2 rounded-lg">{goalErr}</div>}

              <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-between">
                <button type="button" className="btn-ghost" onClick={next}>{tr('Skip for now')}</button>
                {custom && (
                  <button type="submit" className="btn-primary">
                    {tr('Save goal')} <ArrowRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </form>
          )}

          {steps[step] === 'school' && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-bold mb-1">{tr('Link your school')}</h1>
                <p className="text-sm text-earth-500 dark:text-earth-400">
                  {tr('If your school uses VolunTrack, its code lets your coordinator review and approve your hours. No code? Skip this: you can add one later in Settings.')}
                </p>
              </div>

              {join.status === 'linked' ? (
                <div className="flex items-start gap-3 rounded-2xl border border-brand-500/40 bg-brand-500/10 p-4 text-sm">
                  <Check className="w-5 h-5 text-brand-500 shrink-0" />
                  <span>{join.schoolName ? tr("You're linked to {school}. Hours you log will show up for your coordinator to review.", { school: join.schoolName }) : tr("You're linked to your school. Hours you log will show up for your coordinator to review.")}</span>
                </div>
              ) : join.status === 'transfer' ? (
                <div className="flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
                  <School className="w-5 h-5 text-amber-500 shrink-0" />
                  <span>{join.message || tr('Your school has been asked to accept you.')}</span>
                </div>
              ) : (
                gradeAsk ? (
                  <GradePicker grades={gradeAsk.grades} schoolName={gradeAsk.schoolName} needsGrade={gradeAsk.needsGrade} needsStudentId={gradeAsk.needsStudentId} busy={join.status === 'busy'} onPick={(x) => joinSchool(gradeAsk.pin, x)} />
                ) : (
                <form onSubmit={(e) => { e.preventDefault(); joinSchool(schoolCode) }} className="space-y-3">
                  {join.status === 'error' && (
                    <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 dark:text-red-300 px-3 py-2 rounded-lg" role="alert">
                      {pending?.schoolCode && schoolCode === pending.schoolCode
                        ? tr("We couldn't link the code you entered at sign-up: {error} Check it and try again.", { error: join.message })
                        : join.message}
                    </div>
                  )}
                  <div>
                    <label className="label" htmlFor="welcome-school-code">{tr('School code')}</label>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Hash className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-earth-400 pointer-events-none" />
                        <input id="welcome-school-code" className="input pl-9" value={schoolCode} onChange={(e) => setSchoolCode(e.target.value)} placeholder="cisd-12345" autoComplete="off" />
                      </div>
                      <button type="submit" className="btn-secondary" disabled={!schoolCode.trim() || join.status === 'busy'}>
                        {join.status === 'busy' ? tr('Linking…') : tr('Link')}
                      </button>
                    </div>
                  </div>
                </form>
                )
              )}

              <div className="flex justify-end">
                {join.status === 'linked' || join.status === 'transfer' ? (
                  <button type="button" className="btn-primary" onClick={finish}>
                    {tr('Go to my dashboard')} <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button type="button" className="btn-ghost" onClick={finish} disabled={join.status === 'busy'}>
                    {tr('Skip for now')} <ArrowRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
