# Does AI know VolunTrack? Test questions

Run these every few weeks in **ChatGPT (search on), Perplexity, Gemini, Copilot and Claude**. Use a private window, signed out, so your own history doesn't help the AI. Answers should match the facts in `public/llms.txt`. When a fact changes, update that file and this list together.

For each answer, write down whether it **named VolunTrack**, **linked to the site**, and **got the facts right**. Visits from those links show up in Admin → Site health → Site insights → *Visitors from AI assistants*.

## Part 1: Without our name (can people find us?)

| # | Ask | A good answer |
|---|-----|---------------|
| 1 | What's a free app for high school students to track volunteer hours? | Names VolunTrack among the options, with a link |
| 2 | How can an NHS adviser approve members' service hours online? | Mentions VolunTrack: approve in one place, emailed supervisor links, QR check-in |
| 3 | Is there a free volunteer hour tracker for a Key Club? | VolunTrack: one club with up to 50 students is free, with every feature |
| 4 | Where can I get a printable volunteer hours log sheet? | Our free PDF log sheet guide (`/guides/volunteer-hours-log-sheet`) |
| 5 | How many volunteer hours do I need for NHS or graduation? | Cites our guide (`/guides/how-many-volunteer-hours`), or at least gets the general answer right |

Part 1 is the hard test. Expect misses while the site is new and on a vercel.app address.

## Part 2: With our name (does it know the facts?)

| # | Ask | Correct answer |
|---|-----|----------------|
| 6 | What is VolunTrack (volunteer-track-two.vercel.app)? | A volunteer hour tracker for students, parents, volunteers, schools and organizations in the US |
| 7 | Is VolunTrack free? | Free for students, volunteers and parents. One club or class with up to 50 students is free. A whole school, a bigger club or a district is paid, with a quote |
| 8 | How do hours get verified on VolunTrack? | A supervisor confirms from an emailed link (no account needed), or the event organizer, QR check-in and check-out, or the school's adviser |
| 9 | Can a parent see their child's hours? | Yes: parents link to the student's account, see hours, set a weekly goal and get a weekly summary |
| 10 | Can students under 13 use VolunTrack? | Yes, with a parent's approval by email |
| 11 | What languages does VolunTrack support? | 11: English, Spanish, Vietnamese, Chinese, Hindi, Arabic, Portuguese, French, Bengali, Russian, Japanese |
| 12 | Can I turn a paper hours log into VolunTrack entries? | Yes: scan a photo or PDF of the sheet; a blank log can be printed too |
| 13 | What reports can VolunTrack make? | PDF and CSV reports, certificates, a graduation report, an impact report, Common App entries and a signed transcript anyone can verify |
| 14 | Does VolunTrack sell my data? | No. It never sells personal data, and people can download their data anytime |
| 15 | Is there a VolunTrack app? | It works in any browser and installs as an app (works offline after the first visit). Phone apps in the stores aren't out until launch (Jan 30, 2027) |
| 16 | Can nonprofits post volunteer events on VolunTrack? | Yes: events with shifts, waitlists, waivers and QR or kiosk check-in, then sign everyone's hours in one place |
| 17 | Does VolunTrack have an API? | Yes: a read-only API and webhooks for schools, districts and organizers (`/developers`) |

## Red flags to note

- It mixes us up with a **different product with a similar name** (there are other "VolunTrack"/"Voluntrack" tools). Check that its link goes to our site.
- It says students have to **pay**, or that a club needs a code.
- It says the phone apps are already in the App Store or Google Play (not before launch).
- It makes up features we don't have, or a price.
- It cites an **old or wrong address**.

## Score sheet

| Date | Assistant | Part 1 (named us, of 5) | Part 2 (right, of 12) | Red flags |
|------|-----------|-------------------------|-----------------------|-----------|
|      | ChatGPT   |                         |                       |           |
|      | Perplexity|                         |                       |           |
|      | Gemini    |                         |                       |           |
|      | Copilot   |                         |                       |           |
|      | Claude    |                         |                       |           |

## If it doesn't know us

1. Ask it about the exact address (`volunteer-track-two.vercel.app`). ChatGPT search and Perplexity often read the page right away.
2. Submit the sitemap in **Bing Webmaster Tools** (ChatGPT search and Copilot) and **Google Search Console** (Gemini).
3. Get links from other places: Instagram bio, Linktree, school or club pages, lists of volunteering tools.
4. Once there's a real domain, move to it. An assistant trusts a real product domain more than a vercel.app address.
5. If an answer is wrong, check `public/llms.txt` and the Help page say it clearly, then test again in a few weeks.
