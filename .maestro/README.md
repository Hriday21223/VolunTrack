# Phone-app robot (#1581)

Maestro flows that `.github/workflows/app-check.yml` runs on an iPhone
simulator and an Android emulator, against the live server:

- `1-opens.yaml`: the app opens to the welcome screen (not stuck on the logo).
- `2-sign-in.yaml`: the robot account (`MONITOR_EMAIL`) signs in and the main
  tabs open without an error screen.

The workflow builds the app with `VITE_MONITOR_KEY` so the robot's own build
signs in without the CAPTCHA (only for the robot's account, see
`turnstileUnlessMonitor`). That build is never uploaded anywhere.

Run one locally with a simulator open:
`maestro test -e EMAIL=… -e PASSWORD=… .maestro/2-sign-in.yaml`
