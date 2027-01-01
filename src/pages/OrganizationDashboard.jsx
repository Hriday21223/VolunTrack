import { useState, useEffect, useCallback, useRef } from 'react'
import { useNavigate, useParams, useLocation } from 'react-router-dom'
import { orgTabFromPath, orgPathFor, ORG_TABS } from '@/lib/dashboardTabs.js'
import { useSlideDirection } from '@/hooks/useMotion.js'
import TabLink from '@/components/TabLink.jsx'
import SlidingHighlight from '@/components/SlidingHighlight.jsx'
import GrowIn from '@/components/GrowIn.jsx'
import { Building2, UserPlus, School, Users, Receipt, Download, Eye, ClipboardList, UserCog, Megaphone, Handshake, CalendarDays, ClipboardCheck, CheckCircle2, Hourglass } from 'lucide-react'
import { OrgPlanCard, OrgCalendar, OrgRoster, OrgProfileCard, OrgTeamPermissions } from '@/components/OrgDistrictTools.jsx'
import { LimitedAccessNotice, OrgLoginsCard } from '@/components/LimitedAccess.jsx'
import { userLimitedKind } from '@/lib/limitedAccess.js'
import FeatureSwitchesCard from '@/components/FeatureSwitchesCard.jsx'
import OrgPartners from '@/components/OrgPartners.jsx'
import OwnStorageCard from '@/components/OwnStorageCard.jsx'
import HandoverForm from '@/components/HandoverForm.jsx'
import BookCallCard from '@/components/BookCallCard.jsx'
import OrgAnnouncementsCard from '@/components/OrgAnnouncementsCard.jsx'
import { OrgStudentUsernameCard } from '@/components/StudentUsername.jsx'
import ImpactReportCard from '@/components/ImpactReportCard.jsx'
import SchoolVsSchoolCard from '@/components/SchoolVsSchoolCard.jsx'
import { HANDOVER_ENDPOINTS } from '@/lib/handover.js'
import AppLayout from '@/components/AppLayout.jsx'
import Card from '@/components/Card.jsx'
import Toast from '@/components/Toast.jsx'
import SpotlightTour from '@/components/SpotlightTour.jsx'
import { useAuth } from '@/hooks/useAuth.jsx'
import HoursReportPanel from '@/components/HoursReportPanel.jsx'
import YearEndPacketCard from '@/components/YearEndPacketCard.jsx'
import ImpactMapCard from '@/components/ImpactMapCard.jsx'
import { generateInvoicePDF, poLabel } from '@/lib/export.js'
import { PayByCardButton, CardPaymentReturn, CardPaymentNote } from '@/components/PayByCard.jsx'
import PdfPreview from '@/components/PdfPreview.jsx'
import PaymentDetails from '@/components/PaymentDetails.jsx'
import HowPaymentWorks from '@/components/HowPaymentWorks.jsx'
import CouponCard from '@/components/CouponCard.jsx'
import PayAheadCard, { PayAheadLine } from '@/components/PayAheadCard.jsx'
import RenewalCard from '@/components/RenewalCard.jsx'
import { PaidClaimLine, PayTogetherCard } from '@/components/InvoicePaidClaim.jsx'
import ReferralCard from '@/components/ReferralCard.jsx'
import OrgRequirements from '@/components/OrgRequirements.jsx'
import AnnouncementBanner from '@/components/AnnouncementBanner.jsx'
import PendingLimitedNotice from '@/components/PendingLimitedNotice.jsx'
import CompareSchoolsCard from '@/components/CompareSchoolsCard.jsx'
import { fmtDate } from '@/utils/date.js'
import { tr } from '@/lib/i18n.js'

import EmbedWidgetCard from '@/components/EmbedWidgetCard.jsx'
import OnboardingChecklist from '@/components/OnboardingChecklist.jsx'
const apiUrl = import.meta.env.VITE_API_URL || '/api'

const TAB_TITLES = {
  schools: tr('Your schools'),
  hours: tr('Hour reports'),
  requirements: tr('Requirements'),
  partners: tr('Partner organizations'),
  announcements: tr('Announcements'),
  invites: tr('Pending invites'),
  calendar: tr('District calendar'),
  roster: tr('Sign-ups and check-ins'),
  billing: tr('Billing'),
  profile: tr('District profile'),
}

