import { Capacitor, registerPlugin } from '@capacitor/core'

// Locks the phone or tablet to a check-in kiosk (#1585) so volunteers can't
// leave it: Guided Access on iPhone and iPad (KioskLockPlugin in
// ios/App/App/SceneDelegate.swift), app pinning on Android
// (KioskLockPlugin.java). Only in the apps; the website has nothing like it.
const KioskLock = registerPlugin('KioskLock')
export const kioskPlatform = Capacitor.getPlatform()
export const kioskLockSupported = kioskPlatform === 'ios' || kioskPlatform === 'android'

const OFF = { supported: false, active: false }

export async function kioskLockStatus() {
  if (!kioskLockSupported) return OFF
  try { return await KioskLock.status() } catch { return OFF }
}

/**
 * Asks to lock. iOS starts Guided Access by itself only on a supervised
 * (school-managed) device: `started: false` means show the triple-click
 * steps. Android shows its own "Pin this app?" prompt.
 */
export async function startKioskLock() {
  if (!kioskLockSupported) return OFF
  try { return await KioskLock.start() } catch { return OFF }
}

export async function stopKioskLock() {
  if (!kioskLockSupported) return OFF
  try { return await KioskLock.stop() } catch { return OFF }
}

/** iOS tells the page when Guided Access starts or ends. Returns a remover. */
export function onKioskLockChange(fn) {
  if (kioskPlatform !== 'ios') return () => {}
  const handle = KioskLock.addListener('change', fn)
  return () => { Promise.resolve(handle).then((h) => h?.remove()).catch(() => {}) }
}
