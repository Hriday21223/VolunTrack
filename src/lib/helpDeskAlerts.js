// Help desk alerts for admins (#1141): a short chime and a desktop notice when
// someone joins the help line. Turned on per device (and only for admins who
// pressed "I'm on"); the browser asks for notice permission only on that tap.
const KEY = 'voluntrack:helpdesk-alerts'
let audio = null

export function alertsOn() {
  try { return localStorage.getItem(KEY) === '1' } catch { return false }
}

// Browsers keep sound off until the page has been clicked; call this from a
// click or key press.
export function unlockSound() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return
    audio = audio || new Ctx()
    if (audio.state === 'suspended') audio.resume().catch(() => {})
  } catch { /* no sound on this browser */ }
}

export async function turnOnAlerts() {
  unlockSound()
  try { localStorage.setItem(KEY, '1') } catch { /* private mode */ }
  if ('Notification' in window && Notification.permission === 'default') {
    try { await Notification.requestPermission() } catch { /* older browsers */ }
  }
  return 'Notification' in window ? Notification.permission : 'unsupported'
}

export function turnOffAlerts() {
  try { localStorage.removeItem(KEY) } catch { /* private mode */ }
}

/** Two soft notes, rising unless told otherwise. */
export function chime(notes = [880, 1320], volume = 0.25) {
  if (!audio) unlockSound()
  if (!audio) return
  try {
    const t = audio.currentTime
    notes.forEach((freq, i) => {
      const at = t + i * 0.18
      const osc = audio.createOscillator()
      const gain = audio.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.0001, at)
      gain.gain.exponentialRampToValueAtTime(volume, at + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.25)
      osc.connect(gain).connect(audio.destination)
      osc.start(at)
      osc.stop(at + 0.3)
    })
  } catch { /* sound blocked */ }
}

export function desktopNotice(title, body, onClick) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return
  try {
    const n = new Notification(title, { body, tag: 'voluntrack-helpdesk', icon: '/favicon.ico' })
    n.onclick = () => { window.focus(); onClick?.(); n.close() }
  } catch { /* some browsers only allow notices from a service worker */ }
}
