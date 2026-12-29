// A picked spreadsheet as CSV text. Excel, Numbers and ODS files are turned
// into CSV on the device by SheetJS (its first sheet), loaded only then;
// anything else is read as text. Shared by Invite a whole class and Import
// past hours.
export async function spreadsheetText(file) {
  if (!/\.(xlsx|xls|numbers|ods)$/i.test(file.name)) return file.text()
  const XLSX = await import('xlsx')
  const book = XLSX.read(await file.arrayBuffer(), { type: 'array' })
  const sheet = book.Sheets[book.SheetNames[0]]
  return sheet ? XLSX.utils.sheet_to_csv(sheet, { blankrows: false }) : ''
}
