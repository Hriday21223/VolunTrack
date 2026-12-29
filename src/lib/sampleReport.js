// The sample school hours report on /for-schools (#1792): what an adviser's
// *Download PDF* looks like, filled with made-up students so nobody's real
// hours are shown. Pure (no PDF code), so tests/sampleReport.test.js can
// check the totals add up; the page passes it to schoolHoursPDF().

const SCHOOL = 'Sample High School NHS'

// [name, grade, entries, approved, pending, rejected]
const ROWS = [
  ['Avery Example', '9', 6, 12, 2, 0],
  ['Jordan Sample', '10', 9, 18.5, 0, 1],
  ['Riley Placeholder', '10', 4, 6, 3.5, 0],
  ['Sam Demo', '11', 11, 24, 1.5, 0],
  ['Taylor Testcase', '11', 7, 14.25, 0, 2],
  ['Casey Madeup', '12', 13, 31, 4, 0],
  ['Morgan Fictional', '12', 5, 8, 0, 0],
  ['Quinn Notreal', '9', 3, 4.5, 2, 0],
]

export function sampleReport() {
  const students = ROWS.map(([name, grade, logCount, approvedHours, pendingHours, rejectedHours]) => ({
    schoolName: SCHOOL,
    name,
    grade,
    logCount,
    approvedHours,
    pendingHours,
    totalHours: approvedHours + pendingHours,
    rejectedHours,
  }))
  const sum = (key) => students.reduce((n, s) => n + s[key], 0)
  return {
    title: `${SCHOOL} - volunteer hours report`,
    range: { from: '2026-08-01', to: '2026-12-18', approvedOnly: false },
    students,
    totals: {
      students: students.length,
      logs: sum('logCount'),
      approvedHours: sum('approvedHours'),
      pendingHours: sum('pendingHours'),
      totalHours: sum('totalHours'),
      rejectedHours: sum('rejectedHours'),
    },
  }
}
