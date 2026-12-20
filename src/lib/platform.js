import { Capacitor } from '@capacitor/core'

// True inside the Android/iOS apps (Capacitor), false on the website. The
// apps share every page with the site, so this is the single switch for the
// few places where an app should look or behave like an app rather than a
// web page — the website must render exactly as it did without it.
export const isNativeApp = Capacitor.isNativePlatform()

// True when the device has a touchscreen to sign or draw on. `any-pointer`,
// not `pointer`: an iPad with a Magic Keyboard reports its trackpad as the
// primary pointer, but the screen still takes a finger.
export const isTouchDevice = isNativeApp ||
  (typeof window !== 'undefined' && !!window.matchMedia?.('(any-pointer: coarse)').matches)

// Called once at boot, before React renders. Marks <html> so CSS can scope
// app-only rules under `.native-app`, and turns off pinch-zoom, which a web
// page needs for accessibility but an app's fixed-size UI does not.
export function applyNativeAppChrome() {
  if (!isNativeApp) return
  document.documentElement.classList.add('native-app')
  const viewport = document.querySelector('meta[name="viewport"]')
  if (viewport) {
    viewport.setAttribute(
      'content',
      'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover',
    )
  }
}

// Dispatched on window when Android's Back button is pressed. Something that
// should close first — a sheet, a dialog — calls preventDefault() on it.
export const APP_BACK_EVENT = 'voluntrack:app-back'

// Status bar, Back button and splash screen, once React has painted the first screen.
// Plugins are loaded on demand so the website never downloads them.
export async function startNativeApp() {
  if (!isNativeApp) return
  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar')
    // Style.Dark = light text, for the app's dark background.
    await StatusBar.setStyle({ style: Style.Dark })
    if (Capacitor.getPlatform() === 'android') {
      await StatusBar.setBackgroundColor({ color: '#071117' })
    }
  } catch { /* cosmetic — never block startup on it */ }
  try {
    // Android's Back button. Without a listener Capacitor just closes the app,
    // from any page. An open sheet gets first refusal (it cancels
    // APP_BACK_EVENT); then Back walks the page history, and only on the home
    // page does it leave the app.
    const { App } = await import('@capacitor/app')
    // The home-screen widget and app shortcuts open voluntrack://app/<path>
    // (#519, #1567), and a tapped link to the website opens the app (#1665):
    // go to that page, on a cold start (getLaunchUrl) or while running
    // (appUrlOpen).
    const openAppUrl = (url) => {
      const path = appPathFromUrl(url)
      if (!path) return
      if (window.location.pathname + window.location.search + window.location.hash === path) return
      window.history.pushState({}, '', path)
      window.dispatchEvent(new PopStateEvent('popstate'))
    }
    await App.addListener('appUrlOpen', ({ url }) => openAppUrl(url))
    App.getLaunchUrl().then((launch) => openAppUrl(launch?.url)).catch(() => {})
    await App.addListener('backButton', ({ canGoBack }) => {
      const claimed = !window.dispatchEvent(new Event(APP_BACK_EVENT, { cancelable: true }))
      if (claimed) return
      if (canGoBack && window.location.pathname !== '/') window.history.back()
      else App.exitApp()
    })
  } catch { /* Back then keeps Capacitor's default of closing the app */ }
  try {
    // Hiding as soon as this runs would uncover an empty page: render() has
    // only been queued, and the bundle is still loading on a cold start.
    await whenRootPainted()
    const { SplashScreen } = await import('@capacitor/splash-screen')
    await SplashScreen.hide()
  } catch { /* launchShowDuration in capacitor.config.json hides it anyway */ }
}

// Resolves once React has put something in #root and the browser has painted it.
function whenRootPainted() {
  return new Promise((resolve) => {
    const root = document.getElementById('root')
    const painted = () => requestAnimationFrame(() => requestAnimationFrame(resolve))
    if (!root || root.firstElementChild) return painted()
    const observer = new MutationObserver(() => {
      if (!root.firstElementChild) return
      observer.disconnect()
      painted()
    })
    observer.observe(root, { childList: true })
  })
}

// A light "success" tap for moments worth feeling — saving hours, finishing
// something. No-op on the website.
export async function hapticSuccess() {
  if (!isNativeApp) return
  try {
    const { Haptics, NotificationType } = await import('@capacitor/haptics')
    await Haptics.notification({ type: NotificationType.Success })
  } catch { /* haptics are optional */ }
}

// The page inside the app for a URL the app was opened with, or null.
//   voluntrack://app/<path>?<query>  — the widget and app shortcuts (#519, #1567)
//   https://<the website>/<path>     — a tapped link to the site (#1665); /api
//                                      pages are the server's, not the app's
export function appPathFromUrl(url, siteUrl = import.meta.env?.VITE_SITE_URL) {
  const text = String(url || '')
  const custom = /^voluntrack:\/\/app(\/[\w/-]*)?(\?[\w=&-]*)?$/.exec(text)
  if (custom) return (custom[1] || '/') + (custom[2] || '')
  let u
  let site
  try { u = new URL(text); site = new URL(siteUrl) } catch { return null }
  if (u.protocol !== 'https:' || u.host !== site.host) return null
  if (u.pathname === '/api' || u.pathname.startsWith('/api/') || u.pathname.startsWith('/.well-known/')) return null
  return u.pathname + u.search + u.hash
}