const ORG_TOUR_STEPS = [
  { selector: '[data-tour="org-schools-tab"]', title: tr('Your schools'), description: tr('Every school you’ve added, with their students and how many hours are approved or still waiting.') },
  { selector: '[data-tour="org-billing-tab"]', title: tr('Billing'), description: tr('Your plan, price and invoices: open one to see it before you pay, or download it.') },
  { selector: '[data-tour="org-add-school"]', title: tr('Add a school'), description: tr('Add a school and they get an email invite to set their own password and school code.') },
  { selector: '[data-tour="org-invites-tab"]', title: tr('Invites'), description: tr('Track invites you’ve sent — pending, set up, or expired.') },
  { selector: '[data-tour="org-partners-tab"]', title: tr('Partners'), description: tr('Your partner nonprofits: send them a link to confirm students\' hours, see the hours each one received, and put your events on your website.') },
  { selector: '[data-tour="nav-whats-new"], [data-tour="nav-more"]', title: tr("What's new"), description: tr('New features show up here, with a dot when there is something you haven\'t seen.') },
]

// Minimal by design: an organization's dashboard only adds schools and shows
// its own school list — day-to-day management (students, PDFs, co-admins,
// payment) stays entirely on each school's own dashboard (SchoolDashboard.jsx).
export default function OrganizationDashboard() {
  const { user } = useAuth()
  // The tab lives in the address (#579): /organization/dashboard/announcements.
  const { tab: tabParam } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const tabSettled = useRef(false)
  const [tab, setTab] = useState(() => orgTabFromPath(tabParam))
  // An auditor / district viewer or a billing admin (#1833) keeps only their
  // tabs; the server refuses the rest anyway.
  const limitedOrg = userLimitedKind(user)
  const orgTabsAllowed = limitedOrg === 'district_viewer' ? ['schools', 'hours', 'calendar', 'profile'] : limitedOrg === 'org_billing' ? ['billing'] : null
  const showTab = (t) => !orgTabsAllowed || orgTabsAllowed.includes(t)
  useEffect(() => {
    if (orgTabsAllowed && !orgTabsAllowed.includes(tab)) setTab(orgTabsAllowed[0])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, limitedOrg])
  const tabSlideRef = useSlideDirection(ORG_TABS, tab)
  useEffect(() => { setTab(orgTabFromPath(tabParam)) }, [tabParam])
  useEffect(() => {
    const path = orgPathFor(tab)
    if (path !== location.pathname) navigate(path, { replace: !tabSettled.current || location.pathname.toLowerCase() === path })
    tabSettled.current = true
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab])
  // Which school's "New principal" form is open (#550).
  const [handoverSchoolId, setHandoverSchoolId] = useState(null)
  const [schools, setSchools] = useState([])
  const [loadingSchools, setLoadingSchools] = useState(true)
  const [invites, setInvites] = useState([])
  const [loadingInvites, setLoadingInvites] = useState(false)
  const [showInviteModal, setShowInviteModal] = useState(false)
  const [inviteName, setInviteName] = useState('')
  const [inviteEmail, setInviteEmail] = useState('')
  const [sendingInvite, setSendingInvite] = useState(false)
  const [toast, setToast] = useState(false)
  const [toastMessage, setToastMessage] = useState('')
  const [invoices, setInvoices] = useState([])
  // Invoice currently open in the preview overlay, or null.
  const [previewInvoice, setPreviewInvoice] = useState(null)
  const [orgName, setOrgName] = useState('')
  const [accountCode, setAccountCode] = useState(null)
  // 'paid' or 'unpaid': its schools are locked until it pays (#962).
  const [orgPaymentStatus, setOrgPaymentStatus] = useState(null)
  // Whether /invoices/mine has answered: until then we don't know if the
  // organization is locked (#1314), so nothing that would be refused loads.
  const [billingChecked, setBillingChecked] = useState(false)
  // Why it's locked (#1320): 'pay_ahead_missed' and the cancelled invoices.
  const [lockReason, setLockReason] = useState(null)
  const [lockInvoices, setLockInvoices] = useState(null)
  const [limited, setLimited] = useState(false) // #1323
  const [payTogether, setPayTogether] = useState(false) // #1312

  const loadInvoices = useCallback(async () => {
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/invoices/mine`, { headers: { Authorization: `Bearer ${token}` } })
      if (!res.ok) return
      const data = await res.json()
      setInvoices(data.invoices || [])
      setPayTogether(Boolean(data.payTogether))
      if (data.entityName) setOrgName(data.entityName)
      setAccountCode(data.accountCode || null)
      setOrgPaymentStatus(data.paymentStatus || null)
      setLockReason(data.lockReason || null)
      setLockInvoices(data.lockInvoices || null)
      setLimited(Boolean(data.limited))
    } catch {} finally { setBillingChecked(true) }
  }, [])

  const loadSchools = useCallback(async () => {
    setLoadingSchools(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/organization/schools`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) return
      const data = await res.json()
      setSchools(data.schools || [])
    } catch {} finally {
      setLoadingSchools(false)
    }
  }, [])

  const loadInvites = useCallback(async () => {
    setLoadingInvites(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/organization/invites`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) return
      const data = await res.json()
      setInvites(data.invites || [])
    } catch {} finally {
      setLoadingInvites(false)
    }
  }, [])
  // Invites load whenever that tab opens, including from its address.
  useEffect(() => { if (tab === 'invites') loadInvites() }, [tab, loadInvites])

  useEffect(() => {
    if (!user) return
    loadInvoices()
  }, [user, loadInvoices])
  // Schools load once we know the organization isn't locked (#1314): the
  // server refuses them until it pays.
  const locked = Boolean(orgPaymentStatus) && orgPaymentStatus !== 'paid'
  useEffect(() => {
    if (user && billingChecked && !locked) loadSchools()
  }, [user, billingChecked, locked, loadSchools])

  // Coming back to the tab re-reads the invoices, so one VolunTrack has marked
  // paid in the meantime shows Paid (#970).
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') loadInvoices() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [loadInvoices])

  const sendInvite = async () => {
    if (!inviteName.trim() || !inviteEmail.trim()) return
    setSendingInvite(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/organization/invite-school`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: inviteName.trim(), email: inviteEmail.trim() }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed')
      setShowInviteModal(false); setInviteName(''); setInviteEmail('')
      loadInvites()
      setToastMessage(data.emailSent === false ? 'Invite created, but the email failed to send — check email settings' : 'Invite sent')
      setToast(true)
    } catch (e) { setToastMessage(e.message || 'Failed to send invite'); setToast(true) } finally { setSendingInvite(false) }
  }

  const preview = previewInvoice && (
    <PdfPreview
      title={`Invoice ${previewInvoice.invoice_number}`}
      filename={`${previewInvoice.invoice_number}.pdf`}
      getBlob={(opts) => generateInvoicePDF({
        ...opts,
        invoiceNumber: previewInvoice.invoice_number,
        poNumber: previewInvoice.po_number,
        entityName: orgName,
        accountCode,
        amount: previewInvoice.amount,
        subtotal: previewInvoice.subtotal,
        discountLabel: previewInvoice.discount_label,
        billingPeriod: previewInvoice.billing_period,
        description: previewInvoice.description,
        dueDate: previewInvoice.due_date,
        createdAt: previewInvoice.created_at,
        charges: previewInvoice.charges || null,
        status: previewInvoice.status,
        paidAt: previewInvoice.paid_at || null,
        returnBlob: true,
      })}
      onClose={() => setPreviewInvoice(null)}
    />
  )

  const billing = (
    <>
        <OrgPlanCard className="mb-4" />
        {/* Tucked away until a new organization has schools or an invoice: a coupon is rare. */}
        {(locked || schools.length > 0 || invoices.length > 0) && <CouponCard className="mb-4" onRedeemed={loadInvoices} compact />}
        <PayAheadCard className="mb-4" onCreated={loadInvoices} />
        <RenewalCard className="mb-4" />
        {/* How paying works (#1800), the same story as Admin → Money. */}
        <Card className="mb-4">
          <HowPaymentWorks />
        </Card>
        {/* How to pay while an invoice is open (#952), or while the organization is locked (#962, #1314). */}
        {accountCode && (locked || invoices.some((inv) => inv.status !== 'paid' && inv.status !== 'void')) && (
          <Card className="mb-4">
            <PaymentDetails accountCode={accountCode} />
          </Card>
        )}
        <PayTogetherCard invoices={invoices} allowed={payTogether} onChanged={loadInvoices} className="mb-4" />
        {invoices.length > 0 && (
          <Card className="mb-4">
            <h3 className="font-semibold text-sm flex items-center gap-2 mb-3"><Receipt className="w-4 h-4 text-brand-600" />{' '}{tr('Invoices')}</h3>
            <CardPaymentReturn onPaid={loadInvoices} />
            <div className="space-y-2">
              {invoices.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between gap-3 text-sm p-3 rounded-xl bg-earth-500/5">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {inv.invoice_number}{' '}
                      {inv.discount_label && Number(inv.subtotal) > Number(inv.amount) && (
                        <span className="text-earth-400 font-normal line-through mr-1">${Number(inv.subtotal).toFixed(2)}</span>
                      )}
                      <span className="text-earth-500 font-normal">${Number(inv.amount).toFixed(2)}</span>
                    </p>
                    {inv.discount_label && (
                      <p className="text-xs text-brand-600 dark:text-brand-400 mt-0.5">{inv.discount_label}</p>
                    )}
                    <PayAheadLine invoice={inv} onChanged={loadInvoices} />
                    <PaidClaimLine invoice={inv} onChanged={loadInvoices} />
                    <p className="text-xs text-earth-500 mt-0.5">
                      {inv.due_date ? tr('Due {date}', { date: fmtDate(String(inv.due_date).slice(0, 10)) }) : new Date(inv.created_at).toLocaleDateString()}
                      {inv.po_number && ` · ${poLabel(inv.po_number)}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                      inv.status === 'paid'
                        ? 'bg-emerald-500/20 text-emerald-600'
                        : inv.status === 'void'
                        ? 'bg-earth-500/20 text-earth-500'
                        : 'bg-amber-500/20 text-amber-600'
                    }`}>
                      {inv.status === 'paid' ? (inv.paid_via === 'card' ? tr('Paid by card') : tr('Paid')) : inv.status === 'void' ? tr('Void') : tr('Not paid yet')}
                    </span>
                    <PayByCardButton invoice={inv} />
                    <button
                      onClick={() => setPreviewInvoice(inv)}
                      className="p-1.5 text-earth-400 hover:text-earth-300"
                      title={tr('Preview invoice')}
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => generateInvoicePDF({
                        invoiceNumber: inv.invoice_number,
                        poNumber: inv.po_number,
                        entityName: orgName,
                        accountCode,
                        amount: inv.amount,
                        subtotal: inv.subtotal,
                        discountLabel: inv.discount_label,
                        billingPeriod: inv.billing_period,
                        description: inv.description,
                        dueDate: inv.due_date,
                        createdAt: inv.created_at,
                        charges: inv.charges || null,
                        status: inv.status,
                        paidAt: inv.paid_at || null,
                      })}
                      className="p-1.5 text-earth-400 hover:text-earth-300"
                      title={tr('Download PDF')}
                    >
                      <Download className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <CardPaymentNote invoices={invoices} />
          </Card>
        )}
    </>
  )

  // An organization that hasn't paid sees only how to pay (#1314), like a
  // school on the school plan; the server refuses the rest (orgLockGuard).
  if (!billingChecked) {
    return (
      <AppLayout title={tr('Your schools')}>
        <Card><p className="text-center text-earth-400 py-8">{tr('Loading…')}</p></Card>
      </AppLayout>
    )
  }
  if (locked) {
    return (
      <AppLayout title={tr('Payment Required')} subtitle={tr('Your district’s account is locked until payment is verified')}>
        <div className="max-w-2xl mx-auto space-y-4">
          <AnnouncementBanner />
          <Card data-testid="org-locked">
            <h3 className="font-semibold mb-2">{lockReason === 'pay_ahead_missed' ? tr('Your future payment wasn’t made') : lockReason === 'cancelled' ? tr('Plan cancelled') : tr('Payment required')}</h3>
            {lockReason === 'cancelled' && (
              <p className="text-sm text-red-500 mb-2" data-testid="lock-reason">{tr('You cancelled your plan, so your account is locked. If you were owed a refund, it’s on its way. To start again, contact us.')}</p>
            )}
            {lockReason === 'pay_ahead_missed' && (
              <p className="text-sm text-red-500 mb-2" data-testid="lock-reason">
                {tr('Your pay-ahead invoices {invoices} were cancelled because we didn’t get a bank confirmation number within 14 days, so your account is paused until it’s paid. Nothing is lost.', { invoices: lockInvoices || '' })}{' '}{tr('If you already paid, contact us.')}
              </p>
            )}
            <p className="text-sm text-earth-500 dark:text-earth-400">
              {tr('Your organization’s dashboard and its schools are paused until your payment is verified. Nothing is lost, and everything unlocks by itself as soon as it is.')}
            </p>
            <p className="text-sm text-earth-500 dark:text-earth-400 mt-2">
              {tr('Pay using the details below. Then press “I’ve paid this” under the invoice and enter your bank confirmation number.')}
            </p>
          </Card>
          {billing}
        </div>
        <Toast open={toast} onClose={() => setToast(false)}>{toastMessage}</Toast>
        {preview}
      </AppLayout>
    )
  }

  return (
    <AppLayout
      title={TAB_TITLES[tab] || tr('Your schools')}
      subtitle={
        tab === 'schools' ? `${schools.length} school${schools.length === 1 ? '' : 's'} added`
          : tab === 'invites' ? `${invites.length} invite${invites.length === 1 ? '' : 's'} sent`
          : tab === 'requirements' ? tr('Defaults for every school you own')
          : tab === 'announcements' ? tr('Notices for every school you own')
          : tab === 'partners' ? tr('Nonprofits shared with every school you own')
          : tab === 'calendar' ? tr('Events across every school you own')
          : tab === 'roster' ? tr('Your students’ sign-ups across every school')
          : tab === 'billing' ? tr('Your plan, price and invoices')
          : tab === 'profile' ? tr('Your details and who can do what')
          : tr('Export hours across your schools')
      }
      action={
        <div className="native-tab-row relative flex flex-wrap gap-2 md:hidden">
          <SlidingHighlight selector=":scope > .is-active" watch={tab} className="rounded-xl bg-brand-600 shadow-soft" />
          {showTab('schools') && (
            <TabLink data-tour="org-schools-tab" to={orgPathFor('schools')} onSelect={() => { setTab('schools') }} className={`btn-sm relative z-[1] ${tab === 'schools' ? 'is-active text-white' : 'btn-ghost'}`}>
              <School className="w-3.5 h-3.5 mr-1" />{' '}{tr('Schools')}
            </TabLink>
          )}
          {showTab('hours') && (
            <TabLink to={orgPathFor('hours')} onSelect={() => { setTab('hours') }} className={`btn-sm relative z-[1] ${tab === 'hours' ? 'is-active text-white' : 'btn-ghost'}`}>
              <Download className="w-3.5 h-3.5 mr-1" />{' '}{tr('Hours')}
            </TabLink>
          )}
          {showTab('requirements') && (
            <TabLink to={orgPathFor('requirements')} onSelect={() => { setTab('requirements') }} className={`btn-sm relative z-[1] ${tab === 'requirements' ? 'is-active text-white' : 'btn-ghost'}`}>
              <ClipboardList className="w-3.5 h-3.5 mr-1" />{' '}{tr('Requirements')}
            </TabLink>
          )}
          {showTab('partners') && (
            <TabLink data-tour="org-partners-tab" to={orgPathFor('partners')} onSelect={() => { setTab('partners') }} className={`btn-sm relative z-[1] ${tab === 'partners' ? 'is-active text-white' : 'btn-ghost'}`}>
              <Handshake className="w-3.5 h-3.5 mr-1" />{' '}{tr('Partners')}
            </TabLink>
          )}
          {showTab('announcements') && (
            <TabLink to={orgPathFor('announcements')} onSelect={() => { setTab('announcements') }} className={`btn-sm relative z-[1] ${tab === 'announcements' ? 'is-active text-white' : 'btn-ghost'}`}>
              <Megaphone className="w-3.5 h-3.5 mr-1" />{' '}{tr('Announcements')}
            </TabLink>
          )}
          {showTab('invites') && (
            <TabLink data-tour="org-invites-tab" to={orgPathFor('invites')} onSelect={() => { setTab('invites') }} className={`btn-sm relative z-[1] ${tab === 'invites' ? 'is-active text-white' : 'btn-ghost'}`}>
              <UserPlus className="w-3.5 h-3.5 mr-1" />{' '}{tr('Invites')}
            </TabLink>
          )}
          {showTab('calendar') && (
            <TabLink to={orgPathFor('calendar')} onSelect={() => { setTab('calendar') }} className={`btn-sm relative z-[1] ${tab === 'calendar' ? 'is-active text-white' : 'btn-ghost'}`}>
              <CalendarDays className="w-3.5 h-3.5 mr-1" />{' '}{tr('Calendar')}
            </TabLink>
          )}
          {showTab('roster') && (
            <TabLink to={orgPathFor('roster')} onSelect={() => { setTab('roster') }} className={`btn-sm relative z-[1] ${tab === 'roster' ? 'is-active text-white' : 'btn-ghost'}`}>
              <ClipboardCheck className="w-3.5 h-3.5 mr-1" />{' '}{tr('Sign-ups')}
            </TabLink>
          )}
          {showTab('billing') && (
            <TabLink data-tour="org-billing-tab" to={orgPathFor('billing')} onSelect={() => { setTab('billing') }} className={`btn-sm relative z-[1] ${tab === 'billing' ? 'is-active text-white' : 'btn-ghost'}`}>
              <Receipt className="w-3.5 h-3.5 mr-1" />{' '}{tr('Billing')}
            </TabLink>
          )}
          {showTab('profile') && (
            <TabLink to={orgPathFor('profile')} onSelect={() => { setTab('profile') }} className={`btn-sm relative z-[1] ${tab === 'profile' ? 'is-active text-white' : 'btn-ghost'}`}>
              <Building2 className="w-3.5 h-3.5 mr-1" />{' '}{tr('Profile')}
            </TabLink>
          )}
        </div>
      }
    >
      <AnnouncementBanner />
      <LimitedAccessNotice user={user} className="mb-4" />
      {limited && <PendingLimitedNotice className="mb-4" />}
      <OnboardingChecklist user={user} className="mb-4" />
      <div ref={tabSlideRef}>
      {tab === 'requirements' && <OrgRequirements schools={schools} onSchoolsChange={loadSchools} />}
      {tab === 'requirements' && <div className="mt-6"><OwnStorageCard /></div>}
      {tab === 'announcements' && <OrgAnnouncementsCard />}
      {tab === 'partners' && <><EmbedWidgetCard /><OrgPartners /></>}
      {tab === 'calendar' && <OrgCalendar />}
      {tab === 'roster' && <OrgRoster schools={schools} />}
      {tab === 'billing' && billing}
      {tab === 'profile' && <><BookCallCard className="mb-4" /><OrgProfileCard /><div className="mt-4"><OrgTeamPermissions /></div>{!limitedOrg && <OrgLoginsCard className="mt-4" />}<div className="mt-4"><FeatureSwitchesCard tenant="org" /></div></>}

      {tab === 'hours' && (
        <Card>
          <h2 className="text-lg font-semibold mb-1">{tr('Hour reports')}</h2>
          <p className="text-sm text-slate-500 mb-4">
            {tr('Export logged hours across every school in your organization for a date range.')}
          </p>
          <HoursReportPanel title={tr('District volunteer hours report')} />
        </Card>
      )}
      {tab === 'hours' && <ImpactReportCard scope="organization" className="mt-4" />}
      {tab === 'hours' && <div className="mt-4"><YearEndPacketCard kind="organization" /></div>}
      {tab === 'hours' && <div className="mt-4"><ImpactMapCard /></div>}
      {tab === 'schools' && schools.length > 0 && <div className="mt-4"><OrgStudentUsernameCard /></div>}

      {tab === 'schools' && !loadingSchools && (
        <SpotlightTour storageKey="voluntrack:tour-seen:org" steps={ORG_TOUR_STEPS} />
      )}
      {tab === 'schools' && <ReferralCard className="mb-4" />}
      {tab === 'schools' && invoices.some((inv) => inv.status === 'sent') && (
        <Card className="mb-4" data-testid="org-invoice-due">
          <p className="text-sm flex flex-wrap items-center gap-2">
            <Receipt className="w-4 h-4 text-amber-600" />{' '}{tr('You have an invoice to pay.')}
            <button type="button" className="btn-sm btn-ghost text-brand-600" onClick={() => setTab('billing')}>{tr('Open Billing')}</button>
          </p>
        </Card>
      )}
      {/* This used to be a plain schools/else ternary, so every tab added
          since — Hours, and now Requirements — rendered the invites list
          underneath it. Name the tab it belongs to instead. */}
      {tab === 'schools' ? (
        loadingSchools ? (
          <Card><p className="text-center text-earth-400 py-8">{tr('Loading schools…')}</p></Card>
        ) : schools.length === 0 ? (
          <Card>
            <div className="text-center py-12 text-earth-500">
              <Building2 className="w-10 h-10 mx-auto mb-3 opacity-50" />
              <p className="font-medium text-earth-900 dark:text-earth-100">{tr('No schools yet')}</p>
              <p className="text-sm mt-1">{tr('Add a school and they\'ll get an email to finish setting up their own account.')}</p>
              <button data-tour="org-add-school" onClick={() => setShowInviteModal(true)} className="btn-primary inline-flex mt-4">
                <UserPlus className="w-3.5 h-3.5 mr-1" />{' '}{tr('Add a school')}
              </button>
            </div>
          </Card>
        ) : (
          <div className="space-y-3">
            {schools.length > 1 && <CompareSchoolsCard />}
            {schools.length > 1 && <SchoolVsSchoolCard manage />}
            <div className="flex justify-end mb-4">
              <button data-tour="org-add-school" onClick={() => setShowInviteModal(true)} className="btn-sm btn-primary">
                <UserPlus className="w-3.5 h-3.5 mr-1" />{' '}{tr('Add school')}
              </button>
            </div>
            {schools.map((s) => (
              <Card key={s.id} padded={false} className="p-4">
                <div className="flex items-center gap-3">
                  <School className="w-8 h-8 text-brand-600 shrink-0" />
                  <div className="min-w-0">
                    <p className="font-medium text-sm">{s.name}</p>
                    <p className="text-xs text-earth-400">
                      {tr('Code:')}{' '}<span className="font-mono">{s.pin}</span>
                      {s.contact_email && ` · ${s.contact_email}`}
                    </p>
                    <div className="flex flex-wrap gap-2 mt-1">
                      <span className="text-xs text-earth-500">
                        <Users className="w-3 h-3 inline mr-1" />
                        {Number(s.student_count) === 1 ? tr('1 student') : tr('{n} students', { n: Number(s.student_count) || 0 })}{' · '}
                        {tr('Added {date}', { date: new Date(s.created_at).toLocaleDateString() })}
                      </span>
                      {/* Approved vs waiting hours this school year (#1799). */}
                      <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" title={tr('Hours a school or supervisor approved this school year')}>
                        <CheckCircle2 className="w-3 h-3 inline mr-1" />{tr('{n} h approved', { n: Math.round(Number(s.approved_hours) * 10) / 10 || 0 })}
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-amber-500/10 text-amber-600 dark:text-amber-400" title={tr('Hours still waiting for the school to approve')}>
                        <Hourglass className="w-3 h-3 inline mr-1" />{tr('{n} h pending', { n: Math.round(Number(s.pending_hours) * 10) / 10 || 0 })}
                      </span>
                      {/* A free club never pays, so it shows its plan, not a payment state. */}
                      {s.plan === 'club' ? (
                        <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-brand-500/15 text-brand-700 dark:text-brand-300">{tr('Free club')}</span>
                      ) : (
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                        s.payment_status === 'paid'
                          ? 'bg-emerald-500/10 text-emerald-400'
                          : s.payment_status === 'pending'
                          ? 'bg-blue-500/10 text-blue-400'
                          : s.payment_status === 'rejected'
                          ? 'bg-red-500/10 text-red-400'
                          : 'bg-amber-500/10 text-amber-400'
                      }`}>
                        {tr('Payment:')}{' '}{s.payment_status === 'paid' ? tr('Paid') : s.payment_status === 'pending' ? tr('Pending review') : s.payment_status === 'rejected' ? tr('Rejected') : tr('Unpaid')}
                      </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-ghost btn-sm ml-auto shrink-0"
                    onClick={() => setHandoverSchoolId(handoverSchoolId === s.id ? null : s.id)}
                  >
                    <UserCog className="w-3.5 h-3.5 mr-1" />{' '}{tr('New principal')}
                  </button>
                </div>
                {handoverSchoolId === s.id && (
                  <div className="mt-3 border-t border-earth-200 dark:border-white/10 pt-3">
                    <p className="text-xs text-earth-500 mb-2">
                      {tr('The new principal gets an email to accept and becomes the main admin of {school}. The current one stays as a school helper and is signed out.', { school: s.name })}
                    </p>
                    <HandoverForm path={HANDOVER_ENDPOINTS.orgSchool(s.id)} place={s.name} onCancel={() => setHandoverSchoolId(null)} />
                  </div>
                )}
              </Card>
            ))}
          </div>
        )
      ) : tab === 'invites' ? (
        loadingInvites ? (
          <Card><p className="text-center text-earth-400 py-8">{tr('Loading invites…')}</p></Card>
        ) : invites.length === 0 ? (
          <Card>
            <div className="text-center py-12 text-earth-500">
              <UserPlus className="w-10 h-10 mx-auto mb-3 opacity-50" />
              <p className="font-medium text-earth-900 dark:text-earth-100">{tr('No invites sent')}</p>
              <p className="text-sm mt-1">{tr('Add a school and they\'ll get a link to finish setup themselves.')}</p>
              <button onClick={() => setShowInviteModal(true)} className="btn-primary inline-flex mt-4">
                <UserPlus className="w-3.5 h-3.5 mr-1" />{' '}{tr('Add a school')}
              </button>
            </div>
          </Card>
        ) : (
          <div className="space-y-3">
            <div className="flex justify-end mb-4">
              <button onClick={() => setShowInviteModal(true)} className="btn-sm btn-primary">
                <UserPlus className="w-3.5 h-3.5 mr-1" />{' '}{tr('Add school')}
              </button>
            </div>
            {invites.map((inv) => (
              <Card key={inv.id} padded={false} className="p-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <UserPlus className="w-8 h-8 text-brand-600 shrink-0" />
                    <div className="min-w-0">
                      <p className="font-medium text-sm">{inv.name}</p>
                      <p className="text-xs text-earth-400">{inv.email}</p>
                      <div className="flex flex-wrap gap-2 mt-1">
                        <span className="text-xs text-earth-500">{tr('Sent')}{' '}{new Date(inv.created_at).toLocaleDateString()}</span>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                          inv.effective_status === 'completed'
                            ? 'bg-emerald-500/10 text-emerald-400'
                            : inv.effective_status === 'expired'
                            ? 'bg-red-500/10 text-red-400'
                            : 'bg-amber-500/10 text-amber-400'
                        }`}>
                          {inv.effective_status === 'completed' ? tr('Set up') : inv.effective_status === 'expired' ? tr('Expired') : tr('Pending')}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )
      ) : null}

      {tab === 'schools' && !loadingSchools && (
        <Card className="mt-4">
          {/* Folded: it's for the day the director changes, not day one. */}
          <details>
            <summary className="cursor-pointer font-semibold flex items-center gap-2"><UserCog className="w-4 h-4 text-brand-600" />{' '}{tr('Someone new running the district?')}</summary>
            <p className="text-sm text-earth-500 mt-2 mb-3">
              {tr('Hand this organization’s account to them. They get an email to accept and set their own password. When they do, this login is removed from the organization and signed out.')}
            </p>
            <HandoverForm path={HANDOVER_ENDPOINTS.org()} role="director" />
          </details>
        </Card>
      )}

      </div>

      {showInviteModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setShowInviteModal(false)}>
          <GrowIn className="w-full max-w-sm">
            <Card className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-2">{tr('Add a school')}</h3>
            <p className="text-sm text-earth-400 mb-4">{tr('They\'ll get an email with a link to set their own password and school code. The link expires in 3 days.')}</p>
            <div className="space-y-3">
              <input
                className="input" placeholder={tr('School name')}
                value={inviteName} onChange={(e) => setInviteName(e.target.value)}
              />
              <input
                className="input" type="email" placeholder="admin@school.edu"
                value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)}
              />
              <div className="flex gap-2">
                <button onClick={() => setShowInviteModal(false)} className="btn-ghost flex-1">{tr('Cancel')}</button>
                <button onClick={sendInvite} className="btn-primary flex-1" disabled={sendingInvite || !inviteName.trim() || !inviteEmail.trim()}>
                  {sendingInvite ? tr('Sending…') : tr('Send invite')}
                </button>
              </div>
            </div>
            </Card>
          </GrowIn>
        </div>
      )}

      <Toast open={toast} onClose={() => setToast(false)}>{toastMessage}</Toast>

      {preview}
    </AppLayout>
  )
}
