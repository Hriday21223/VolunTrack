import test from 'node:test'
import assert from 'node:assert/strict'
import { zipSync, strToU8 } from 'fflate'
import { parseCsv, oneRosterFileKind, readOneRosterUpload, parseOneRoster, planRosterSync, unlinkable, OneRosterError } from '../server/oneRoster.js'
import { classlinkUrl, classlinkSections, classlinkStudents, classlinkConfigured, ClassLinkError } from '../server/classLink.js'
import { isFeatureOn, FEATURES } from '../server/featureSwitches.js'

const USERS_11 = [
  'sourcedId,status,dateLastModified,enabledUser,orgSourcedIds,role,username,userIds,givenName,familyName,middleName,identifier,email,sms,phone,agentSourcedIds,grades,password',
  's1,active,,true,org1,student,maya,,Maya,Rivera,,,maya.r@gmail.com,,,,09,',
  's2,active,,true,org1,student,sam,,Sam,"Park, Jr",,,sam@school.edu,,,,10,',
  't1,active,,true,org1,teacher,ms,,Ms,T,,,teacher@school.edu,,,,,',
  's3,tobedeleted,,true,org1,student,old,,Old,Kid,,,old@school.edu,,,,11,',
  's4,active,,true,org2,student,other,,Other,School,,,other@school.edu,,,,09,',
  's5,active,,true,org1,student,noemail,,No,Email,,,,,,,09,',
].join('\r\n')

test('parseCsv: header keys lower-cased, quotes, CRLF, BOM', () => {
  const rows = parseCsv('\uFEFFSourcedId,Name\r\n1,"A ""quoted"", name"\r\n\r\n2,B\n')
  assert.deepEqual(rows, [{ sourcedid: '1', name: 'A "quoted", name' }, { sourcedid: '2', name: 'B' }])
})

test('oneRosterFileKind: only the OneRoster files, any folder or case', () => {
  assert.equal(oneRosterFileKind('export/Users.csv'), 'users')
  assert.equal(oneRosterFileKind('enrollments.csv'), 'enrollments')
  assert.equal(oneRosterFileKind('demographics.csv'), null)
  assert.equal(oneRosterFileKind('users.txt'), null)
})

test('readOneRosterUpload: reads a zip and loose CSVs; needs users.csv', () => {
  const zip = Buffer.from(zipSync({ 'oneroster/users.csv': strToU8(USERS_11), 'oneroster/manifest.csv': strToU8('x') })).toString('base64')
  const texts = readOneRosterUpload({ zip, files: { 'orgs.csv': 'sourcedId,name\norg1,Lincoln High' } })
  assert.ok(texts.users.includes('maya.r@gmail.com'))
  assert.ok(texts.orgs.includes('Lincoln'))
  assert.equal(texts.manifest, undefined)
  assert.throws(() => readOneRosterUpload({ files: { 'orgs.csv': 'x' } }), OneRosterError)
  assert.throws(() => readOneRosterUpload({ zip: Buffer.from('not a zip').toString('base64') }), OneRosterError)
})

test('parseOneRoster 1.1: students only, active only, with email; orgs counted; one school picked', () => {
  const r = parseOneRoster({ users: USERS_11, orgs: 'sourcedId,name,type\norg1,Lincoln High,school\norg2,Other High,school' })
  assert.equal(r.version, '1.1')
  assert.deepEqual(r.students.map((s) => s.sourcedId), ['s1', 's2', 's4'])
  assert.equal(r.students[1].name, 'Sam Park, Jr')
  assert.equal(r.students[0].grade, '09')
  assert.deepEqual(r.skipped, { notStudent: 1, inactive: 1, noEmail: 1, otherSchool: 0, overLimit: 0 })
  assert.deepEqual(r.orgs.map((o) => [o.name, o.count]), [['Lincoln High', 3], ['Other High', 1]])
  const one = parseOneRoster({ users: USERS_11 }, { orgId: 'org1' })
  assert.deepEqual(one.students.map((s) => s.sourcedId), ['s1', 's2'])
  assert.equal(one.skipped.otherSchool, 1)
})

