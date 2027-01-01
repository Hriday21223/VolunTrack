// Backgrounds for video calls: blur, one of our drawings or your own picture.
// Finding the person in the picture happens on their own device (LiveKit's
// track-processors with Google MediaPipe), from files on our own site
// (/call-background/, see vite.config.js), loaded only when one is picked.
const ROOT = '/call-background'
const KEY = 'voluntrack:call-background'
export const NO_BACKGROUND = { id: 'none' }
export const BACKGROUNDS = [
  NO_BACKGROUND,
  { id: 'blur' },
  ...['green', 'library', 'park', 'room'].map((id) => ({ id, src: `${ROOT}/${id}.jpg` })),
]

/** Can this browser do it at all? */
export function backgroundsWork() {
  try {
    return typeof VideoFrame !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap !== 'undefined'
      && (typeof MediaStreamTrackProcessor !== 'undefined' || 'captureStream' in HTMLCanvasElement.prototype)
      && Boolean(document.createElement('canvas').getContext('webgl2'))
  } catch { return false }
}

// The last one picked on this device. Your own picture isn't kept.
export function savedBackground() {
  try { return BACKGROUNDS.find((b) => b.id === localStorage.getItem(KEY)) || NO_BACKGROUND } catch { return NO_BACKGROUND }
}
export function saveBackground(bg) {
  try { if (bg.id !== 'mine') localStorage.setItem(KEY, bg.id) } catch { /* private mode */ }
}

const modeOf = (bg) => (bg.src ? { mode: 'virtual-background', imagePath: bg.src } : { mode: bg.id === 'blur' ? 'background-blur' : 'disabled' })
// The library carries on with the real room showing when a picture won't load,
// so make sure of it first.
const check = (bg) => (!bg.src ? Promise.resolve() : new Promise((done, fail) => {
  const img = new Image()
  img.onload = () => done()
  img.onerror = () => fail(new Error('The background picture did not load.'))
  img.src = bg.src
}))

/** A processor for a camera that's about to start, or undefined for none. */
export async function backgroundProcessor(bg) {
  if (bg.id === 'none') return undefined
  const [{ BackgroundProcessor }] = await Promise.all([import('@livekit/track-processors'), check(bg)])
  return BackgroundProcessor({ ...modeOf(bg), assetPaths: { tasksVisionFileSet: `${ROOT}/wasm`, modelAssetPath: `${ROOT}/selfie_segmenter.tflite` } })
}

/** Changes the background of a camera that's already on. */
export async function setBackground(track, bg) {
  const now = track.getProcessor()
  if (now) { await check(bg); await now.switchTo(modeOf(bg)); return }
  const processor = await backgroundProcessor(bg)
  if (processor) await track.setProcessor(processor)
}
