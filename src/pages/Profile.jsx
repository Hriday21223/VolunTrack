import { useRef, useState, useEffect, lazy, Suspense } from 'react'
import { Camera, Save, School, GraduationCap, User as UserIcon, Mail, Hash, Lock, Copy, Check } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth.jsx'
import { roleLabel } from '@/lib/roleLabels.js'
import { SCHOOL_GRADES, gradeKey, gradeOptionLabel } from '@policy'
import { useData } from '@/hooks/useData.jsx'
import AppLayout from '@/components/AppLayout.jsx'
import Card from '@/components/Card.jsx'
import Toast from '@/components/Toast.jsx'
import { fmtHours } from '@/utils/date.js'
import { useMyRequirements } from '@/lib/requirements.js'
import { countedLogs } from '@/lib/achievements.js'
import { tr } from '@/lib/i18n.js'
import { makeAvatar } from '@/lib/compressImage.js'
import { usePullRefresh } from '@/lib/pullRefresh.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
// Loaded on its own so its icons don't grow the main bundle past the 2 MB precache limit.
const PresetAvatars = lazy(() => import('@/components/PresetAvatars.jsx'))

// Shown under the name for accounts that don't have a school/grade of their own.
const ROLE_LABEL = {
  school: tr('School account'),
  school_staff: tr('School co-admin'),
  org: tr('Organization account'),
  parent: tr('Parent account'),
}

