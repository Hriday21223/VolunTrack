// Makes a big picture smaller before it's attached as proof (#1653): it is
// redrawn at most 2000 px on its longest side (then smaller if needed) and
// saved as a JPEG, trying lower quality until it fits under maxBytes. That
// also drops the photo's location and other hidden data. GIFs are left alone
// (they may move). Resolves { dataUrl, size, name, mimeType } or null when the
// picture can't be read or still won't fit.

const SIZES = [2000, 1600, 1200, 900]
const QUALITIES = [0.85, 0.75, 0.6, 0.45]

export const canCompress = (file) => /^image\/(jpeg|png|webp|heic|heif|bmp)$/i.test(file?.type || '') || /\.(jpe?g|png|webp|heic|heif|bmp)$/i.test(file?.name || '')

const bytesOf = (dataUrl) => Math.floor((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75)

export function compressImage(file, maxBytes) {
  return new Promise((resolve) => {
    if (!file || !canCompress(file) || file.size > 40 * 1024 * 1024) { resolve(null); return }
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')
      for (const max of SIZES) {
        const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
        ctx.fillStyle = '#fff' // a see-through PNG would otherwise turn black
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        for (const q of QUALITIES) {
          const dataUrl = canvas.toDataURL('image/jpeg', q)
          const size = bytesOf(dataUrl)
          if (size <= maxBytes) {
            const name = `${String(file.name || 'photo').replace(/\.[^.]+$/, '')}.jpg`
            resolve({ dataUrl, size, name, mimeType: 'image/jpeg' })
            return
          }
        }
      }
      resolve(null)
    }
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null) }
    img.src = url
  })
}

// A profile picture (#1657): the middle square of the picture, redrawn at
// AVATAR_PX and saved as a JPEG of about 20 KB, so a phone photo of a few MB
// fits. Resolves the data URL, or null when the picture can't be read.
export const AVATAR_PX = 256

export function makeAvatar(file) {
  return new Promise((resolve) => {
    if (!file || file.size > 40 * 1024 * 1024) { resolve(null); return }
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      const w = img.naturalWidth
      const h = img.naturalHeight
      if (!w || !h) { resolve(null); return }
      const side = Math.min(w, h)
      const canvas = document.createElement('canvas')
      canvas.width = AVATAR_PX
      canvas.height = AVATAR_PX
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, AVATAR_PX, AVATAR_PX)
      ctx.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, AVATAR_PX, AVATAR_PX)
      for (const q of [0.85, 0.7, 0.55]) {
        const dataUrl = canvas.toDataURL('image/jpeg', q)
        if (dataUrl.length <= 140_000) { resolve(dataUrl); return }
      }
      resolve(null)
    }
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null) }
    img.src = url
  })
}
