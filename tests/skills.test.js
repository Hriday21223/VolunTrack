import { test } from 'node:test'
import assert from 'node:assert/strict'
// Skill vouching (#1526).
import { cleanEndorsedSkills, hoursBySkill as bySkill } from '../server/skills.js'

test('a supervisor can vouch only for the entry\'s own or starter skills', () => {
  assert.deepEqual(cleanEndorsedSkills(['leadership', 'Knife juggling', 'Bike repair'], ['Bike repair']), ['Leadership', 'Bike repair'])
  assert.deepEqual(cleanEndorsedSkills('Leadership', []), [])
  assert.equal(cleanEndorsedSkills(['Leadership', 'Teamwork', 'Communication', 'Tutoring', 'Cooking', 'Organizing', 'First aid'], []).length, 6)
})

test('vouched skills count toward hours and are counted', () => {
  const out = bySkill([
    { hours: 2, skills: ['Teamwork'], endorsedSkills: ['Teamwork', 'Leadership'] },
    { hours: 3, skills: ['Teamwork'], endorsed_skills: null },
  ])
  const team = out.find((s) => s.skill === 'Teamwork')
  const lead = out.find((s) => s.skill === 'Leadership')
  assert.equal(team.hours, 5)
  assert.equal(team.entries, 2)
  assert.equal(team.vouched, 1)
  assert.equal(lead.hours, 2)
  assert.equal(lead.vouched, 1)
})