export default function Profile() {
  const { user, updateProfile, refreshUser } = useAuth()
  // Pull to refresh in the apps (#1822) reloads the account.
  const pulls = usePullRefresh(() => (localStorage.getItem('voluntrack:auth_token') ? refreshUser() : null))
  const { logs } = useData()
  const fileRef = useRef(null)
  const [form, setForm] = useState({
    name: user?.name || '',
    email: user?.username || user?.email || '',
    school: user?.school || '',
    grade: user?.grade || '',
    studentIdNumber: user?.studentIdNumber || '',
    avatar: user?.avatar || '',
  })
  const [toast, setToast] = useState(false)
  const [toastMsg, setToastMsg] = useState('Profile saved')
  const [error, setError] = useState('')
  // Billing account code, for the institution roles that have one. Read-only
  // and issued once — see the account_code immutability trigger in server/db.js.
  const [accountCode, setAccountCode] = useState(null)
  const [copied, setCopied] = useState(false)
  const isBilledAccount = ['school', 'school_staff', 'org'].includes(user?.role)
  // Grade, student ID and "School / Organization" only mean something for
  // someone who logs their own hours. An institution or a parent account has
  // none of them, so the fields are hidden rather than sitting there empty and
  // confusing — a school being asked which school it belongs to, and so on.
  const isVolunteerProfile = !['school', 'school_staff', 'org', 'parent'].includes(user?.role)
  // A student who joined a school is filed under that school, whatever the
  // free-text School field below says — show the school they actually belong to.
  const { schoolName: linkedSchoolName, policy: myPolicy } = useMyRequirements()
  // The school the account has joined (the same name the side menu shows);
  // the requirements answer can be slow or missing, so it isn't enough alone.
  const joinedSchool = linkedSchoolName || user?.schoolName || ''
  // A student's grade is a fact a school files them under — and it decides
  // which per-grade hour requirement applies (server/requirements.js), which
  // only works if everyone picks from the same list rather than typing prose.
  const isStudent = user?.role === 'student'

  useEffect(() => {
    if (!isBilledAccount) return
    const token = localStorage.getItem('voluntrack:auth_token')
    if (!token) return
    let cancelled = false
    fetch(`${apiUrl}/invoices/mine`, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { if (!cancelled && data?.accountCode) setAccountCode(data.accountCode) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [isBilledAccount, pulls])

  const copyAccountCode = async () => {
    try {
      await navigator.clipboard.writeText(accountCode)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch { /* clipboard blocked — the code is selectable on screen anyway */ }
  }

  const onChange = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  // A picked picture is shrunk to a small square here and saved at once
  // (#1657): on this device, and on the account so it stays after the app
  // reloads the account and shows on the website too.
  const [avatarBusy, setAvatarBusy] = useState(false)
  const [avatarError, setAvatarError] = useState('')
  const saveAvatar = async (avatar) => {
    setAvatarError('')
    const token = localStorage.getItem('voluntrack:auth_token')
    if (token) {
      try {
        const res = await fetch(`${apiUrl}/auth/profile`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ avatar }),
        })
        if (!res.ok) {
          const data = await res.json().catch(() => ({}))
          setAvatarError(data.error || tr('Could not save your picture. Try again.'))
          return false
        }
      } catch {
        setAvatarError(tr('Could not save your picture. Check your connection and try again.'))
        return false
      }
    }
    setForm((f) => ({ ...f, avatar }))
    updateProfile({ avatar })
    if (token) await refreshUser()
    setToastMsg(avatar ? tr('Picture saved') : tr('Picture removed'))
    setToast(true)
    return true
  }

  const onPickAvatar = async (file) => {
    if (!file) return
    setAvatarError('')
    setAvatarBusy(true)
    try {
      const avatar = await makeAvatar(file)
      if (!avatar) { setAvatarError(tr('That picture could not be used. Try a different one.')); return }
      await saveAvatar(avatar)
    } finally {
      setAvatarBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const onSave = async (e) => {
    e.preventDefault()
    setError('')
    if (!form.name.trim()) { setError(tr('Please enter your name.')); return }
    updateProfile({
      name: form.name.trim(),
      school: isVolunteerProfile ? form.school.trim() : '',
      grade: isVolunteerProfile ? form.grade.trim() : '',
      studentIdNumber: isVolunteerProfile ? form.studentIdNumber.trim() : '',
    })
    // Server-backed accounts also need the durable fields written through —
    // updateProfile() above only touches the local cache. The picture is saved
    // when it's picked; school has its own linking flow.
    const token = localStorage.getItem('voluntrack:auth_token')
    if (token) {
      try {
        const res = await fetch(`${apiUrl}/auth/profile`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            name: form.name.trim(),
            ...(isVolunteerProfile
              ? { grade: form.grade.trim(), studentIdNumber: form.studentIdNumber.trim() }
              : {}),
          }),
        })
        if (res.ok) await refreshUser()
      } catch {
        // best-effort — the local save above already went through
      }
    }
    setToastMsg(tr('Profile saved'))
    setToast(true)
  }

  const total = countedLogs(logs).reduce((s, l) => s + (Number(l.hours) || 0), 0)
  const sessions = logs.length

  return (
    <AppLayout title={tr('Profile')} subtitle={tr('Manage your info and how you appear in VolunTrack.')}>
      <div className="grid lg:grid-cols-3 gap-5">
        <Card className="lg:col-span-1 text-center">
          <div className="relative inline-block">
            <div className="w-28 h-28 rounded-full bg-gradient-to-br from-brand-400 to-brand-600 grid place-items-center text-white text-4xl font-bold shadow-soft overflow-hidden">
              {form.avatar ? <img src={form.avatar} alt="" className="w-full h-full object-cover" /> : (form.name?.[0]?.toUpperCase() || 'V')}
            </div>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="absolute -bottom-1 -right-1 w-9 h-9 rounded-full bg-white dark:bg-[#14201a] border border-earth-200 dark:border-[#243529] grid place-items-center text-brand-700 dark:text-brand-300 shadow-card"
              aria-label={tr('Change avatar')}
            >
              <Camera className="w-4 h-4" />
            </button>
            <input
              ref={fileRef} type="file" accept="image/*" className="hidden"
              onChange={(e) => onPickAvatar(e.target.files?.[0])}
            />
          </div>
          <p className="mt-2 text-xs text-earth-500 dark:text-earth-400">
            {isStudent ? tr('Only you, your school and your linked parents can see your picture.') : tr('Only you can see your picture.')}
          </p>
          <Suspense fallback={null}><PresetAvatars
            disabled={avatarBusy}
            onPick={async (avatar) => {
              if (!avatar) { setAvatarError(tr('That picture could not be used. Try a different one.')); return }
              setAvatarBusy(true)
              try { await saveAvatar(avatar) } finally { setAvatarBusy(false) }
            }}
          /></Suspense>
          {avatarBusy && <div className="mt-2 text-xs text-earth-500 dark:text-earth-400">{tr('Saving your picture…')}</div>}
          {avatarError && <div role="alert" className="mt-2 text-xs text-red-600 dark:text-red-300">{avatarError}</div>}
          {form.avatar && !avatarBusy && (
            <button type="button" onClick={() => saveAvatar('')} className="mt-2 block mx-auto text-xs text-earth-500 dark:text-earth-400 underline">
              {tr('Remove picture')}
            </button>
          )}
          <div className="mt-3 font-display font-semibold text-lg">{form.name || tr('Volunteer')}</div>
          {isVolunteerProfile ? (
            <>
              <div className="text-sm text-earth-500 dark:text-earth-400">{joinedSchool || form.school || (isStudent ? tr('No school set') : roleLabel(user?.role))}</div>
              <div className="text-xs text-earth-500 dark:text-earth-400">{form.grade}</div>
            </>
          ) : (
            <div className="text-sm text-earth-500 dark:text-earth-400">{ROLE_LABEL[user?.role]}</div>
          )}
        </Card>

        <Card className="lg:col-span-2">
          <h3 className="font-display font-semibold mb-3">{tr('Account')}</h3>
          <form onSubmit={onSave} className="grid sm:grid-cols-2 gap-4">
            <Field icon={UserIcon}      label={tr('Full name')} value={form.name}  onChange={onChange('name')} required />
            <Field icon={Mail}          label="Email"     value={form.email} onChange={onChange('email')} disabled />
            {isVolunteerProfile && (
              <>
                {joinedSchool ? (
                  <Field icon={School} label={tr('School')} value={joinedSchool} readOnly disabled />
                ) : (
                  <Field icon={School}        label={tr('School / Organization')} value={form.school} onChange={onChange('school')} />
                )}
                {isStudent ? (
                  <GradeField value={form.grade} onChange={onChange('grade')} grades={myPolicy?.goals?.grades} />
                ) : (
                  <Field icon={GraduationCap} label={tr('Role')} value={form.grade} onChange={onChange('grade')} placeholder={tr('Volunteer lead')} />
                )}
                {isStudent && (
                  <Field icon={Hash}          label={tr('Student ID number')}    value={form.studentIdNumber} onChange={onChange('studentIdNumber')} placeholder={tr('For school verification forms')} />
                )}
              </>
            )}
            {accountCode && (
              <div className="sm:col-span-2">
                <label className="label flex items-center gap-1.5"><Lock className="w-4 h-4" />{' '}{tr('Customer ID')}</label>
                <div className="flex items-center gap-2">
                  <input className="input font-mono flex-1" value={accountCode} readOnly disabled />
                  <button type="button" onClick={copyAccountCode} className="btn-ghost btn-sm shrink-0" title={tr('Copy customer ID')}>
                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-xs text-earth-500 mt-1">
                  {tr("Issued once and permanent — it can't be changed or removed. Quote it on payments and when you contact us.")}
                </p>
              </div>
            )}
            {error && <div className="sm:col-span-2 text-sm text-red-600 bg-red-50 dark:bg-red-900/20 dark:text-red-300 px-3 py-2 rounded-lg">{error}</div>}
            <div className="sm:col-span-2">
              <button className="btn-primary" type="submit">
                <Save className="w-4 h-4" />{' '}{tr('Save changes')}
              </button>
            </div>
          </form>
        </Card>

        <Card className="lg:col-span-3">
          <h3 className="font-display font-semibold mb-3">{tr('Your stats at a glance')}</h3>
          <div className="grid sm:grid-cols-3 gap-3">
            {/* Only students log their own hours. */}
            {isStudent && <Stat label={tr('Total hours')} value={fmtHours(total)} />}
            {isStudent && <Stat label={tr('Sessions')}    value={sessions} />}
            <Stat label={tr('Member since')} value={new Date(user?.createdAt || Date.now()).getFullYear()} />
          </div>
        </Card>
      </div>

      <Toast open={toast} onClose={() => setToast(false)}>{toastMsg}</Toast>
    </AppLayout>
  )
}

