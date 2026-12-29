// OpenAPI 3.1 description of /api/v1 (#622, part 4), served without a key at
// GET /api/v1/openapi.json so tools (Postman, code generators) can read it.
// Keep it in step with server/routes/apiV1.js and server/webhooks.js.
const page = { type: 'object', properties: { data: { type: 'array', items: {} }, nextCursor: { type: ['string', 'null'] } } }
const cursorParams = [
  { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 500, default: 100 } },
  { name: 'cursor', in: 'query', schema: { type: 'string' }, description: 'nextCursor from the previous page.' },
]
const updatedSince = { name: 'updatedSince', in: 'query', schema: { type: 'string', format: 'date-time' }, description: 'Only records added or changed since then (send the syncedAt of your last pull). The answer then carries syncedAt.' }
const schoolParam = { name: 'schoolId', in: 'query', schema: { type: 'string' }, description: 'Organization keys: one of your schools.' }
const date = (name) => ({ name, in: 'query', schema: { type: 'string', format: 'date' } })
const ok = (description, schema = { type: 'object' }) => ({ 200: { description, content: { 'application/json': { schema } } } })
const op = (summary, scope, params, schema) => ({ summary, security: [{ apiKey: [] }], 'x-scope': scope, parameters: params, responses: { ...ok(summary, schema), 401: { description: 'Missing, invalid or revoked key' }, 403: { description: 'Missing permission or wrong kind of key' } } })

const idParam = { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
// Writes (#1382): hours:write, JSON body, 409 when already decided or a duplicate.
const writeOp = (summary, properties, required, withId = true) => ({
  summary, security: [{ apiKey: [] }], 'x-scope': 'hours:write', parameters: withId ? [idParam] : [],
  requestBody: { required: required.length > 0, content: { 'application/json': { schema: { type: 'object', properties, required } } } },
  responses: { ...ok(summary), 400: { description: 'Invalid field' }, 401: { description: 'Missing, invalid or revoked key' }, 403: { description: 'Missing permission, wrong kind of key, or view_only' }, 404: { description: 'Not one of your students or entries' }, 409: { description: 'already_decided or duplicate' } },
})

export function openApiSpec(serverUrl) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'VolunTrack API',
      version: '1.0.0',
      description: 'API for schools, organizations and event organizers: reads, plus approving and adding hours with hours:write. Make a key in VolunTrack under Settings → API keys. Errors look like { "error": { "code", "message" } }.',
    },
    servers: [
      { url: `${serverUrl}/api/v1`, description: 'Your data (needs a key)' },
      { url: `${serverUrl}/api/v1/sandbox`, description: 'Sandbox: no key, sample data only, GET only. Add ?as=school|organization|organizer.' },
    ],
    components: { securitySchemes: { apiKey: { type: 'http', scheme: 'bearer', description: 'vt_live_… or vt_test_… (test keys return sample data)' } } },
    paths: {
      '/me': { get: op('The key and who it belongs to', null, [], { type: 'object' }) },
      '/schools': { get: op('Schools this key covers', null, [], page) },
      '/students': { get: op('Students', 'students:read', [...cursorParams, schoolParam, updatedSince], page) },
      '/students/{id}': { get: op('One student', 'students:read', [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }]) },
      '/students/{id}/hours': { get: op("A student's hours", 'hours:read', [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }, ...cursorParams, date('from'), date('to')], page) },
      '/hours': {
        post: writeOp('Add approved hours for a student', { studentId: { type: 'string' }, date: { type: 'string', format: 'date' }, hours: { type: 'number', exclusiveMinimum: 0, maximum: 24 }, activity: { type: 'string', maxLength: 200 }, category: { type: 'string' }, place: { type: 'string' }, notes: { type: 'string', maxLength: 500 } }, ['studentId', 'date', 'hours', 'activity'], false),
        get: op('Hours logged', 'hours:read', [...cursorParams, schoolParam, date('from'), date('to'),
          { name: 'status', in: 'query', schema: { enum: ['unconfirmed', 'approved', 'rejected'] } },
          { name: 'studentId', in: 'query', schema: { type: 'string' } },
          { name: 'createdSince', in: 'query', schema: { type: 'string', format: 'date-time' } }, updatedSince], page),
      },
      '/hours/{id}/approve': { post: writeOp('Approve an entry that is still waiting', { note: { type: 'string', maxLength: 500 } }, []) },
      '/hours/{id}/reject': { post: writeOp('Send an entry back to the student', { note: { type: 'string', maxLength: 500 } }, ['note']) },
      '/removed': { get: op('What to delete since a time: deleted entries, and students who left, moved or were deleted (kept 90 days)', 'hours:read or students:read', [...cursorParams, schoolParam,
        { name: 'since', in: 'query', required: true, schema: { type: 'string', format: 'date-time' } },
        { name: 'type', in: 'query', schema: { enum: ['hours', 'student'] } }], page) },
      '/progress': { get: op('Progress toward the requirement, per student', 'progress:read', [schoolParam], page) },
      '/progress/summary': { get: op('Progress counts', 'progress:read', [schoolParam]) },
      '/reports/hours': { get: op('Approved hours per student (CSV-like rows)', 'reports:read', [schoolParam, date('from'), date('to')]) },
      '/reports/impact': { get: op('Impact report numbers', 'reports:read', [schoolParam, { name: 'period', in: 'query', schema: { enum: ['year', 'all'] } }, date('from'), date('to')]) },
      '/events': { get: op("The organizer's events", 'events:read', [...cursorParams, date('from'), date('to')], page) },
      '/events/{id}/signups': { get: op('Sign-ups for an event (409 event_closed once the event is signed off or 30 days old)', 'events:read', [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], page) },
      '/events/{id}/attendance': { get: op('Attendance for an event (409 event_closed once the event is signed off or 30 days old)', 'events:read', [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], page) },
    },
    webhooks: Object.fromEntries(['hours.created', 'hours.updated', 'hours.approved', 'hours.rejected', 'hours.deleted', 'student.joined', 'student.left', 'requirement.met', 'award.reached', 'student.behind_pace', 'deadline.approaching', 'event.signup', 'event.attendance'].map((e) => [e, {
      post: {
        summary: e,
        parameters: [{ name: 'VolunTrack-Signature', in: 'header', required: true, schema: { type: 'string' }, description: 't=<unix seconds>,v1=<hex HMAC-SHA256 of "t.body" with your signing secret>' }],
        requestBody: { content: { 'application/json': { schema: { type: 'object', properties: { id: { type: 'string' }, type: { const: e }, createdAt: { type: 'string' }, data: { type: 'object' } } } } } },
        responses: { 200: { description: 'Any 2xx counts as delivered' } },
      },
    }])),
  }
}
