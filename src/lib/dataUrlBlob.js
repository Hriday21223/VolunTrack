/** A data: URL (what FileDrop keeps) as a Blob of the given type. */
export function dataUrlBlob(dataUrl, type) {
  const s = String(dataUrl || '')
  const comma = s.indexOf(',')
  if (comma === -1) return null
  const bin = atob(s.slice(comma + 1))
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: type || 'application/octet-stream' })
}
