// Text helpers for Admin → Pay (#1277). The admin panel is English only.
export const money = (n) => Number(n || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
export const hoursText = (minutes) => {
  const m = Math.max(0, Math.round(minutes || 0))
  const h = Math.floor(m / 60)
  return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`
}
export const sinceText = (iso, now = Date.now()) => hoursText((now - new Date(iso).getTime()) / 60000)
export const BASIS = { hour: 'an hour', week: 'a week', month: 'a month', year: 'a year' }
export const BASIS_PICK = [['hour', 'Hourly'], ['week', 'Weekly'], ['month', 'Monthly'], ['year', 'Yearly']]
export const rateText = (rate) => (rate ? `${money(rate.amount)} ${BASIS[rate.basis]}` : 'Not set')
export const dayText = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' })
export const timeText = (iso) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
export const dateText = (iso) => new Date(iso).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
