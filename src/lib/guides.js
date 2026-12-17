// The /guides pages (#487): practical articles aimed at what students and
// parents search for. Plain data so the page, the prerender list and the
// sitemap read one source. Keep claims accurate: requirements differ by NHS
// chapter, school, district and state, so the guides say "check with your
// adviser" instead of quoting a number that may be wrong for the reader.
//
// Section bodies are arrays of paragraphs; a paragraph that is an array is a
// bulleted list. `updated` feeds the Article structured data. `answer` is the
// short, direct answer shown first (#1543): search and AI answers quote it.

export const GUIDES = [
  {
    slug: 'nhs-service-hours',
    title: 'How to Track National Honor Society (NHS) Service Hours',
    short: 'NHS service hours',
    description: 'A step-by-step way to log NHS service hours so they count: what to record, getting them approved, and staying on pace for your chapter’s deadline.',
    answer: "Each NHS chapter sets its own hour requirement, so ask your adviser for the number, what counts and the deadline. Then log every session the same day (date, hours, organization, what you did and a supervisor) and get it confirmed within a week.",
    updated: '2026-11-22',
    intro: 'National Honor Society members are expected to do service, and most chapters ask for a set number of hours each year with proof. Losing track of a few sessions can mean scrambling before a deadline. Here is a simple routine that keeps your hours organized and easy to verify.',
    sections: [
      {
        heading: 'Start with your chapter’s rules',
        body: [
          'Each NHS chapter sets its own service requirement, so the number of hours, what counts and the deadline can differ from school to school. Before you log anything, ask your chapter adviser:',
          [
            'How many hours you need, and by when (per semester or per year).',
            'What counts as service. Many chapters exclude paid work and helping family; some count tutoring or chapter projects differently.',
            'What proof they accept: a supervisor’s signature, an email, a sign-in sheet, a photo, or a link to a shared file such as a Google Drive document.',
            'Whether hours from summer or from before you joined count.',
          ],
          'Write the answers down. They decide how you log every hour after this.',
        ],
      },
      {
        heading: 'Log each session the same day',
        body: [
          'Memory fades fast, and a vague entry is the one an adviser questions. For every session, record:',
          [
            'The date, start and end time, and total hours.',
            'The organization and where it happened.',
            'What you actually did, in a sentence ("sorted 300 cans at the food bank", not "volunteered").',
            'Your supervisor’s name and contact, so the hours can be confirmed.',
          ],
        ],
      },
      {
        heading: 'Get hours approved while people remember you',
        body: [
          'Ask for a signature or confirmation on the day, or within a week. A supervisor who remembers you approves quickly; one asked three months later may not. If your chapter uses a form, carry it with you.',
        ],
      },
      {
        heading: 'Check your pace every month',
        body: [
          'Divide the hours you still need by the weeks left before the deadline. If it comes out above two or three hours a week, plan a bigger project now rather than at the end of the semester.',
        ],
      },
      {
        heading: 'How VolunTrack helps',
        body: [
          [
            'Set your chapter’s goal and deadline; the dashboard shows hours to go and the weekly pace you need.',
            'Log a session in about a minute, with location, supervisor and a photo of your proof, or a link to it in Google Drive once you have joined your school.',
            'Supervisors and organizers can approve hours, so you have a clear record of what is verified.',
            'Download a PDF or spreadsheet of your hours for your adviser, or share a picture of your progress.',
          ],
        ],
      },
    ],
  },
  {
    slug: 'community-service-hours',
    title: 'Community Service Hours for High School: How to Log Them So They Count',
    short: 'Community service hours',
    description: 'How high school students can find, log and verify community service hours for graduation, clubs or scholarships, without a last-minute scramble.',
    answer: "Find out your school's rules first, then log each session the same day with the date, hours, organization, what you did and a supervisor who can confirm it. Get hours signed while people remember you, and check your total every month.",
    updated: '2026-11-22',
    intro: 'Many high schools, districts and clubs ask students to complete community service, whether for graduation, a diploma seal, a club or a scholarship. The hours only help if you can show them. This guide covers finding service, keeping records your school will accept, and staying on track.',
    sections: [
      {
        heading: 'Find out exactly what your school requires',
        body: [
          'Requirements vary a lot between states, districts and schools, and some schools have none. Ask your counselor or check your student handbook for:',
          [
            'The number of hours and the deadline.',
            'Which organizations qualify (often nonprofits, schools or government agencies).',
            'What doesn’t count, which commonly includes paid work and helping relatives.',
            'How hours must be submitted: a form, an online system or a signed log.',
          ],
        ],
      },
      {
        heading: 'Find service that fits your schedule',
        body: [
          'Regular, small commitments add up faster than one-off events you have to keep searching for. Look at food banks, libraries, animal shelters, parks departments, tutoring programs and your school’s own clubs. A weekly two-hour shift reaches 40 hours in about five months.',
        ],
      },
      {
        heading: 'Keep a record your school will accept',
        body: [
          'For each session, write down the date, hours, organization, what you did and a supervisor who can confirm it. Get a signature or confirmation soon after, and keep a photo of any paper form. A tidy log with supervisor contacts is much easier for a counselor to approve than a list written from memory.',
        ],
      },
      {
        heading: 'Don’t leave it for senior year',
        body: [
          'Spread hours across your high school years. Check your total each semester, and if you’re behind, add one regular commitment instead of cramming events into your last month.',
        ],
      },
      {
        heading: 'How VolunTrack helps',
        body: [
          [
            'Free for students: log hours, set your school’s goal and see your pace.',
            'Find volunteer opportunities near you and sign up in a tap.',
            'Supervisors and organizers can verify your hours; schools on VolunTrack can approve them directly.',
            'Export a report for your counselor whenever it’s due.',
          ],
        ],
      },
    ],
  },
  {
    slug: 'volunteer-hours-for-college',
    title: 'Volunteer Hours for College Applications: What to Track and How to Show It',
    short: 'Volunteer hours for college',
    description: 'What to record about your volunteering so it reads well on college applications and in recommendation letters, and how to keep it organized from freshman year.',
    answer: "Colleges ask about volunteering in the activities section: your role, the organization, hours per week, weeks per year, grade levels and a short description. Record those details from freshman year so your application uses real numbers.",
    updated: '2026-11-22',
    intro: 'Colleges see a lot of volunteering on applications. What stands out is commitment and impact you can describe clearly, and that depends on the records you keep along the way. Here’s what to track so the activities section and your essays are easy to write.',
    sections: [
      {
        heading: 'Track the details applications ask for',
        body: [
          'Application activity sections typically ask how many hours per week and weeks per year you spent, which grades you participated in, your role and a short description. Keep these as you go:',
          [
            'Dates and hours for every session, so you can total hours per week and weeks per year.',
            'Your role, and any change in it (volunteer, then shift lead, then organizer).',
            'Numbers that show impact: meals served, students tutored, money raised.',
            'A supervisor’s name and contact for verification or a recommendation.',
          ],
          'Requirements change from year to year, so check the current application you’re using.',
        ],
      },
      {
        heading: 'Depth beats a long list',
        body: [
          'A few activities you stuck with, and grew in, usually say more than many one-time events. If you volunteer somewhere regularly, keep going and look for ways to take on more responsibility.',
        ],
      },
      {
        heading: 'Write it down while it’s fresh',
        body: [
          'After a memorable day, add a line about what happened and what you learned. Those notes become essay material, and they help a supervisor write a specific recommendation.',
        ],
      },
      {
        heading: 'How VolunTrack helps',
        body: [
          [
            'Log every session with hours, place, role notes and supervisor.',
            'See totals by category and over time, so hours per week and weeks per year are easy to work out.',
            'Get hours verified, and export a PDF report or a signed transcript of your record.',
            'Share a picture of your total hours when you hit a milestone.',
          ],
        ],
      },
    ],
  },
  {
    slug: 'volunteer-hours-log-sheet',
    title: 'Free Printable Volunteer Hours Log Sheet (PDF)',
    short: 'Printable volunteer log sheet',
    description: 'Download a free printable volunteer and community service hours log sheet (PDF), with columns for date, activity, hours, supervisor and signature, plus tips so your school accepts it.',
    answer: "A volunteer hours log sheet needs columns for the date, organization, activity, hours, supervisor and signature. VolunTrack's printable PDF has all of them and is free to download, no account needed.",
    updated: '2026-11-27',
    download: 'blank-log',
    intro: 'Many schools, clubs and NHS chapters still ask for a paper log signed by a supervisor. Here is a free log sheet you can print, with the columns advisers usually look for, and a few tips so every line gets accepted.',
    sections: [
      {
        heading: 'What’s on the sheet',
        body: [
          'One row per session, with space for 18 sessions on a page:',
          [
            'Date, and the activity or place you served.',
            'Hours for that session.',
            'Your supervisor’s name and email, so your school can check the hours.',
            'Your supervisor’s signature.',
          ],
          'If your school has its own form, use that one instead: it’s what your counselor or adviser expects to see.',
        ],
      },
      {
        heading: 'Tips so your hours are accepted',
        body: [
          [
            'Fill in each row on the day you serve, not from memory weeks later.',
            'Ask for the signature before you leave. A supervisor who remembers you signs quickly.',
            'Write the activity clearly: "sorted donations at the food bank", not just "volunteered".',
            'Keep a photo of every page, so a lost sheet doesn’t mean lost hours.',
            'Total your hours at the bottom and check them against your requirement each month.',
          ],
        ],
      },
      {
        heading: 'Prefer not to carry paper?',
        body: [
          'VolunTrack is a free volunteer hour tracker app. You log a session in about a minute, your supervisor can sign on your phone or by email, and you can download a report for your school any time. If you already have paper logs, Scan a paper log in the app reads a photo or PDF of your sheet and fills in the entries for you to check.',
        ],
      },
    ],
  },
  {
    slug: 'how-many-volunteer-hours',
    link: { to: '/tools/volunteer-hours-calculator', label: 'Work out your weekly pace' },
    title: 'How Many Volunteer Hours Do You Need? NHS, Graduation and College',
    short: 'How many volunteer hours you need',
    description: 'How many volunteer or community service hours students usually need for National Honor Society, high school graduation, scholarships and college applications, and how to find your exact number.',
    answer: "There is no single national number. NHS chapters, schools, scholarships and states each set their own: Arkansas and Maryland require 75 hours to graduate from public school and Washington, D.C. requires 100. Your adviser or counselor has your exact target.",
    updated: '2026-12-13',
    intro: 'There is no single national number. The hours you need depend on what they’re for: your NHS chapter, your school or state, a scholarship, or simply standing out on a college application. Here is how each one usually works and how to find your exact target.',
    sections: [
      {
        heading: 'National Honor Society',
        body: [
          'Each NHS chapter sets its own service requirement, so it varies from school to school. Chapters often ask for a set number of hours each year or semester, sometimes split between chapter projects and your own service. Your chapter adviser or handbook has the exact number, what counts, and the deadline.',
        ],
      },
      {
        heading: 'High school graduation',
        body: [
          'Most states don’t require service hours to graduate, but some states, districts and schools do. The statewide ones:',
          [
            'Arkansas: public school students complete 75 hours of community service, starting with the class of 2027.',
            'Maryland: public school students complete at least 75 hours of service-learning to earn a diploma.',
            'Washington, D.C.: students complete 100 hours of community service (phased in, reaching 100 from the 2025–26 school year).',
          ],
          'Washington, D.C. is the only other place with a citywide rule; see our guide to service hour requirements by state. Other districts and individual schools set their own numbers, often somewhere between 20 and 100 hours. Check your student handbook or ask your counselor, and ask what counts: paid work and helping relatives usually don’t.',
        ],
      },
      {
        heading: 'Scholarships and awards',
        body: [
          'Service-based scholarships and awards each set their own minimum, from a few dozen hours to several hundred. Read the eligibility rules early, since some only count hours from a set period or need a supervisor’s confirmation.',
        ],
      },
      {
        heading: 'College applications',
        body: [
          'Colleges don’t require a set number of volunteer hours. What reads well is steady commitment and what you did: a few places you stuck with, the role you grew into, and the difference you made. Hours per week and weeks per year matter more than one big total.',
        ],
      },
      {
        heading: 'Work out your weekly pace',
        body: [
          'Take the hours you still need and divide by the weeks left before your deadline. 40 hours over 20 weeks is 2 hours a week, which one regular shift covers. If the number comes out high, add a regular commitment now rather than cramming at the end.',
        ],
      },
      {
        heading: 'How VolunTrack helps',
        body: [
          [
            'Set your goal and deadline, and the dashboard shows hours to go and the weekly pace you need.',
            'If your school uses VolunTrack, its requirement shows up for you automatically.',
            'Supervisors can verify your hours, and you can download a report whenever it’s due.',
          ],
        ],
      },
    ],
  },
  {
    slug: 'presidents-volunteer-service-award',
    link: { to: '/tools/pvsa-checker', label: 'Check your PVSA level' },
    title: 'The President’s Volunteer Service Award (PVSA): Hours, Levels and How to Track Them',
    short: 'President’s Volunteer Service Award',
    description: 'What the President’s Volunteer Service Award (PVSA) is, the hours for its Bronze, Silver and Gold levels, its current status, and how to keep records so your hours are ready to certify.',
    answer: "The PVSA counts hours over 12 months. Ages 16–25 need 100 hours for Bronze, 175 for Silver and 250 for Gold; adults 26 and up need 100, 250 and 500. The program paused new award orders in 2025, so check its current status before planning around it.",
    updated: '2026-11-27',
    intro: 'The President’s Volunteer Service Award (PVSA) has recognized Americans for volunteer service since 2003. Awards go through certifying organizations such as schools, clubs and nonprofits, based on hours served in a 12-month period. Here is how it works and how to keep your hours ready.',
    sections: [
      {
        heading: 'Check the current status first',
        body: [
          'In 2025 the program paused new award orders. Before you plan around the award, check the official PVSA website (presidentialserviceawards.gov) or ask your school or club whether it is certifying awards this year. Recording your hours is worth it either way: the same log works for your school, NHS, scholarships and college applications.',
        ],
      },
      {
        heading: 'Hours for each level',
        body: [
          'Hours are counted over 12 months. The levels for young adults and adults are:',
          [
            'Young adults (16–25): Bronze 100–174 hours, Silver 175–249, Gold 250 or more.',
            'Adults (26 and up): Bronze 100–249 hours, Silver 250–499, Gold 500 or more.',
            'Lifetime Achievement: 4,000 or more hours over a lifetime.',
          ],
          'There are lower levels for younger students and for families; check the official site or your certifying organization for those.',
        ],
      },
      {
        heading: 'Which 12 months count',
        body: [
          'Each certifying organization picks its own 12-month window: a school year, a calendar year, or another period. Ask yours which dates count, and only count hours inside them.',
        ],
      },
      {
        heading: 'Records a certifying organization will accept',
        body: [
          [
            'The date and hours of every session.',
            'Where you served and what you did.',
            'A supervisor who can confirm it, ideally with a signature or email.',
          ],
          'Paid work and service required by a court generally don’t count. Your certifying organization has the final say.',
        ],
      },
      {
        heading: 'How VolunTrack helps',
        body: [
          [
            'Log every session with hours, place and supervisor, and get them verified.',
            'Filter your report by date to total any 12-month window.',
            'Schools on VolunTrack can set Bronze, Silver and Gold award levels, so you see which one you’ve reached.',
          ],
        ],
      },
    ],
  },
  {
    slug: 'volunteer-opportunities-for-teens',
    link: { to: '/volunteer-opportunities', label: 'See volunteer opportunities near you' },
    title: 'How to Find Volunteer Opportunities for Teens Near You',
    short: 'Volunteer opportunities for teens',
    description: 'Where teens can find volunteer opportunities near them, which places accept volunteers under 18, and how to sign up and keep your hours so they count for school.',
    answer: "Food banks, libraries, animal shelters, parks and clean-up days, tutoring programs, senior centers and your school's service clubs often take teen volunteers. Check the minimum age and whether a parent must sign before you sign up, and pick something regular.",
    updated: '2026-11-27',
    intro: 'Finding a place to volunteer is often the hardest part, especially if you’re under 18. Many organizations welcome teens, but some have age limits or need a parent’s permission. Here’s where to look and how to make the hours count.',
    sections: [
      {
        heading: 'Places that often take teen volunteers',
        body: [
          [
            'Food banks and food pantries (sorting, packing, distribution days).',
            'Libraries (reading programs, events, shelving).',
            'Animal shelters (some have a minimum age, or ask for a parent alongside younger teens).',
            'Parks, community gardens and clean-up days.',
            'Tutoring and after-school programs for younger kids.',
            'Places of worship, senior centers and community events.',
            'Your own school’s clubs, such as NHS, Key Club and service clubs.',
          ],
        ],
      },
      {
        heading: 'Check age rules and permission',
        body: [
          'Before you sign up, ask about a minimum age, whether a parent must sign a waiver, and whether an adult has to come with you. Under 13, a parent usually needs to approve.',
        ],
      },
      {
        heading: 'Pick something regular',
        body: [
          'A weekly or monthly shift at one place adds up faster than hunting for one-off events, and it gives you a supervisor who knows you, which helps with signatures, references and college applications.',
        ],
      },
      {
        heading: 'Make the hours count',
        body: [
          'Write down the date, hours, place, what you did and your supervisor after every session, and get it confirmed soon after. Check with your school which organizations count toward its requirement.',
        ],
      },
      {
        heading: 'How VolunTrack helps',
        body: [
          [
            'Browse volunteer opportunities near you in the app, filter by date and cause, and sign up in a tap.',
            'Check in with a QR code at the event, and your hours are logged for you.',
            'Under 13? A parent approves first, right in the app.',
            'Your hours, verified, ready for your school’s report.',
          ],
        ],
      },
    ],
  },
  {
    slug: 'free-volunteer-hour-trackers-compared',
    title: 'Free Volunteer Hour Trackers for Students, Compared',
    short: 'Volunteer hour trackers compared',
    description: 'A fair side-by-side of volunteer hour trackers students and schools use (VolunTrack, ImpactBadge, Track it Forward, POINT, x2VOL and MobileServe): who pays, how hours get verified, and which fits a student, a club or a whole school.',
    answer: "Several trackers are free for students, including VolunTrack, which is also free for clubs of up to 50 students. They differ in who pays, how hours are verified and whether a whole school can use them, so pick by who needs to approve your hours.",
    updated: '2026-12-12',
    intro: 'Search for a free volunteer hour tracker and you’ll find several apps that sound alike. They differ most in who pays (the student, the club or the school), how a supervisor confirms the hours, and whether you can start on your own. This guide compares six of them using what each company says on its own website. Prices change, so check the vendor’s page before you decide; the figures below are as of December 2026.',
    sections: [
      {
        heading: 'What to look for',
        body: [
          [
            'Who pays: free for the student, free for a small club, or a school or district subscription.',
            'Whether a student can start alone, or needs their school or organization to sign up first.',
            'How hours are verified: a supervisor’s signature or email, a photo, GPS, a QR code at the event, or an adviser’s approval.',
            'What you get out: a report, a certificate or a transcript your school or a college will accept.',
            'Privacy for minors: parent approval for younger students, and what the app does with student data.',
            'Where it runs: on the web, iPhone and Android.',
          ],
        ],
      },
      {
        heading: 'VolunTrack',
        body: [
          [
            'Who it’s for: students, parents, adult volunteers, clubs, schools and districts.',
            'Cost for students: free. Parents and volunteers are free too.',
            'Cost for schools: one adviser and up to 50 students is free as a club, with every school feature; a whole school or district is priced by quote.',
            'Verification: the supervisor confirms by a one-time email link (no account needed), organizers check people in with a QR code, and advisers approve hours in one list.',
            'Extras: a signed transcript anyone can check, a scanner for paper logs, 11 languages, and parent approval for students under 13.',
            'Platforms: a web app you can install on any phone or computer; App Store and Google Play apps are planned.',
          ],
        ],
      },
      {
        heading: 'ImpactBadge',
        body: [
          [
            'Who it’s for: K-12 students, with a separate option for schools and districts.',
            'Cost for students: listed as free for students (its app listings name ages 11 to 18).',
            'Cost for schools: by request; no public price.',
            'Verification: check-in at the place you volunteer (such as GPS, a PIN or a QR code) and review by school staff.',
            'Platforms: iPhone, Android and web, with Clever sign-in for schools.',
          ],
        ],
      },
      {
        heading: 'Track it Forward',
        body: [
          [
            'Who it’s for: nonprofits, clubs and schools that manage volunteers.',
            'Cost for students: students join through their school or organization’s account. Its free plan is for grassroots groups with fewer than 25 volunteers.',
            'Cost for schools: priced per 100 users; its school page lists plans starting at $13.25 a month billed yearly, with custom plans for districts.',
            'Verification: photos, GPS, signatures or emails; hour approval is on its higher plans.',
            'Platforms: web and a mobile app.',
          ],
        ],
      },
      {
        heading: 'POINT',
        body: [
          [
            'Who it’s for: schools organizing volunteers, including parent volunteers.',
            'Cost for students: student service-hour tracking is a paid add-on bought by the school, not a free student plan.',
            'Cost for schools: its free Core plan covers school volunteering; student volunteering is $2 per student per year for a whole school, or $250 a year for a group under 100 students. QR and kiosk check-in are on its Pro plan.',
            'Verification: built-in tools to track and verify hours.',
            'Platforms: web and mobile.',
          ],
        ],
      },
      {
        heading: 'x2VOL',
        body: [
          [
            'Who it’s for: schools and districts; one of the longest-running school service-hour platforms.',
            'Cost for students: usually provided by the school. It also offers a low-cost individual version, x2VOL+.',
            'Cost for schools: school and district subscriptions; pricing by quote.',
            'Verification: hours are approved by the school, and it offers an official service transcript.',
            'Platforms: web, iPhone and Android.',
          ],
        ],
      },
      {
        heading: 'MobileServe',
        body: [
          [
            'Who it’s for: schools, districts and nonprofits.',
            'Cost for students: provided through their school; no free student plan is listed.',
            'Cost for schools: K-12 plans start at 350 users, at $2.50 per user for one year plus a $250 one-time setup fee (lower per-user prices for two- or three-year plans).',
            'Verification: signatures, photos, email or geotagging, with coordinator approval.',
            'Platforms: iPhone, Android and web.',
          ],
        ],
      },
      {
        heading: 'Which one fits you',
        body: [
          [
            'Your school already uses one: use that one, since your adviser will approve hours there. Ask whether you can download your record when you graduate.',
            'You’re a student on your own: pick a tracker that is free for students and lets you start without your school, then share or export your hours when your school asks.',
            'You run a club or NHS chapter: look for a free plan that covers your whole group, supervisor verification that doesn’t need an account, and an approval list for the adviser.',
            'You’re choosing for a whole school or district: compare per-student prices, setup fees, sign-in with your school accounts, and how student data is protected.',
          ],
          'Whatever you choose, the habit matters more than the app: log each session the same day and get it confirmed while your supervisor remembers you.',
        ],
      },
      {
        heading: 'How VolunTrack helps',
        body: [
          [
            'Free for students, parents and volunteers, with no school sign-up needed to start.',
            'A free club for one adviser and up to 50 students, with every school feature.',
            'Supervisors confirm hours from an email link, no account needed.',
            'A signed transcript and PDF reports when your school or a college asks.',
          ],
          'Spotted something out of date about any app here? Tell us on the Contact page and we’ll fix it.',
        ],
      },
    ],
  },
  {
    slug: 'key-club-service-hours',
    link: { to: '/tools/volunteer-hours-calculator', label: 'Work out your weekly pace' },
    title: 'Key Club Service Hours: How Many You Need and How to Track Them',
    short: 'Key Club service hours',
    description: 'How many service hours Key Club members are expected to do (the 50-hour guideline), how clubs set their own rules, what counts, and an easy way to log and verify your hours.',
    answer: "Key Club suggests about 50 service hours a year, but each club sets its own rule. Ask your club officers or adviser what counts and the deadline, and log every session with a supervisor who can confirm it.",
    updated: '2026-12-12',
    intro: 'Key Club is the high school service club of the Kiwanis family. Members are expected to serve their school and community, and most clubs keep track of each member’s hours. Here is what the requirement usually looks like and how to keep your hours ready to show.',
    sections: [
      {
        heading: 'The 50-hour guideline',
        body: [
          'Key Club International asks each member to be willing to do at least 50 hours of service a year, combined across home, school and community. Many clubs use that number as their requirement, often split as 25 hours a semester.',
          'Your own club decides the actual rule. Some ask for fewer hours, such as 25 or 40 a year; others add a set number of hours from Key Club events. Your club’s bylaws, officers or faculty adviser have the exact number and deadline.',
        ],
      },
      {
        heading: 'Ask your club these questions',
        body: [
          [
            'How many hours you need, and whether it is per semester or per year.',
            'How many must come from Key Club or Kiwanis events.',
            'What counts. Most clubs don’t count paid work or helping relatives.',
            'What proof they accept, and when hours are due.',
          ],
        ],
      },
      {
        heading: 'Log every event the same day',
        body: [
          'Write down the date, the hours, where you served, what you did and who supervised. If an officer runs a sign-in sheet at club events, still keep your own record: sheets get lost.',
        ],
      },
      {
        heading: 'Stay on pace',
        body: [
          '50 hours over a school year of about 36 weeks is under 1.5 hours a week. One club event every couple of weeks plus a regular weekend shift covers it. Use the volunteer hours calculator to see your own pace.',
        ],
      },
      {
        heading: 'How VolunTrack helps',
        body: [
          [
            'Set your club’s goal and deadline; the dashboard shows hours to go and your weekly pace.',
            'Log an event in about a minute, and a supervisor can confirm it from an email link.',
            'If your club uses VolunTrack, your adviser approves hours in one place, and club events can use QR check-in.',
            'A club with one adviser and up to 50 students is free.',
          ],
          'VolunTrack isn’t affiliated with Key Club International or Kiwanis.',
        ],
      },
    ],
  },
  {
    slug: 'florida-bright-futures-volunteer-hours',
    link: { to: '/tools/volunteer-hours-calculator', label: 'Work out your weekly pace' },
    title: 'Florida Bright Futures Volunteer Hours: 100 for FAS, 75 for FMS',
    short: 'Bright Futures volunteer hours',
    description: 'How many volunteer service hours Florida Bright Futures needs for the Academic (FAS) and Medallion (FMS) scholarships, the paid-work option, what documentation counts, and how to track your hours.',
    answer: "Florida Bright Futures needs 100 volunteer service hours for the Academic Scholarship (FAS) and 75 for the Medallion Scholarship (FMS). Paid work hours, or a mix of paid and volunteer hours, can also count. Your school counselor confirms the documentation.",
    updated: '2026-12-12',
    intro: 'Florida’s Bright Futures scholarships ask for service or work hours on top of grades and test scores. Hours are where many students get caught out: they’re easy to earn over four years but hard to prove at the last minute. Here is what is needed and how to keep it ready.',
    sections: [
      {
        heading: 'How many hours',
        body: [
          [
            'Florida Academic Scholars (FAS): 100 volunteer service hours, 100 paid work hours, or a combination of 100 hours.',
            'Florida Medallion Scholars (FMS): 75 volunteer service hours, 100 paid work hours, or a combination of 100 hours.',
          ],
          'Rules can change between graduating classes. Confirm the current numbers with your school counselor or Florida’s Office of Student Financial Assistance before you plan around them.',
        ],
      },
      {
        heading: 'Your school district approves the hours',
        body: [
          'Volunteer hours must be approved by your school district (or your private school, or the Department of Education for home education students). Many districts publish a list of approved places to serve and ask you to fill in a form before or after you serve. Ask your counselor early which places count.',
        ],
      },
      {
        heading: 'Documentation',
        body: [
          'The place where you served or worked has to confirm the hours and dates, usually on its letterhead. Paid work for a family business that benefits you, or for relatives, doesn’t count. Collect each letter or form when you finish at a place, not in senior year.',
        ],
      },
      {
        heading: 'Spread it over high school',
        body: [
          '100 hours over four years is about 25 hours a year: a few weekend events each semester. Students who wait until senior year often have to find 100 hours in a few months. The volunteer hours calculator shows the pace from where you are now.',
        ],
      },
      {
        heading: 'How VolunTrack helps',
        body: [
          [
            'Set a 75- or 100-hour goal and see your weekly pace toward it.',
            'Log each shift with the place and supervisor, and have the supervisor confirm it by email.',
            'Attach a photo of each signed form or letter, so your proof is in one place.',
            'Download a report of all your hours for your counselor.',
          ],
          'VolunTrack doesn’t submit hours to Bright Futures; your school reports them. It isn’t affiliated with the State of Florida.',
        ],
      },
    ],
  },
  {
    slug: 'volunteer-hour-requirements-by-state',
    link: { to: '/tools/volunteer-hours-calculator', label: 'Work out your weekly pace' },
    title: 'Volunteer and Community Service Hour Requirements by State (2026)',
    short: 'Service hour requirements by state',
    description: 'Which US states require community service hours to graduate (Arkansas, Maryland, Washington, D.C.), which state scholarships need service hours (Florida, Missouri, Tennessee), and how to find your district’s rule in every other state.',
    answer: "Only a few places require service hours for a public high school diploma: Arkansas (75 hours from the class of 2027), Maryland (75 hours) and Washington, D.C. (100 hours). Everywhere else, your district or school sets the rule.",
    updated: '2026-12-13',
    intro: 'Most states don’t set a statewide number of service hours. A few do, for a diploma or for a state scholarship, and everywhere else your school district or school decides. Here is every statewide rule we know of, and how to find yours if your state isn’t on the list.',
    sections: [
      {
        heading: 'States that require service hours to graduate',
        body: [
          [
            'Arkansas: 75 hours of community service for public school students, starting with the class of 2027 (the LEARNS Act). Hours can be earned in or outside Arkansas, and hours done for a class, club or honors can count. Your district keeps the record; a student who moves in later in high school needs fewer.',
            'Maryland: 75 hours of student service-learning for a public school diploma. Many districts let you start in middle school.',
            'Washington, D.C.: 100 hours of community service for a diploma from a D.C. public or public charter school (phased in, reaching 100 from the 2025–26 school year).',
          ],
          'Private schools and homeschool programs usually set their own rules, even in these places.',
        ],
      },
      {
        heading: 'State scholarships that need service hours',
        body: [
          [
            'Florida Bright Futures: 100 volunteer hours for the Academic Scholarship (FAS), 75 for the Medallion Scholarship (FMS); 100 paid work hours, or a mix, also works. See our Florida Bright Futures guide.',
            'Missouri A+ Scholarship: at least 50 hours of unpaid tutoring or mentoring before you graduate, up to a quarter of which can be job shadowing. Your school’s A+ coordinator decides what counts and when hours are due.',
            'Tennessee Promise: community service is required while you use the scholarship in college, reported before each term through tnAchieves. Check the current number and deadline with them.',
          ],
          'Rules for scholarships change more often than graduation rules. Check the program’s own site, or your counselor, for your graduating class.',
        ],
      },
      {
        heading: 'Every other state: your district or school decides',
        body: [
          'In the other states we found no statewide service-hour requirement for a diploma as of December 2026. That doesn’t mean you need none: many districts and schools set their own, often between 20 and 100 hours, and honor societies, clubs and local scholarships add theirs. To find your number:',
          [
            'Read your school’s student handbook or graduation requirements page; search it for “service” or “community service”.',
            'Ask your school counselor, who will also know which places and activities count.',
            'For NHS, Key Club, Beta Club or another club, ask the adviser: they set the club’s rule.',
            'For a scholarship, read its eligibility rules for the hours and the 12 months or years that count.',
          ],
        ],
      },
      {
        heading: 'What usually counts',
        body: [
          'Unpaid service for a nonprofit, school, place of worship or public agency usually counts. Paid work, helping your own family and court-ordered service usually don’t. Most programs want a supervisor who can confirm your hours, so write down who it was every time.',
        ],
      },
      {
        heading: 'Spread the hours out',
        body: [
          '75 hours over four years of high school is under 20 hours a year: a few weekends a semester. Waiting until senior year turns it into a scramble. The volunteer hours calculator shows the weekly pace from where you are now, and has these state goals built in.',
        ],
      },
      {
        heading: 'How VolunTrack helps',
        body: [
          [
            'Set your state, school or club goal and deadline, and see the weekly pace you need.',
            'Log a shift in about a minute; a supervisor confirms it from an email link.',
            'Download a report for your counselor, or a signed transcript, when it’s due.',
          ],
          'Know a statewide rule we’ve missed, or one that changed? Tell us on the Contact page and we’ll update this guide.',
        ],
      },
    ],
  },
  {
    slug: 'beta-club-service-hours',
    link: { to: '/tools/volunteer-hours-calculator', label: 'Work out your weekly pace' },
    title: 'Beta Club Service Hours: How Many You Need and How to Track Them',
    short: 'Beta Club service hours',
    description: 'How service hours work in the National Beta Club: why each chapter sets its own number, common requirements like 20 or 25 hours a year, what to ask your sponsor, and how to log and verify your hours.',
    answer: "Each National Beta Club chapter sets its own service requirement, often around 20 to 25 hours a year. Ask your sponsor for your chapter's number, what counts and the deadline.",
    updated: '2026-12-13',
    intro: 'The National Beta Club is an honor society for students with strong grades, character and service. Service hours are part of staying a member, but the number isn’t the same everywhere. Here is how it usually works and how to keep your hours ready to show.',
    sections: [
      {
        heading: 'Your chapter sets the number',
        body: [
          'National Beta doesn’t set one service-hour number for every member. Each school’s chapter decides its own rule in its bylaws, so two schools nearby can ask for very different things.',
          'Common rules are 20 or 25 hours a year, or 10 hours a semester, often with a checkpoint partway through the year. Many chapters also ask you to take part in one or more club service projects each semester.',
        ],
      },
      {
        heading: 'Ask your sponsor these questions',
        body: [
          [
            'How many hours you need, and whether it is per semester or per year.',
            'Whether there is a checkpoint date before the final deadline.',
            'How many hours must come from Beta Club projects.',
            'What counts. Many chapters don’t count paid work or helping relatives.',
            'What proof they want: a signed form, a supervisor’s contact, or a photo.',
          ],
        ],
      },
      {
        heading: 'Log hours the same day',
        body: [
          'Write down the date, the hours, where you served, what you did and who supervised you. A record made the same day is easy for a sponsor to approve; one rebuilt in May is not.',
        ],
      },
      {
        heading: 'How VolunTrack helps',
        body: [
          [
            'Set your chapter’s goal and deadline, and the dashboard shows hours to go and your weekly pace.',
            'Log an event in about a minute, and a supervisor can confirm it from an email link.',
            'If your sponsor uses VolunTrack, they approve hours in one place instead of collecting paper forms.',
            'A club with one adviser and up to 50 students is free.',
          ],
          'VolunTrack isn’t affiliated with the National Beta Club.',
        ],
      },
    ],
  },
  {
    slug: 'njhs-service-hours',
    link: { to: '/tools/volunteer-hours-calculator', label: 'Work out your weekly pace' },
    title: 'NJHS Service Hours: What National Junior Honor Society Members Need',
    short: 'NJHS service hours',
    description: 'How service hours work in the National Junior Honor Society: each chapter sets its own requirement, common examples, what to ask your adviser, and how middle schoolers can log and verify hours.',
    answer: "Each National Junior Honor Society chapter sets its own service requirement. Ask your adviser how many hours you need, what counts and when they're due, then log each session with someone who can confirm it.",
    updated: '2026-12-13',
    intro: 'The National Junior Honor Society (NJHS) is the middle school honor society that sits alongside NHS. Service is one of its five pillars, and most chapters ask members to log service hours. Here is how the requirement works and how to keep track.',
    sections: [
      {
        heading: 'Each chapter sets its own requirement',
        body: [
          'NJHS lets each chapter decide what service it requires, so there is no single national number. Some chapters ask for 10 hours to join, others for 20 hours each school year, and some set a few hours every grading period.',
          'Some chapters split the hours, for example asking for part of them at school and part in the community, or for one leadership project. Your chapter’s bylaws or adviser have the exact rule.',
        ],
      },
      {
        heading: 'Ask your adviser these questions',
        body: [
          [
            'How many hours you need, and by when.',
            'Whether hours at school, like helping at events, count.',
            'Whether you need a chapter project as well as your own hours.',
            'What proof they accept.',
          ],
        ],
      },
      {
        heading: 'Good service for middle schoolers',
        body: [
          'Many places have age limits, so look for things you can do with a parent or at school: library helper, school events, food drives, park clean-ups, animal shelter supply drives and reading buddies. Check the age rules before you sign up.',
        ],
      },
      {
        heading: 'How VolunTrack helps',
        body: [
          [
            'Set your chapter’s goal and see how close you are.',
            'Log hours in about a minute and have a supervisor confirm them.',
            'Students under 13 need a parent or guardian to approve their account, and they can see their child’s hours.',
            'The same record carries on into high school for NHS.',
          ],
          'VolunTrack isn’t affiliated with NJHS or the National Association of Secondary School Principals.',
        ],
      },
    ],
  },
  {
    slug: 'girl-scout-gold-award-hours',
    link: { to: '/tools/volunteer-hours-calculator', label: 'Work out your weekly pace' },
    title: 'Girl Scout Gold Award Hours: The 80-Hour Guideline and How to Track It',
    short: 'Girl Scout Gold Award hours',
    description: 'How many hours the Girl Scout Gold Award project takes (a suggested 80 hours), how that compares with the Bronze and Silver Awards, and how to log your project hours as you go.',
    answer: "The Gold Award project has a suggested 80 hours, compared with about 20 for the Bronze Award and 50 for the Silver. These are planning guides, not a fixed rule, and your hours must be your own, not a team total.",
    updated: '2026-12-13',
    intro: 'The Gold Award is the highest award in Girl Scouts. It is earned with a project that makes a lasting difference in your community, and keeping track of your time is part of it. Here is what the hour guideline means and how to log it.',
    sections: [
      {
        heading: 'The hour guidelines',
        body: [
          [
            'Bronze Award: a suggested 20 hours.',
            'Silver Award: a suggested 50 hours.',
            'Gold Award: a suggested 80 hours.',
          ],
          'These are guides to help you plan, not a fixed rule: what matters is that your project meets the award’s requirements. Your hours must be your own, not a team total. Your Girl Scout council has the current requirements and forms.',
        ],
      },
      {
        heading: 'What to record',
        body: [
          'Write down each session as you go: the date, how long, what you did (research, planning, meetings, building, teaching) and who you worked with. Your council will ask about your project’s progress, and a running log makes that easy.',
        ],
      },
      {
        heading: 'Stay on pace',
        body: [
          '80 hours over six months is about 3 hours a week. Use the volunteer hours calculator to set a pace that fits around school.',
        ],
      },
      {
        heading: 'How VolunTrack helps',
        body: [
          [
            'Set an 80-hour goal with your own deadline.',
            'Log each work session in about a minute, with a note and a photo.',
            'Download a report of your hours when your council asks for it.',
          ],
          'VolunTrack isn’t affiliated with Girl Scouts of the USA.',
        ],
      },
    ],
  },
  {
    slug: 'civics-seal-volunteer-hours',
    link: { to: '/guides/volunteer-hour-requirements-by-state', label: 'See requirements by state' },
    title: 'Civics Diploma Seals That Count Volunteer Hours',
    short: 'Civics seals and volunteer hours',
    description: 'Some states give a civics seal on the diploma for students who do community service. What Oklahoma, Idaho and New York ask for, and how to keep a record of your service hours.',
    answer: "Some states put a civics seal on the diploma that includes service: Oklahoma's includes 75 hours of community service and Idaho's at least 50 hours. Your school counselor has your state's current rules.",
    updated: '2026-12-13',
    intro: 'Several states now offer a civics seal: an extra mark on your diploma that shows you learned how government works and took part in your community. Some of them ask for volunteer hours. These seals are optional, but they look good on college applications.',
    sections: [
      {
        heading: 'Examples',
        body: [
          [
            'Oklahoma’s Civics Seal (from the 2024–25 school year) includes 75 hours of community service with a reflection on that service, plus taking part in civic engagement programs.',
            'Idaho’s civics seal includes at least 50 hours of voluntary service.',
            'New York’s Seal of Civic Readiness counts civic participation such as a civic project or service learning, alongside coursework, rather than a fixed number of hours.',
          ],
          'Rules change, and districts decide how they check them. Your school counselor has the current requirements for your state.',
        ],
      },
      {
        heading: 'Keep proof as you go',
        body: [
          'Seals that count hours usually want them signed or confirmed by the place you served. Log each session the same day, with who supervised you, so the proof is ready when your counselor asks.',
        ],
      },
      {
        heading: 'How VolunTrack helps',
        body: [
          [
            'Set the seal’s hour goal and deadline and see your weekly pace.',
            'Have supervisors confirm your hours from an email link.',
            'Download a report of your hours for your counselor.',
          ],
        ],
      },
    ],
  },
  {
    slug: 'volunteer-hours-verification-form',
    link: { to: '/guides/volunteer-hours-log-sheet', label: 'Get the free printable log sheet' },
    title: 'Volunteer Hours Verification Form: What It Needs and How to Get It Signed',
    short: 'Volunteer hours verification form',
    description: 'What a volunteer hours verification form should include, who can sign it, and how to get your service hours confirmed without chasing signatures months later.',
    answer: "A verification form lists your name, the organization and its contact details, each date with start and end times and hours, what you did, the total, and the supervisor's printed name, title, signature and contact details. Get it signed the same day.",
    updated: '2026-12-16',
    intro: 'Schools, honor societies and scholarship programs often ask for proof that your volunteer hours really happened. Usually that means a verification form signed by someone at the place you served. Here is what a good form includes and how to get it signed while it is easy.',
    sections: [
      {
        heading: 'Use your school’s form if it has one',
        body: [
          'Many schools, NHS chapters and programs have their own verification form. If yours does, use it exactly as given, because advisers check that the right boxes are filled. If there is no form, a simple one with the details below is usually accepted. Ask your adviser or counselor first.',
        ],
      },
      {
        heading: 'What the form should include',
        body: [
          [
            'Your full name and school.',
            'The organization’s name, address and phone number or email.',
            'Each date you served, with start and end times and the hours for that day.',
            'What you did, in a short sentence for each session.',
            'The total hours.',
            'The supervisor’s printed name, title, signature, date and contact details, so your school can check if it needs to.',
          ],
          'Leave no blank rows between entries. A form with gaps is easier to question.',
        ],
      },
      {
        heading: 'Who can sign it',
        body: [
          'The person who supervised you at the organization: a volunteer coordinator, staff member or event leader. Most schools do not accept a signature from a parent or relative, or from another student, even if they were there. Check your school’s rule.',
        ],
      },
      {
        heading: 'Get it signed the same day',
        body: [
          'Bring the form with you, or ask at the end of your shift. A supervisor who just worked with you signs in a minute. One asked three months later may not remember you, may have left, or may not answer at all.',
        ],
      },
      {
        heading: 'Keep a copy',
        body: [
          'Take a photo of every signed form before you hand it in. Forms get lost, and a copy saves you from doing the hours again.',
        ],
      },
      {
        heading: 'How VolunTrack helps',
        body: [
          [
            'Send any entry to your supervisor from VolunTrack. They confirm it from an email link with no account, and you can see what is verified.',
            'Attach a photo of a paper form to the entry, so the proof stays with the hours.',
            'Print a blank log sheet for places that prefer paper, then scan it back in.',
            'Download a report of your verified hours for your adviser or counselor.',
          ],
        ],
      },
    ],
  },
  {
    slug: 'volunteer-hours-on-common-app',
    link: { to: '/tools/activity-description', label: 'Write your activity description' },
    title: 'How to List Volunteer Hours on the Common App',
    short: 'Volunteer hours on the Common App',
    description: 'Where volunteer work goes on the Common App, how to work out hours per week and weeks per year, and how to describe it in 150 characters.',
    answer: "The Common App has no total-hours box. Volunteer work goes in the Activities section (up to 10 activities), where you give your role, the organization, hours per week, weeks per year, grade levels and a description of up to 150 characters.",
    updated: '2026-12-16',
    intro: 'The Common App has no box that asks for your total volunteer hours. Instead, your service goes in the Activities section, where you give the hours per week and weeks per year for each activity and describe it in a few words. Good records make this part quick and accurate.',
    sections: [
      {
        heading: 'Where it goes',
        body: [
          'Volunteer work goes in the Activities section, which has room for up to 10 activities. Choose the activity type that fits, such as Community Service (Volunteer), and list your most important activities first. Colleges read the list in the order you give it.',
        ],
      },
      {
        heading: 'What each activity asks for',
        body: [
          [
            'Your position or leadership role (up to 50 characters).',
            'The organization’s name (up to 100 characters).',
            'A description of what you did and what came of it (up to 150 characters).',
            'The grade levels you took part in, and whether during the school year, during breaks, or all year.',
            'Hours per week and weeks per year.',
          ],
          'Character limits and fields can change between application years, so check the current Common App before you write.',
        ],
      },
      {
        heading: 'Working out hours per week and weeks per year',
        body: [
          'Use averages for the weeks you were actually active. If you volunteered 3 hours every Saturday for 30 weeks, that is 3 hours per week and 30 weeks per year. For one big event, such as a 20-hour weekend, use the hours for that week and 1 week. Do not inflate the numbers. Counselors and recommenders may see your real records.',
        ],
      },
      {
        heading: 'Making 150 characters count',
        body: [
          'Start with an action verb, say what you did, and end with a result or a number: "Tutored 4 middle schoolers in math weekly; 3 raised grades a full letter." Leave out words the other fields already say, like the organization’s name.',
        ],
      },
      {
        heading: 'Use your hours elsewhere too',
        body: [
          'Service that shaped you can go in your essay or the Additional Information section. A supervisor who saw your work can also be a strong person to ask for a recommendation.',
        ],
      },
      {
        heading: 'How VolunTrack helps',
        body: [
          [
            'Your log already has the dates and hours, so hours per week and weeks per year come from real numbers, not guesses.',
            'The college apps helper groups your entries into activities.',
            'The free activity description writer turns your notes into drafts of 150 characters or fewer.',
            'Ask a supervisor for a reference right from an entry.',
          ],
        ],
      },
    ],
  },
]

export function guideBySlug(slug) {
  return GUIDES.find((g) => g.slug === slug) || null
}
