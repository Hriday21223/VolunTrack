// The files a student can attach as proof or send to their school, and how
// each is previewed (#1233). Shared with the server (server/routes/school.js,
// server/routes/storage.js), so a type allowed here is allowed there.
//
// `kind` decides the preview (src/components/DocumentPreview.jsx):
//   image · pdf · sheet (Numbers, Excel, CSV) · word (Word .docx) · text
// The type is never trusted to run as a page: nothing here is shown as HTML.
export const DOCUMENT_TYPES = [
  { ext: ['pdf'], type: 'application/pdf', kind: 'pdf' },
  { ext: ['png'], type: 'image/png', kind: 'image' },
  { ext: ['jpg', 'jpeg'], type: 'image/jpeg', kind: 'image' },
  { ext: ['webp'], type: 'image/webp', kind: 'image' },
  { ext: ['heic', 'heif'], type: 'image/heic', kind: 'image' },
  { ext: ['numbers'], type: 'application/vnd.apple.numbers', kind: 'sheet' },
  { ext: ['xlsx'], type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', kind: 'sheet' },
  { ext: ['xls'], type: 'application/vnd.ms-excel', kind: 'sheet' },
  { ext: ['csv'], type: 'text/csv', kind: 'sheet' },
  { ext: ['docx'], type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', kind: 'word' },
  { ext: ['txt'], type: 'text/plain', kind: 'text' },
]

export const DOCUMENT_MIME_TYPES = DOCUMENT_TYPES.map((d) => d.type)

// For <input accept>: extensions too, since browsers often give .numbers
// (and sometimes .csv) no type at all.
export const DOCUMENT_ACCEPT = [...DOCUMENT_TYPES.flatMap((d) => d.ext.map((e) => `.${e}`)), ...DOCUMENT_MIME_TYPES].join(',')

const byType = new Map(DOCUMENT_TYPES.map((d) => [d.type, d]))
// Other names browsers use for the same files.
const ALIASES = {
  'image/jpg': 'image/jpeg',
  'image/heif': 'image/heic',
  'application/csv': 'text/csv',
  'text/comma-separated-values': 'text/csv',
  'application/x-iwork-numbers-sffnumbers': 'application/vnd.apple.numbers',
}

const extOf = (name) => (String(name || '').toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || ''

/** The allowed type for a file, from its type or (when that's blank or odd) its name; '' when not allowed. */
export function documentType(type, name) {
  const t = ALIASES[String(type || '').toLowerCase()] || String(type || '').toLowerCase()
  const ext = extOf(name)
  const fromExt = DOCUMENT_TYPES.find((d) => d.ext.includes(ext))
  if (byType.has(t)) {
    // A spreadsheet named .numbers but sent as a zip, etc.: the name wins
    // only when the type says nothing useful.
    return t
  }
  if (fromExt && (!t || t === 'application/octet-stream' || t === 'application/zip' || t === 'application/x-zip-compressed')) return fromExt.type
  return ''
}

/** image · pdf · sheet · word · text, or '' (download only). */
export function documentKind(type) {
  return byType.get(ALIASES[String(type || '').toLowerCase()] || String(type || '').toLowerCase())?.kind || ''
}

/** File extension we save a type under. */
export function documentExt(type) {
  return byType.get(type)?.ext[0] || ''
}
