// A slide deck for an event for schools (#1069), Admin → Events → Events for
// schools. One list of slides drives both the preview in the admin panel and
// the PowerPoint download (pptxgenjs, loaded only when downloading), so the
// two always match. A .pptx also opens in Google Slides and Keynote.
//
// Built from the event (title, time, agenda, offer) and the For schools
// page's feature list, so the deck says what the page says. The event code is
// on the offer slide on purpose: this deck is for the presenter, and the code
// is shared live during the session.

import { FEATURES, STEPS } from '@/lib/schoolFeatures.js'
import { ORG_FEATURES, ORG_STEPS } from '@/lib/orgFeatures.js'

export const BRAND = { dark: '1C3720', green: '3F8344', light: 'F1F8F1', sand: 'FAF7F2', ink: '1F2A22', muted: '5B6B5E' }
export const CONTACT_EMAIL = 'volunteertrackinfo@gmail.com'

function siteUrl() {
  const fromEnv = import.meta.env?.VITE_SITE_URL
  const base = fromEnv || (typeof window !== 'undefined' ? window.location.origin : '')
  return String(base).replace(/\/$/, '')
}

export function eventWhen(ev) {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: ev.timeZone, weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
    }).format(new Date(ev.startsAt))
  } catch {
    return String(ev.startsAt || '')
  }
}

// "0:05 The student side" → { time: '0:05', text: 'The student side' }
function agendaItems(agenda) {
  return String(agenda || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 8).map((line) => {
    const m = /^(\d{1,2}:\d{2})\s+(.+)$/.exec(line)
    return m ? { time: m[1], text: m[2] } : { time: '', text: line }
  })
}

