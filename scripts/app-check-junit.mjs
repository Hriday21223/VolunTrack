// Reads Maestro's JUnit report into live-check results (#1581).
const decode = (s) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')

export function parseJunit(xml) {
  const cases = []
  for (const m of xml.matchAll(/<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)) {
    const name = decode((/name="([^"]*)"/.exec(m[1]) || [])[1] || 'Flow')
    const body = m[3] || ''
    const failure = /<(failure|error)\b([^>]*)>([\s\S]*?)<\/\1>|<(failure|error)\b([^>]*)\/>/.exec(body)
    const message = failure ? decode((/message="([^"]*)"/.exec(failure[2] || failure[5] || '') || [])[1] || failure[3] || 'failed').trim() : null
    cases.push({ name, ok: !failure, detail: message ? message.slice(0, 400) : null })
  }
  return cases
}
