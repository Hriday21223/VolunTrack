// Customer emails translated in #1851. Keys are in emailStringsEvery/keys.js;
// each language file maps a key's index to its translation. A language without
// a file yet (or a missing index) falls back to English, like every et() string.
import { EVERY_KEYS } from './emailStringsEvery/keys.js'
import es from './emailStringsEvery/es.js'
import fr from './emailStringsEvery/fr.js'
import pt from './emailStringsEvery/pt.js'
import vi from './emailStringsEvery/vi.js'
import zh from './emailStringsEvery/zh.js'
import hi from './emailStringsEvery/hi.js'
import ar from './emailStringsEvery/ar.js'
import bn from './emailStringsEvery/bn.js'
import ru from './emailStringsEvery/ru.js'
import ja from './emailStringsEvery/ja.js'

export const EVERY_TRANSLATED = { es, fr, pt, vi, zh, hi, ar, bn, ru, ja }

export const EVERY_EMAIL_STRINGS = Object.fromEntries(
  Object.entries(EVERY_TRANSLATED).map(([lang, byIndex]) => [
    lang,
    Object.fromEntries(EVERY_KEYS.map((k, i) => [k, byIndex[i]]).filter(([, v]) => v)),
  ]),
)