// Each slide: { kind, title, ... }. Kinds: cover, agenda, bullets, cards, steps, offer, closing.
export function eventSlides(ev) {
  if (ev.audience === 'orgs') return orgEventSlides(ev)
  const site = siteUrl()
  const host = site.replace(/^https?:\/\//, '')
  const slides = []

  slides.push({
    kind: 'cover',
    kicker: 'VolunTrack for schools',
    title: ev.title || 'See VolunTrack for your school',
    subtitle: 'Volunteer hours, tracked and approved in one place',
    meta: `${eventWhen(ev)} · ${ev.durationMinutes || 30} min · ${ev.mode === 'online' ? 'Online' : ev.place || 'In person'}`,
  })

  const agenda = agendaItems(ev.agenda)
  if (agenda.length) slides.push({ kind: 'agenda', title: 'Today', items: agenda })

  slides.push({
    kind: 'bullets',
    title: 'Why paper hour logs break',
    items: [
      'Sheets get lost, and signatures are hard to read or check',
      'Advisers add up hours by hand, usually right before a deadline',
      'Students don’t know how close they are until it’s too late',
      'Parents and counselors can’t see progress without asking',
    ],
  })

  slides.push({ kind: 'steps', title: 'How it works', items: STEPS.map((s) => ({ title: s.title, text: s.text })) })

  const features = FEATURES.map((f) => ({ title: f.title, text: f.text }))
  const half = Math.ceil(features.length / 2)
  slides.push({ kind: 'cards', title: 'What advisers get', items: features.slice(0, half) })
  slides.push({ kind: 'cards', title: 'What advisers get (continued)', items: features.slice(half) })

  slides.push({
    kind: 'bullets',
    title: 'For districts and organizations',
    items: [
      'One account over all your schools, each with its own advisers',
      'Requirement templates you assign to schools, so the rules stay the same',
      'Compare schools: students, active students and hours, counts only',
      'A shared list of approved partner nonprofits, and a weekly summary email',
    ],
  })

  if (ev.offerText || ev.offerCode) {
    slides.push({
      kind: 'offer',
      title: 'Today’s offer',
      text: ev.offerText || 'A special offer for schools that join from this session.',
      code: ev.offerCode || '',
      note: 'Use the code when you sign up or upgrade your club.',
    })
  }

  slides.push({
    kind: 'closing',
    title: 'Get started today',
    items: [
      { label: 'Start a free club', value: `${host}/school/register` },
      { label: 'For your whole school or district', value: `${host}/contact?topic=school` },
      { label: 'Questions', value: CONTACT_EMAIL },
    ],
    footer: 'Thank you! Questions?',
  })

  return slides
}

// The deck for an event for organizations (#1189): districts, school networks
// and nonprofits over many schools.
function orgEventSlides(ev) {
  const host = siteUrl().replace(/^https?:\/\//, '')
  const slides = []
  slides.push({
    kind: 'cover',
    kicker: 'VolunTrack for organizations',
    title: ev.title || 'See VolunTrack for your organization',
    subtitle: 'Volunteer hours across every school, in one place',
    meta: `${eventWhen(ev)} · ${ev.durationMinutes || 30} min · ${ev.mode === 'online' ? 'Online' : ev.place || 'In person'}`,
  })
  const agenda = agendaItems(ev.agenda)
  if (agenda.length) slides.push({ kind: 'agenda', title: 'Today', items: agenda })
  slides.push({
    kind: 'bullets',
    title: 'Why hours are hard to see across schools',
    items: [
      'Every school tracks hours its own way: paper, spreadsheets, forms',
      'The rules drift from school to school',
      'Totals arrive late, by email, and are hard to compare',
      'Nobody is sure which places students may serve at',
    ],
  })
  const features = ORG_FEATURES.map((f) => ({ title: f.title, text: f.text }))
  slides.push({ kind: 'cards', title: 'What organizations get', items: features.slice(0, 4) })
  slides.push({ kind: 'cards', title: 'What organizations get (continued)', items: features.slice(4) })
  slides.push({
    kind: 'bullets',
    title: 'And each of your schools gets',
    items: [
      'Hours approved in one place, with QR check-in at events',
      'Hour requirements students can see, and who is behind',
      'Clubs inside the school, co-advisers and counselors',
      'Reports when they are due, in eleven languages for families',
    ],
  })
  slides.push({ kind: 'steps', title: 'How to start', items: ORG_STEPS.map((s) => ({ title: s.title, text: s.text })) })
  if (ev.offerText || ev.offerCode) {
    slides.push({
      kind: 'offer',
      title: 'Today’s offer',
      text: ev.offerText || 'A special offer for organizations that join from this session.',
      code: ev.offerCode || '',
      note: 'Use the code when you register your organization.',
    })
  }
  slides.push({
    kind: 'closing',
    title: 'Get started',
    items: [
      { label: 'Ask for a quote and your registration code', value: `${host}/contact?topic=school` },
      { label: 'Register your organization', value: `${host}/organization/register` },
      { label: 'Questions', value: CONTACT_EMAIL },
    ],
    footer: 'Thank you! Questions?',
  })
  return slides
}

function fileName(ev) {
  const safe = String(ev.title || 'Event').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, ' ').slice(0, 60) || 'Event'
  return `VolunTrack - ${safe}.pptx`
}

// Builds the .pptx and saves it. Loads pptxgenjs only now.
export async function downloadEventPptx(ev) {
  const { default: PptxGenJS } = await import('pptxgenjs')
  const pptx = new PptxGenJS()
  pptx.layout = 'LAYOUT_WIDE' // 13.33 × 7.5 in
  pptx.title = ev.title || 'VolunTrack'
  pptx.company = 'VolunTrack'
  const W = 13.33
  const font = 'Arial'

  const header = (s, title, dark = false) => {
    s.background = { color: dark ? BRAND.dark : BRAND.sand }
    s.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: W, h: 0.12, fill: { color: BRAND.green }, line: { color: BRAND.green } })
    s.addText(title, { x: 0.6, y: 0.4, w: W - 1.2, h: 0.9, fontFace: font, fontSize: 32, bold: true, color: dark ? 'FFFFFF' : BRAND.dark })
    s.addText('VolunTrack', { x: W - 2.6, y: 6.9, w: 2.2, h: 0.4, fontFace: font, fontSize: 11, color: dark ? 'BCDABC' : BRAND.muted, align: 'right' })
  }

  for (const sl of eventSlides(ev)) {
    const s = pptx.addSlide()
    if (sl.kind === 'cover') {
      s.background = { color: BRAND.dark }
      s.addText(sl.kicker || 'VolunTrack for schools', { x: 0.8, y: 1.3, w: W - 1.6, h: 0.5, fontFace: font, fontSize: 18, color: 'BCDABC' })
      s.addText(sl.title, { x: 0.8, y: 1.9, w: W - 1.6, h: 1.8, fontFace: font, fontSize: 44, bold: true, color: 'FFFFFF', valign: 'top' })
      s.addText(sl.subtitle, { x: 0.8, y: 3.9, w: W - 1.6, h: 0.6, fontFace: font, fontSize: 22, color: 'DCECDC' })
      s.addShape(pptx.ShapeType.rect, { x: 0.8, y: 4.8, w: 1.2, h: 0.08, fill: { color: '5FA062' }, line: { color: '5FA062' } })
      s.addText(sl.meta, { x: 0.8, y: 5.1, w: W - 1.6, h: 0.5, fontFace: font, fontSize: 16, color: 'BCDABC' })
    } else if (sl.kind === 'agenda') {
      header(s, sl.title)
      s.addText(sl.items.map((it) => ({
        text: `${it.time ? `${it.time}   ` : ''}${it.text}`,
        options: { breakLine: true, paraSpaceAfter: 10 },
      })), { x: 0.8, y: 1.6, w: W - 1.6, h: 5, fontFace: font, fontSize: 22, color: BRAND.ink, valign: 'top' })
    } else if (sl.kind === 'bullets') {
      header(s, sl.title)
      s.addText(sl.items.map((t) => ({ text: t, options: { bullet: { code: '25CF' }, breakLine: true, paraSpaceAfter: 14 } })),
        { x: 0.8, y: 1.6, w: W - 1.6, h: 5, fontFace: font, fontSize: 22, color: BRAND.ink, valign: 'top' })
    } else if (sl.kind === 'steps') {
      header(s, sl.title)
      const n = sl.items.length
      const gap = 0.3
      const cw = (W - 1.2 - gap * (n - 1)) / n
      sl.items.forEach((it, i) => {
        const x = 0.6 + i * (cw + gap)
        s.addShape(pptx.ShapeType.roundRect, { x, y: 1.6, w: cw, h: 4.9, fill: { color: 'FFFFFF' }, line: { color: 'DCECDC' }, rectRadius: 0.1 })
        s.addText(String(i + 1), { x: x + 0.25, y: 1.8, w: 0.6, h: 0.6, fontFace: font, fontSize: 20, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', shape: pptx.ShapeType.ellipse, fill: { color: BRAND.green } })
        s.addText(it.title, { x: x + 0.25, y: 2.55, w: cw - 0.5, h: 0.9, fontFace: font, fontSize: 18, bold: true, color: BRAND.dark, valign: 'top' })
        s.addText(it.text, { x: x + 0.25, y: 3.45, w: cw - 0.5, h: 2.9, fontFace: font, fontSize: 13, color: BRAND.muted, valign: 'top' })
      })
    } else if (sl.kind === 'cards') {
      header(s, sl.title)
      const cols = 2
      const rows = Math.ceil(sl.items.length / cols)
      const cw = (W - 1.2 - 0.3) / cols
      const ch = (5.1 - 0.2 * (rows - 1)) / rows
      sl.items.forEach((it, i) => {
        const x = 0.6 + (i % cols) * (cw + 0.3)
        const y = 1.5 + Math.floor(i / cols) * (ch + 0.2)
        s.addShape(pptx.ShapeType.roundRect, { x, y, w: cw, h: ch, fill: { color: 'FFFFFF' }, line: { color: 'DCECDC' }, rectRadius: 0.08 })
        s.addText([
          { text: it.title, options: { bold: true, fontSize: 16, color: BRAND.dark, breakLine: true } },
          { text: it.text, options: { fontSize: 12, color: BRAND.muted } },
        ], { x: x + 0.2, y: y + 0.1, w: cw - 0.4, h: ch - 0.2, fontFace: font, valign: 'top', paraSpaceAfter: 4 })
      })
    } else if (sl.kind === 'offer') {
      header(s, sl.title, true)
      s.addText(sl.text, { x: 0.8, y: 1.7, w: W - 1.6, h: 1.6, fontFace: font, fontSize: 28, color: 'FFFFFF', valign: 'top' })
      if (sl.code) {
        s.addShape(pptx.ShapeType.roundRect, { x: 0.8, y: 3.6, w: 6.5, h: 1.5, fill: { color: BRAND.green }, line: { color: '5FA062' }, rectRadius: 0.12 })
        s.addText([
          { text: 'Code', options: { fontSize: 14, color: 'DCECDC', breakLine: true } },
          { text: sl.code, options: { fontSize: 36, bold: true, color: 'FFFFFF', fontFace: 'Courier New' } },
        ], { x: 1.1, y: 3.7, w: 6, h: 1.3, fontFace: font, valign: 'middle' })
      }
      s.addText(sl.note, { x: 0.8, y: 5.4, w: W - 1.6, h: 0.5, fontFace: font, fontSize: 16, color: 'BCDABC' })
    } else if (sl.kind === 'closing') {
      header(s, sl.title)
      sl.items.forEach((it, i) => {
        const y = 1.7 + i * 1.25
        s.addText(it.label, { x: 0.8, y, w: W - 1.6, h: 0.45, fontFace: font, fontSize: 16, color: BRAND.muted })
        s.addText(it.value, { x: 0.8, y: y + 0.42, w: W - 1.6, h: 0.6, fontFace: font, fontSize: 26, bold: true, color: BRAND.green })
      })
      s.addText(sl.footer, { x: 0.8, y: 5.75, w: W - 1.6, h: 0.7, fontFace: font, fontSize: 28, bold: true, color: BRAND.dark })
    }
  }

  await pptx.writeFile({ fileName: fileName(ev) })
}
