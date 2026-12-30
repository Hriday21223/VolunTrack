// Getting-started checklist for schools, organizations and Task Makers
// (#1805, feature `onboarding_checklist`). Pure: facts in, steps out
// (tests/onboardingSteps.test.js). Students have their own first-week list
// (src/lib/firstWeek.js). Each step is { id, done }; the words and links
// live in src/components/OnboardingChecklist.jsx.

export const ONBOARDING_ROLES = ['school', 'school_staff', 'org', 'volunteer']

export function onboardingSteps(role, f = {}) {
  if (role === 'school' || role === 'school_staff') {
    const steps = [
      { id: 'school_contact', done: !!f.contactEmail },
      { id: 'school_rules', done: !!f.hasRequirements },
      { id: 'school_students', done: Number(f.students) > 0 },
    ]
    if (role === 'school') steps.push({ id: 'school_helper', done: Number(f.staff) > 0 })
    steps.push({ id: 'school_hours', done: Number(f.approvedLogs) > 0 })
    return steps
  }
  if (role === 'org') {
    return [
      { id: 'org_profile', done: !!f.profileAbout },
      { id: 'org_schools', done: Number(f.schools) > 0 },
      { id: 'org_rules', done: !!f.hasRequirements },
    ]
  }
  if (role === 'volunteer') {
    return [
      { id: 'tm_profile', done: !!f.profileAbout },
      { id: 'tm_task', done: Number(f.tasks) > 0 },
      { id: 'tm_signup', done: Number(f.signups) > 0 },
    ]
  }
  return []
}
