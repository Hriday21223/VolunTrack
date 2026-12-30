// #1851: every customer email string added for translation has a translation
// with the same {placeholders} (and HTML tags) in each language that has a file.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EVERY_KEYS } from '../server/emailStringsEvery/keys.js'
import { EVERY_TRANSLATED } from '../server/emailStringsEvery.js'
import { et } from '../server/emailStrings.js'

const marks = (s) => [...s.matchAll(/\{\w+\}|<\/?\w+>/g)].map((m) => m[0]).sort().join(' ')

for (const [lang, byIndex] of Object.entries(EVERY_TRANSLATED)) {
  test(`${lang}: every key translated with the same placeholders`, () => {
    EVERY_KEYS.forEach((key, i) => {
      assert.ok(byIndex[i], `${lang} missing #${i}: ${key}`)
      assert.equal(marks(byIndex[i]), marks(key), `${lang} #${i} placeholders differ: ${key}`)
    })
    assert.equal(Object.keys(byIndex).length, EVERY_KEYS.length)
    assert.equal(et(lang, EVERY_KEYS[0]), byIndex[0])
  })
}
