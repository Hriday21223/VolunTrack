// The grade / school ID number a student gave GradePicker (#581, #1174), or
// {} when the join is retried for another reason, so it can be spread into
// the /school/join body either way.
export function joinExtras(x) {
  return x && typeof x === 'object' && ('grade' in x || 'studentIdNumber' in x) ? x : {}
}