test('parseOneRoster 1.2: roles from roles.csv or enrollments, class titles attached', () => {
  const users = 'sourcedId,status,enabledUser,username,givenName,familyName,email,grades\nu1,active,true,a,Ana,Lopez,ana@school.edu,12\nu2,active,true,b,Ben,Ng,ben@school.edu,\nu3,active,true,c,Cat,Teacher,cat@school.edu,'
  const enrollments = 'sourcedId,classSourcedId,schoolSourcedId,userSourcedId,role\ne1,c1,org1,u1,student\ne2,c1,org1,u3,teacher'
  const classes = 'sourcedId,title\nc1,Biology 1'
  const roles = 'sourcedId,userSourcedId,roleType,role,orgSourcedId\nr1,u2,primary,student,org1'
  const r = parseOneRoster({ users, enrollments, classes, roles })
  assert.equal(r.version, '1.2')
  assert.deepEqual(r.students.map((s) => s.email), ['ana@school.edu', 'ben@school.edu'])
  assert.deepEqual(r.students[0].classes, ['Biology 1'])
  assert.throws(() => parseOneRoster({ users }), /roles\.csv or enrollments\.csv/)
  assert.throws(() => parseOneRoster({ users: 'id,email\n1,a@b.c' }), /sourcedId/)
})

test('planRosterSync: new / has account / here / changed name / leaving / same inbox, sourcedId wins over email', () => {
  const students = [
    { sourcedId: 's1', email: 'maya.r+club@gmail.com', name: 'Maya Rivera', grade: '9' }, // here by email key
    { sourcedId: 's2', email: 'sam.new@school.edu', name: 'Samuel Park', grade: '10' },   // here by sourcedId, new email
    { sourcedId: 's6', email: 'jo@school.edu', name: 'Jo Bloggs', grade: '9' },           // here, different name
    { sourcedId: 's7', email: 'jordan@school.edu', name: 'Jordan Lee', grade: '9' },      // account at another school
    { sourcedId: 's8', email: 'newkid@school.edu', name: 'New Kid', grade: '9' },         // no account
    { sourcedId: 's9', email: 'mayar@gmail.com', name: 'Maya again', grade: '9' },        // same inbox as s1
  ]
  const accounts = [
    { id: 'u1', email: 'mayar@gmail.com', name: 'Maya Rivera', role: 'student', school_id: 'sch1' },
    { id: 'u2', email: 'sam@school.edu', name: 'Sam Park', role: 'student', school_id: 'sch1' },
    { id: 'u6', email: 'jo@school.edu', name: 'Priya Shah', role: 'student', school_id: 'sch1' },
    { id: 'u7', email: 'jordan@school.edu', name: 'Jordan Lee', role: 'student', school_id: 'other' },
    { id: 'u9', email: 'gone@school.edu', name: 'Gone Student', role: 'student', school_id: 'sch1' },
    { id: 'u10', email: 'moved@school.edu', name: 'Moved Away', role: 'student', school_id: 'other' },
  ]
  const links = [{ source_id: 's2', user_id: 'u2' }, { source_id: 's99', user_id: 'u9' }, { source_id: 's98', user_id: 'u10' }]
  const p = planRosterSync(students, accounts, links, 'sch1')
  assert.deepEqual(p.counts, { new: 1, account: 1, here: 2, changedName: 1, leaving: 1, sameInbox: 1 })
  assert.deepEqual(p.lists.here.map((r) => r.userId).sort(), ['u1', 'u2'])
  assert.equal(p.lists.changedName[0].accountName, 'Priya Shah')
  assert.deepEqual(p.lists.leaving.map((r) => r.userId), ['u9'])
  // Nothing about the other school is said: the row has no account details.
  assert.deepEqual(Object.keys(p.lists.account[0]).sort(), ['email', 'grade', 'name'])
  assert.deepEqual(p.toInvite.map((s) => s.email).sort(), ['jordan@school.edu', 'newkid@school.edu'])
  assert.equal(p.toLink.find((l) => l.sourceId === 's2').userId, 'u2')
  assert.equal(p.toLink.find((l) => l.sourceId === 's8').userId, null)
  // Only real leaving students can be unlinked, whatever the request says.
  assert.deepEqual(unlinkable(p, ['u9', 'u1', 'u7']), ['u9'])
  assert.deepEqual(unlinkable(p, 'u9'), [])
})

