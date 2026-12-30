// Scholarship finder (#1837): a hand-picked list of well-known programs that
// value service. Kept in code, never scraped; each links to its official page,
// and rules change every year, so the card says to check there.
// grades: [lowest, highest] school grade that can apply; states: 'any' or
// two-letter codes; hours: about how many service hours make it worth a look
// (0 = service helps but there's no set number).
export const SCHOLARSHIPS = [
  { id: 'coca-cola', name: 'Coca-Cola Scholars Program', url: 'https://www.coca-colascholarsfoundation.org/', grades: [12, 12], states: 'any', hours: 0 },
  { id: 'barron', name: 'Gloria Barron Prize for Young Heroes', url: 'https://barronprize.org/', grades: [3, 12], states: 'any', hours: 0 },
  { id: 'prudential', name: 'Prudential Emerging Visionaries', url: 'https://www.prudential.com/emergingvisionaries', grades: [9, 12], states: 'any', hours: 0 },
  { id: 'elks', name: 'Elks Most Valuable Student', url: 'https://www.elks.org/scholars/', grades: [12, 12], states: 'any', hours: 0 },
  { id: 'nhs', name: 'National Honor Society Scholarship (NHS members)', url: 'https://www.nhs.us/', grades: [12, 12], states: 'any', hours: 0 },
  { id: 'key-club', name: 'Key Club scholarships (Key Club members)', url: 'https://www.keyclub.org/', grades: [9, 12], states: 'any', hours: 0 },
  { id: 'horatio-alger', name: 'Horatio Alger National Scholarship', url: 'https://scholars.horatioalger.org/', grades: [11, 12], states: 'any', hours: 0 },
  { id: 'jkcf', name: 'Jack Kent Cooke College Scholarship', url: 'https://www.jkcf.org/', grades: [12, 12], states: 'any', hours: 0 },
  { id: 'gates', name: 'The Gates Scholarship', url: 'https://www.thegatesscholarship.org/', grades: [12, 12], states: 'any', hours: 0 },
  { id: 'dell', name: 'Dell Scholars', url: 'https://www.dellscholars.org/', grades: [12, 12], states: 'any', hours: 0 },
  { id: 'burger-king', name: 'Burger King Scholars', url: 'https://burgerkingfoundation.org/', grades: [12, 12], states: 'any', hours: 0 },
  { id: 'bonner', name: 'Bonner Program (service scholarships at partner colleges)', url: 'https://www.bonner.org/', grades: [12, 12], states: 'any', hours: 0 },
  { id: 'fl-bright-futures', name: 'Florida Bright Futures', url: 'https://www.floridastudentfinancialaidsg.org/SAPBFMAIN/SAPBFMAIN', grades: [9, 12], states: ['FL'], hours: 75 },
  { id: 'mo-a-plus', name: 'Missouri A+ Scholarship', url: 'https://dhewd.mo.gov/', grades: [9, 12], states: ['MO'], hours: 50 },
]

export const SCHOLARSHIP_STATES = [...new Set(SCHOLARSHIPS.flatMap((s) => (s.states === 'any' ? [] : s.states)))].sort()

// filters: { hours (number), grade (number | null), state ('' | code) }.
export function findScholarships({ hours = 0, grade = null, state = '' } = {}) {
  return SCHOLARSHIPS.filter((s) => {
    if (grade != null && (grade < s.grades[0] || grade > s.grades[1])) return false
    if (s.states !== 'any' && (!state || !s.states.includes(state))) return false
    return true
  }).map((s) => ({ ...s, enoughHours: (Number(hours) || 0) >= s.hours }))
    .sort((a, b) => (a.states === 'any') - (b.states === 'any') || a.name.localeCompare(b.name))
}
