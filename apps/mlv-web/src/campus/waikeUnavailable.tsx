/** Fail closed when the explicitly pinned workspace dependency is not configured. */
export function createHttpHubClient(): never { throw new Error('School WAIKE workspace unavailable.'); }
export function AssessmentWorkspace() { return <p role="alert">School WAIKE workspace unavailable.</p>; }
export function InstructorQueue() { return <p role="alert">School WAIKE workspace unavailable.</p>; }