function Field({ icon: Icon, label, ...rest }) {
  return (
    <div>
      <label className="label flex items-center gap-1.5">{Icon && <Icon className="w-4 h-4" />}{label}</label>
      <input className="input" {...rest} />
    </div>
  )
}

function GradeField({ value, onChange, grades }) {
  // A grade stored before this was a picker ("11th grade", "Junior") resolves
  // onto the matching option rather than needing one of its own. A school that
  // set its grades (#581) offers only those.
  const options = grades?.length ? grades : SCHOOL_GRADES
  const current = gradeKey(value)
  const selected = options.includes(current) ? current : ''
  return (
    <div>
      <label className="label flex items-center gap-1.5" htmlFor="profile-grade">
        <GraduationCap className="w-4 h-4" />{' '}{tr('Grade')}
      </label>
      <select id="profile-grade" className="input" value={selected} onChange={onChange}>
        <option value="">{tr('Select your grade')}</option>
        {options.map((g) => (
          <option key={g} value={g}>{gradeOptionLabel(g)}</option>
        ))}
      </select>
      <p className="text-xs text-earth-400 mt-1">{tr('Your school sees this on its roster, and uses it to set your hour requirement.')}</p>
    </div>
  )
}

function Stat({ label, value }) {
  return (
    <div className="rounded-xl bg-earth-50 dark:bg-[#0f1a14] p-3">
      <div className="text-xs text-earth-500 dark:text-earth-400">{label}</div>
      <div className="font-bold text-xl mt-0.5">{value}</div>
    </div>
  )
}
