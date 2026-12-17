// What came of it (#1528): shared with the server.
export { IMPACT_UNITS, MAX_IMPACT_COUNT, MAX_UNIT_LENGTH, suggestedUnit, cleanImpact, sumImpact } from '../../server/impactCounts.js'
import { tr } from '@/lib/i18n.js'

// Shown translated; stored in English.
const UNIT_LABELS = {
  'meals served or packed': tr('meals served or packed'),
  'people helped': tr('people helped'),
  'kids tutored or mentored': tr('kids tutored or mentored'),
  'animals cared for': tr('animals cared for'),
  'trees or plants planted': tr('trees or plants planted'),
  'bags of trash picked up': tr('bags of trash picked up'),
  'items collected or donated': tr('items collected or donated'),
  'dollars raised': tr('dollars raised'),
}
export const unitLabel = (unit) => UNIT_LABELS[unit] || unit
