import net from 'node:net'

// The part of an address that stands for one person or household (#1400).
// A phone network or home router hands each device a whole block of IPv6
// addresses (a /64), so counting each address separately would give one
// person endless rate-limit allowances. IPv4 addresses count as they are;
// "::ffff:1.2.3.4" counts as 1.2.3.4.
export function addressKey(ip) {
  const raw = String(ip || '').trim()
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(raw)
  if (mapped) return mapped[1]
  if (net.isIPv4(raw)) return raw
  if (!net.isIPv6(raw)) return raw || 'unknown'
  return `${expandIPv6(raw).slice(0, 4).join(':')}::/64`
}

function expandIPv6(ip) {
  let s = ip.split('%')[0].toLowerCase()
  // A trailing IPv4 part ("::1.2.3.4") becomes two groups.
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(s)
  if (v4) {
    const [a, b, c, d] = v4[1].split('.').map(Number)
    s = s.slice(0, -v4[1].length) + `${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`
  }
  const [head, tail] = s.split('::')
  const h = head ? head.split(':') : []
  const t = tail !== undefined && tail ? tail.split(':') : []
  const fill = tail !== undefined ? Array(8 - h.length - t.length).fill('0') : []
  return [...h, ...fill, ...t].map((g) => (g || '0').replace(/^0+(?=.)/, ''))
}
