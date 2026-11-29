// What VolunTrack does for schools: the /for-schools page and the event
// slides (src/lib/eventSlides.js) both read these, so they always agree.
import { ClipboardCheck, FileSpreadsheet, GraduationCap, Languages, Layers, QrCode, ShieldCheck, Target, Users, Zap } from 'lucide-react'

export const FEATURES = [
  { icon: ClipboardCheck, title: 'Approve hours in one place', text: 'Students log hours with the details you need. You approve or send back each entry, and they see the result straight away.' },
  { icon: Target, title: 'Hour requirements and goals', text: 'Set the hours your club or school requires. Students see how close they are, and you see who is behind.' },
  { icon: Zap, title: 'Less approving by hand', text: 'Approve entries automatically when a student signed in at your event, or served at a place on your approved list.' },
  { icon: Layers, title: 'Clubs inside your school', text: 'NHS, Key Club and others each get their own members, advisers, hour goals and assignments.' },
  { icon: QrCode, title: 'QR check-in at events', text: 'Put a code on screen at your event. Students scan in and out, and their hours fill in on their own.' },
  { icon: FileSpreadsheet, title: 'Reports when they are due', text: 'Download hours as CSV, print a graduation report for your seniors, and hand out a verified report students can share.' },
  { icon: GraduationCap, title: 'A new school year in one click', text: 'Move every student up a grade at the start of the year, with an undo if you change your mind.' },
  { icon: Users, title: 'Co-advisers, counselors and parents', text: 'Add co-advisers to share the approving. A counselor can see only their own students, by last name or grade. Parents can follow their child’s hours with their own account.' },
  { icon: ShieldCheck, title: 'Built for student privacy', text: 'Parent approval for students under 13, school sign-in (SSO) if you use it, and two-step sign-in for staff.' },
  { icon: Languages, title: 'Eleven languages', text: 'Students and families can use VolunTrack in English, Spanish, Vietnamese, Chinese, Hindi, Arabic, Portuguese, French, Bengali, Russian or Japanese. The flyer and messages to share come in English and Spanish.' },
]

export const STEPS = [
  { title: 'Start a free club', text: 'Create your account in a couple of minutes: pick a password and a code for your students. No credit card and no code from us. For the whole school, ask us for a quote and a registration code instead.' },
  { title: 'Set your requirement', text: 'Enter the hours your club or school requires, if you have a number, so students can see how close they are.' },
  { title: 'Share your join link', text: 'Your dashboard has a starter kit: a join link, a QR code, a printable flyer and messages ready to paste into email or Google Classroom.' },
  { title: 'Approve hours as they come in', text: 'Students who use your link land on your roster. Their hours wait for you on the Students tab.' },
]