test('planRosterSync: a club only invites as many as it has seats', () => {
  const students = [1, 2, 3].map((i) => ({ sourcedId: `s${i}`, email: `k${i}@school.edu`, name: `Kid ${i}`, grade: '' }))
  const p = planRosterSync(students, [], [], 'club1', { seatsLeft: 2 })
  assert.equal(p.toInvite.length, 2)
  assert.equal(p.overSeats, 1)
  assert.equal(planRosterSync(students, [], [], 'club1', { seatsLeft: 0 }).toInvite.length, 0)
})

test('feature switches: roster_sync and roster_sync_clever_classlink are school-only and off by default', () => {
  for (const key of ['roster_sync', 'roster_sync_clever_classlink']) {
    assert.deepEqual(FEATURES[key].scope, ['school'])
    assert.equal(isFeatureOn(key, {}), false)
    assert.equal(isFeatureOn(key, { schoolSwitches: { [key]: true } }), true)
    assert.equal(isFeatureOn(key, { schoolSwitches: { [key]: true }, adminOff: { [key]: true } }), false)
  }
})

test('classlinkUrl: https on ClassLink hosts only', () => {
  assert.equal(classlinkUrl('https://district-vn-v2.rosterserver.com/ims/oneroster/v1p2/'), 'https://district-vn-v2.rosterserver.com/ims/oneroster/v1p2')
  for (const bad of ['http://x.rosterserver.com', 'https://evil.com', 'https://169.254.169.254/', 'https://a:b@x.classlink.com', 'https://x.classlink.com:8443', 'nope']) {
    assert.throws(() => classlinkUrl(bad), ClassLinkError, bad)
  }
})

test('ClassLink client (fake server): sections and students for the adviser’s own classes only', async () => {
  const env = { CLASSLINK_CLIENT_ID: 'id', CLASSLINK_CLIENT_SECRET: 'secret' }
  assert.equal(classlinkConfigured({}), false)
  assert.equal(classlinkConfigured(env), true)
  const conf = { baseUrl: 'https://d.rosterserver.com/ims/oneroster/v1p2', tokenUrl: 'https://d.rosterserver.com/oauth/token' }
  const calls = []
  const fake = async (url, init = {}) => {
    calls.push(url)
    const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body })
    if (url === conf.tokenUrl) {
      assert.equal(init.headers.Authorization, `Basic ${Buffer.from('id:secret').toString('base64')}`)
      return json({ access_token: 'tok' })
    }
    assert.equal(init.headers.Authorization, 'Bearer tok')
    if (url.includes('/users?filter=')) return json({ users: [{ sourcedId: 't1', email: 'Teacher@School.edu' }] })
    if (url.includes('/teachers/t1/classes')) return json({ classes: [{ sourcedId: 'c1', title: 'Biology', classCode: 'P3' }, { sourcedId: 'c2', title: 'Old', status: 'tobedeleted' }] })
    if (url.includes('/classes/c1/students')) return json({ users: [{ email: 'Ana@School.edu', givenName: 'Ana', familyName: 'Lopez', grades: ['11'] }, { givenName: 'No', familyName: 'Email' }] })
    return json({}, 404)
  }
  assert.deepEqual(await classlinkSections(conf, 'teacher@school.edu', { fetchImpl: fake, env }), [{ id: 'c1', name: 'Biology · P3' }])
  assert.deepEqual(await classlinkStudents(conf, 'teacher@school.edu', 'c1', { fetchImpl: fake, env }), [{ email: 'ana@school.edu', name: 'Ana Lopez', grade: '11' }])
  await assert.rejects(classlinkStudents(conf, 'teacher@school.edu', 'c9', { fetchImpl: fake, env }), /isn’t one of yours/)
  assert.ok(calls.every((u) => u.startsWith('https://d.rosterserver.com/')))
})
