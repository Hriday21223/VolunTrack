# Build settings for the native Android/iOS apps: `npm run build:app`
# (vite build --mode app, then cap sync). Committed on purpose — every value
# here is public and already ships in the website's JavaScript. Never put a
# secret in this file.
#
# The app serves its bundle from https://localhost (Android) or
# capacitor://localhost (iOS), so the relative /api the website uses would
# point at the phone itself — it needs the website's full /api address,
# which the website passes on to the backend (#1388).
VITE_API_URL=https://volunteer-track-two.vercel.app/api
VITE_SITE_URL=https://volunteer-track-two.vercel.app
VITE_TURNSTILE_SITE_KEY=0x4AAAAAAFJoD8JyFF_Ev4rC
# Phone notifications (#603, #1688): on now that Android has its Firebase
# settings; iPhones get them once the APNs key is on the backend.
VITE_NATIVE_PUSH=1
