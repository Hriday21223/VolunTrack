const apiUrl = import.meta.env.VITE_API_URL || '/api'

// Download a file an admin route builds (#1160), e.g. the accounts or
// invoices CSV: fetched with the session token (a plain link can't send it)
// and saved under the name the server gives. Throws with the server's error.
export async function adminDownload(path, fallbackName) {
  const res = await fetch(`${apiUrl}${path}`, { headers: { Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` } })
  if (!res.ok) {
    const d = await res.json().catch(() => ({}))
    throw new Error(d.error || 'Could not download that file.')
  }
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || fallbackName
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url; a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
