import { isNativeApp } from '@/lib/platform.js'

// "What's new" (#708): recent features in plain words, newest first. Add an
// entry when a release adds something people should know about; the menu
// shows a dot until the viewer opens the page. `for` limits an item to roles;
// `on` limits it to the phone apps ('app') or the website ('web'), so each
// device lists what's new on it (Dec 21, 2026). No `on` = both.
export const WHATS_NEW = [
  {
    id: '2027-01-01-4',
    date: '2027-01-01',
    items: [
      { text: "Video calls: calls you book with us can now open right in your browser, on a computer or phone, with nothing to install. You can chat, raise your hand and blur your background.", for: ['school', 'school_staff', 'org'] },
    ],
  },
  {
    id: '2027-01-01-3',
    date: '2027-01-01',
    items: [
      { text: "Picture key for everyone: you no longer need a passkey or authenticator app first. Pick 4 pictures in Settings and use them to unlock VolunTrack after you've been away." },
    ],
  },
  {
    id: '2027-01-01-2',
    date: '2027-01-01',
    items: [
      { text: "Calls you book with us now come with a reminder an hour before, as well as the day before.", for: ['school', 'school_staff', 'org'] },
      { text: "You can now message the person you booked a call with, from the link in your booking email.", for: ['school', 'school_staff', 'org'] },
    ],
  },
  {
    id: '2027-01-01-1',
    date: '2027-01-01',
    items: [
      { text: "Book a call with the VolunTrack team: pick someone, choose an open time and get an email with the details. You can move or cancel it from that email.", for: ['school', 'school_staff', 'org'] },
      { text: "Picture key: you can now use it to unlock VolunTrack after you've been away, as well as to sign in. Set it up in Settings." },
    ],
  },
  {
    id: '2026-12-28-1',
    date: '2026-12-28',
    items: [
      { text: "Co-admins are now called school helpers, and organization accounts are now called district accounts. Nothing else changed.", for: ['school', 'school_staff', 'org'] },
    ],
  },
  {
    id: '2026-12-21-1',
    date: '2026-12-21',
    items: [
      { text: "Backup codes: Settings shows how many you have left and can make a new set. If you sign in with your last one, we email you 10 new ones right away." },
      { text: "Pop-up notices now stay long enough to read, wait while you point at them, show repeats once with a count, and stack when several arrive at once.", on: 'web' },
      { text: "Notice banners in the app now stay long enough to read, show repeats once with a count, and stack when several arrive at once. Tap \"and more\" to see them all.", on: 'app' },
    ],
  },
  {
    id: '2026-12-17-1',
    date: '2026-12-17',
    items: [
      { text: "Streak freeze: every 4 weeks in a row earns a 🧊 freeze (up to 2). Miss one week and a freeze keeps your streak going.", for: ["student"] },
      { text: "Every Monday you get a short \"Your week\" note: hours last week, your streak and what's coming up. Turn it off in Settings.", for: ["student", "volunteer"] },
      { text: "Phone widgets for everyone: add VolunTrack to your iPhone or Android home screen (or iPhone Lock Screen) to see your hours, your children's hours, entries to check or your next event.", on: 'app' },
      { text: "Live shift timer: after you check in with the QR code, the phone app shows a running clock on your Lock Screen or in your notifications until you check out.", for: ["student", "volunteer"] , on: 'app' },
      { text: "Shortcuts: say \"Log hours in VolunTrack\" to Siri, or long-press the app icon on Android, to log hours, see your hours or scan a check-in code.", on: 'app' },
    ],
  },
  {
    id: '2026-12-13-6',
    date: '2026-12-13',
    items: [
      { text: "The first 50 clubs and schools are Founding clubs, with a numbered badge on the dashboard. Your school's main account can list your name on the Founding clubs page.", for: ["school", "school_staff"] },
    ],
  },
  {
    id: '2026-12-13-5',
    date: '2026-12-13',
    items: [
      { text: "New accounts get a first-week checklist on the dashboard: set a goal, log your first hour, join your school and invite a friend to earn the Off to a Great Start badge.", for: ["student"] },
    ],
  },
  {
    id: '2026-12-13-4',
    date: '2026-12-13',
    items: [
      { text: "Add your verified volunteer hours to LinkedIn: turn on your volunteer portfolio in Settings and press Add to LinkedIn.", for: ["student"] },
    ],
  },
  {
    id: '2026-12-13-3',
    date: '2026-12-13',
    items: [
      { text: "New here? Pick a goal with one tap, like NHS, Key Club, graduation or the President's Volunteer Service Award, and your dashboard shows how close you are right away.", for: ["student"] },
      { text: "Volunteer with a friend: after you sign up for an event, press Volunteer with me link and send it to friends. They see the event and can sign up for the same one, and the organizer knows you're coming together.", for: ["student"] },
      { text: "Hit 10, 25, 50, 100 hours or more? Your dashboard now offers a ready-made Instagram Story picture to celebrate, and Share my hours can make a Story-size picture any time.", for: ["student", "volunteer"] },
    ],
  },
  {
    // A new id brings the menu dot back for people who already read today's lines.
    id: '2026-12-12-5',
    date: '2026-12-12',
    items: [
      { text: "Invite your club: if your club still tracks hours on paper, send your adviser a ready-made message about the free club plan from your dashboard.", for: ["student"] },
      { text: "Place search on Log Hours now keeps working even when your network can’t reach the map search service.", for: ["student"] },
      { text: "See where you’re signed in: Settings → Account & Security lists your devices, and you can sign one out on its own." },
      { text: "Quick search: press Ctrl K (⌘K on a Mac) or the magnifier at the top to jump to any page or setting.", on: 'web' },
      { text: "Tell us whether a Help answer helped with Yes or No under it, so we can make unclear answers better." },
    ],
  },
  {
    // A new id brings the menu dot back for admins who already read the first line.
    id: '2026-12-12-2',
    date: '2026-12-12',
    items: [
      { text: "Site insights in Site health: rage clicks, dead clicks, how far people scroll, a click heat map for the public pages and visitors from AI assistants like ChatGPT. Counts only, with no recordings and nothing about any one person.", for: ["admin"] },
      { text: "Filter site insights by country and browser, to see where people from one country, or on one browser, get stuck.", for: ["admin"] },
    ],
  },
  {
    id: '2026-12-10',
    date: '2026-12-10',
    items: [
      { text: "Keep proof files in your school’s SharePoint without making your own Microsoft app. Open Your own file storage, choose Microsoft SharePoint and press Approve in Microsoft, signed in as your Microsoft 365 admin.", for: ["school", "org"] },
      { text: "Keep proof files in your own Google Drive. Open Your own file storage, choose Google Drive and sign in with your school or organization’s Google account.", for: ["school", "org"] },
    ],
  },
  {
    id: '2026-12-08',
    date: '2026-12-08',
    items: [
      { text: "Find a user's email check now shows whether each email was delivered, bounced, blocked or marked as spam, not just whether we sent it.", for: ["admin"] },
    ],
  },
  {
    id: '2026-11-27',
    date: '2026-11-27',
    items: [
      { text: "Anyone can now browse volunteer opportunities on our website and sign up with just a name and email, no account needed. They get a volunteer badge by email." },
      { text: "Signing in with a sync PIN now also asks for your second step, or a code we email you, to keep your account safe." },
      { text: "Scan a paper log reads PDFs too, and you can drag a photo or PDF onto it. Need a sheet? Print a blank log set up with your school’s columns.", for: ["student"] },
      { text: "Sign your own entries on Log Hours. Your school can make it required.", for: ["student"] },
      { text: "Preview your hours report before you download it, and see exactly what your school will get before you send it.", for: ["student"] },
      { text: "Your certificate now carries VolunTrack’s signature too.", for: ["student"] },
      { text: "Share your Year in review as a link that works for 30 days.", for: ["student"] },
      { text: "Your events now show on our public opportunities page too, so more people can find them.", for: ["volunteer"] },
      { text: "People without an account can now sign up for your events from our website. After the event, add their time in and out on My Tasks to email them a certificate and a signed record.", for: ["volunteer", "org"] },
      { text: "Scanned paper logs now ask for your school’s columns (category, location, supervisor email and your own questions) before they’re saved.", for: ["school", "school_staff"] },
    ],
  },
  {
    id: '2026-11-23',
    date: '2026-11-23',
    items: [
      { text: "The home page is now in your language, and Help has a search box: type a word to find the answer." },
      { text: "VolunTrack is easier to use with a screen reader or keyboard, and small grey text is easier to read." },
      { text: "Once you’ve joined your school, your proof can be a link to the file in Google Drive, OneDrive, Dropbox, iCloud or Box instead of an upload.", for: ["student"] },
      { text: "Give a counselor or co-admin only their own students, by last name and grade, in School setup → Co-admins.", for: ["school"] },
      { text: "If you’re a counselor, pick the students you help, by last name and grade, so you only see them.", for: ["school_staff"] },
      { text: "In Hours to check, click a student’s name to see only their entries. Proof can now be a link, and Google Drive files open right here.", for: ["school", "school_staff"] },
      { text: "Invoices say Not paid yet or Paid, can list fees and tax, and you can open one to see it before you pay.", for: ["school", "org"] },
      { text: "When VolunTrack runs a session for schools and organizations, a banner on the home page shows the details.", for: ["school", "school_staff", "org"] },
      { text: "Events for schools under Invites: they show on /events and the home page while they’re coming up.", for: ["admin"] },
      { text: "Inbox drafts in all 11 languages, coupons for one school or organization, and fees, tax and a price per school on invoices.", for: ["admin"] },
    ],
  },
  {
    id: '2026-11-17',
    date: '2026-11-17',
    items: [
      { text: "When the app locks after you step away, you can now unlock it with your authenticator app or a passkey." },
      { text: "Settings has Sign out of all other devices and Download my data, and we email you when your account signs in on a new device." },
      { text: "You can let a parent see the hours you logged before they linked, in Settings → Family.", for: ["student"] },
      { text: "Your child’s hours are counted from the day you linked; they can choose to share earlier hours with you.", for: ["parent"] },
      { text: "A free club can upgrade to a school plan with a code from VolunTrack, and a code can come with a free trial.", for: ["school", "school_staff"] },
      { text: "Admin team: invite admins, choose what each one can use, and see what they did.", for: ["admin"] },
      { text: "Event codes for your team, and club upgrade codes with free trials, under Invites.", for: ["admin"] },
    ],
  },
  {
    id: '2026-11-05',
    date: '2026-11-05',
    items: [
      { text: 'Your plan on the Dashboard: how many hours a week you need to reach your goal on time, with events that fit.', for: ['student', 'volunteer'] },
      { text: 'A family calendar link with your children\'s events, for your phone\'s calendar.', for: ['parent'] },
      { text: 'Invite your past volunteers to a new event.', for: ['volunteer', 'org', 'school', 'school_staff'] },
      { text: 'Approve hours automatically: when a student signed in at your event, or served at an approved place.', for: ['school', 'school_staff', 'org'] },
      { text: 'A weekly email with each school\'s numbers.', for: ['org'] },
      { text: '"Other language…" in the language menu uses your browser\'s translation for more languages.' },
      { text: 'Links you share to an event, a school or your invite show a preview with its name.' },
    ],
  },
  {
    id: '2026-11-04',
    date: '2026-11-04',
    items: [
      { text: 'Parents get a notice when their child checks in and out of an event, with the hours.', for: ['parent'] },
      { text: 'Sign up for every date of a weekly event at once.', for: ['student', 'volunteer'] },
      { text: 'Organizers can type in a paper sign-in sheet, or fill it from a photo.', for: ['volunteer', 'org', 'school', 'school_staff'] },
      { text: 'Supervisors with several requests get one link and sign once.' },
      { text: 'Schools and districts can show their events on their own website.', for: ['school', 'school_staff', 'org'] },
      { text: 'Organizations see how many hours each partner received.', for: ['org'] },
    ],
  },
  {
    id: '2026-11-03',
    date: '2026-11-03',
    items: [
      { text: 'Check in and out of events with a QR code, a kiosk PIN, or a check-out PIN from the organizer. Your hours are worked out for you.' },
      { text: '"When I\'m free" on Opportunities shows only events that fit your week.', for: ['student', 'volunteer'] },
      { text: 'Parents can confirm hours for kids in kindergarten to 5th grade.', for: ['parent'] },
      { text: 'Clubs can give assignments, and co-admins can see only their own clubs.', for: ['student', 'school', 'school_staff'] },
      { text: 'Partner nonprofits can confirm students\' hours from a link.', for: ['org', 'school', 'school_staff'] },
      { text: 'A short version of the Terms and Privacy Policy, in plain words.' },
    ],
  },
]

const SEEN_KEY = 'voluntrack:whats-new-seen'

// What this device is: the phone apps or the website (a phone's browser
// counts as the website).
export function currentPlatform() {
  return isNativeApp ? 'app' : 'web'
}

export function itemsFor(role, platform = currentPlatform()) {
  return WHATS_NEW
    .map((r) => ({ ...r, items: r.items.filter((i) => (!i.for || !role || i.for.includes(role)) && (!i.on || i.on === platform)) }))
    .filter((r) => r.items.length > 0)
}

// The newest release with something for this person on this device, so the
// dot doesn't come back for lines only the other device shows.
function newestId(role, platform) {
  return itemsFor(role, platform)[0]?.id || null
}

export function hasUnseen(role, platform = currentPlatform()) {
  const id = newestId(role, platform)
  try { return Boolean(id) && localStorage.getItem(SEEN_KEY) !== id } catch { return false }
}

export function markSeen(role, platform = currentPlatform()) {
  const id = newestId(role, platform)
  try { if (id) localStorage.setItem(SEEN_KEY, id) } catch { /* private mode */ }
}
