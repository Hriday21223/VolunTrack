import { test } from 'node:test'
import assert from 'node:assert/strict'
import { destinationsFor, searchDestinations, fold } from '../src/lib/quickSearch.js'

const titles = (list) => list.map((d) => d.title)

test('each account sees only what it can open', () => {
  const student = titles(destinationsFor('student'))
  assert.ok(student.includes('Log Hours'))
  assert.ok(!student.includes('Hours to check'))
  const parent = titles(destinationsFor('parent'))
  assert.ok(!parent.includes('Log Hours'))
  assert.ok(parent.includes('Family'))
  assert.ok(!titles(destinationsFor('school_staff')).includes('School setup'))
  assert.ok(titles(destinationsFor('school')).includes('School setup'))
  assert.ok(!titles(destinationsFor('admin')).includes('Review us'))
})

test('typing finds the right place first', () => {
  const items = destinationsFor('student')
  assert.equal(searchDestinations(items, 'log')[0].to, '/log')
  assert.equal(searchDestinations(items, 'password')[0].label, 'Change password')
  assert.equal(searchDestinations(items, 'devices')[0].label, 'Where you’re signed in')
  assert.deepEqual(searchDestinations(items, 'zzzz'), [])
})

test('searches the translated title, ignoring accents', () => {
  const es = { 'Log Hours': 'Registrar horas', Settings: 'Configuración' }
  const items = destinationsFor('student', (s) => es[s] || s)
  assert.equal(searchDestinations(items, 'registrar')[0].to, '/log')
  assert.equal(searchDestinations(items, 'configuracion')[0].to, '/settings')
  assert.equal(fold('Ñandú'), 'nandu')
})

test('an empty box lists pages, not settings rows', () => {
  assert.ok(searchDestinations(destinationsFor('student'), '').every((d) => !d.in))
})
