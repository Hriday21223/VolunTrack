// Whether there is a job to show on check-in (#759): the job a volunteer
// claimed or was given, or the organizer's note for everyone.
export const hasJobs = (jobs) => Boolean(jobs?.job || jobs?.everyone)
