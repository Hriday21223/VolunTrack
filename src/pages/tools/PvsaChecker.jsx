import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Award } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { useSeo } from '@/hooks/useSeo.js'
import { PVSA_GROUPS, PVSA_LIFETIME, pvsaLevel } from '@/lib/freeTools.js'
import { toolJsonLd } from '@/lib/toolSeo.js'
import ToolShell from './ToolShell.jsx'

const PATH = '/tools/pvsa-checker'
const TITLE = 'PVSA Checker: Which President’s Volunteer Service Award Level Do You Qualify For?'
const DESCRIPTION = 'Free President’s Volunteer Service Award checker. Enter your age and volunteer hours from the last 12 months to see if you reach Bronze, Silver or Gold, and how many hours to the next level.'

const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1))
const LEVEL_COLOR = { Bronze: 'text-amber-600', Silver: 'text-slate-400', Gold: 'text-yellow-500' }

export default function PvsaChecker() {
  useSeo({ title: TITLE, description: DESCRIPTION, path: PATH, jsonLd: toolJsonLd({ name: 'PVSA Level Checker', description: DESCRIPTION, path: PATH }) })
  const [age, setAge] = useState('15')
  const [hours, setHours] = useState('60')
  const r = useMemo(() => pvsaLevel(age, hours), [age, hours])

  return (
    <ToolShell>
      <section className="pt-4 text-center">
        <p className="text-sm font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">Free tool</p>
        <h1 className="mt-3 text-3xl md:text-4xl font-bold leading-tight">President’s Volunteer Service Award checker</h1>
        <p className="mt-3 text-earth-500 dark:text-earth-400">See which PVSA level your hours reach: Bronze, Silver or Gold. No account needed.</p>
      </section>

      <Card className="mt-8">
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => e.preventDefault()}>
          <label className="block text-sm">
            <span className="font-medium">Your age</span>
            <input className="input mt-1" type="number" inputMode="numeric" min="5" max="120" value={age} onChange={(e) => setAge(e.target.value)} />
          </label>
          <label className="block text-sm">
            <span className="font-medium">Volunteer hours in the last 12 months</span>
            <input className="input mt-1" type="number" inputMode="decimal" min="0" step="0.5" value={hours} onChange={(e) => setHours(e.target.value)} />
          </label>
        </form>

        <div className="mt-6 rounded-xl bg-brand-500/10 border border-brand-500/30 p-4" aria-live="polite">
          {r.status === 'invalid' && <p className="text-sm">Enter your age and your hours.</p>}
          {r.status === 'too-young' && <p className="text-sm">The award starts at age 5. Keep a record of your hours anyway: they still count for your family and school.</p>}
          {r.status === 'ok' && (
            <>
              <p className="text-sm text-earth-500 dark:text-earth-400">{r.group.label}</p>
              {r.level
                ? <p className="mt-1 text-3xl font-bold flex items-center gap-2"><Award className={`w-7 h-7 ${LEVEL_COLOR[r.level]}`} aria-hidden="true" /> {r.level}</p>
                : <p className="mt-1 text-2xl font-bold">Not a level yet</p>}
              {r.next
                ? <p className="mt-1 text-sm">{fmt(r.toNext)} more hours in the same 12 months for {r.next}.</p>
                : <p className="mt-1 text-sm">That’s the top yearly level. Lifetime Achievement is {PVSA_LIFETIME.toLocaleString('en-US')} hours over a lifetime.</p>}
            </>
          )}
        </div>
      </Card>

      <section className="mt-8" aria-labelledby="levels">
        <h2 id="levels" className="text-lg font-semibold">Hours for each level (in 12 months)</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-earth-500 dark:text-earth-400">
                <th className="py-2 pr-3 font-medium">Age group</th>
                <th className="py-2 pr-3 font-medium">Bronze</th>
                <th className="py-2 pr-3 font-medium">Silver</th>
                <th className="py-2 font-medium">Gold</th>
              </tr>
            </thead>
            <tbody>
              {PVSA_GROUPS.map((g, i) => {
                const next = (name) => {
                  const order = ['Bronze', 'Silver', 'Gold']
                  const k = order.indexOf(name)
                  return k < 2 ? `${g.levels[name]}–${g.levels[order[k + 1]] - 1}` : `${g.levels[name]}+`
                }
                return (
                  <tr key={g.id} className={i % 2 ? '' : 'bg-earth-100/50 dark:bg-white/5'}>
                    <td className="py-2 px-2">{g.label}</td>
                    <td className="py-2 pr-3">{next('Bronze')}</td>
                    <td className="py-2 pr-3">{next('Silver')}</td>
                    <td className="py-2 pr-3">{next('Gold')}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-sm text-earth-500 dark:text-earth-400">Lifetime Achievement: {PVSA_LIFETIME.toLocaleString('en-US')} or more hours over a lifetime. There are also family and group awards.</p>
      </section>

      <section className="mt-8 text-sm text-earth-500 dark:text-earth-400 space-y-3">
        <h2 className="text-lg font-semibold text-earth-900 dark:text-earth-100">Before you apply</h2>
        <p>In 2025 the program paused new award orders. Check the official site, presidentialserviceawards.gov, or ask your school or club whether it is certifying awards this year. Awards go through a certifying organization, which picks the 12 months that count and may ask for proof of your hours.</p>
        <p>Paid work and court-ordered service generally don’t count. Your certifying organization has the final say. This checker is a guide, not an official result, and VolunTrack isn’t affiliated with the award program.</p>
        <p>
          More in our guide to the <Link to="/guides/presidents-volunteer-service-award" className="text-brand-600 dark:text-brand-400 hover:underline">President’s Volunteer Service Award</Link>, or work out your weekly pace with the <Link to="/tools/volunteer-hours-calculator" className="text-brand-600 dark:text-brand-400 hover:underline">volunteer hours calculator</Link>.
        </p>
      </section>

      <Card className="mt-8 text-center">
        <h2 className="text-xl font-bold">Have your hours ready when it’s time to certify</h2>
        <p className="mt-2 text-sm text-earth-500 dark:text-earth-400">VolunTrack is a free volunteer hour tracker. Log every shift with the place and a supervisor who can confirm it, then total any 12 months in a report.</p>
        <div className="mt-4 flex flex-wrap justify-center gap-3">
          <Link to="/register/student" className="btn-primary inline-flex">Track my hours free <ArrowRight className="w-4 h-4" /></Link>
          <Link to="/demo" className="btn-ghost inline-flex">Try the demo first</Link>
        </div>
      </Card>
    </ToolShell>
  )
}
