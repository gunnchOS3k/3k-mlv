/**
 * Client-side protected learner UI state: must clear on logout, failed auth, and identity change.
 */

export const DEFAULT_INSTRUCTOR_ASSESS_NOTE = 'Revision matches rubric.';
export const DEFAULT_RETURN_NOTE = 'Name the ground node, then resubmit.';
export const DEFAULT_FEEDBACK_NOTE = 'Reviewing your submission.';

/** Fields that must not leak across unauthorized learner/instructor sessions. */
export function createClearedProtectedLearnerUiState() {
  return {
    catalog: null,
    selectedLessonId: '',
    selectedAssignmentId: '',
    lessonHtml: '',
    assignmentHtml: '',
    draft: '',
    progress: null,
    review: null,
    gradebookRow: null,
    instructorGradebook: null,
    audit: null,
    assessScore: '',
    assessNote: DEFAULT_INSTRUCTOR_ASSESS_NOTE,
    returnNote: DEFAULT_RETURN_NOTE,
    feedbackNote: DEFAULT_FEEDBACK_NOTE,
  };
}

export function learnerHasProtectedSession(learnerSession) {
  return Boolean(learnerSession?.token);
}

export function instructorHasProtectedSession(instructorSession) {
  return Boolean(instructorSession?.token);
}

export function shouldRenderLearnerProtectedSurfaces(learnerSession) {
  return learnerHasProtectedSession(learnerSession);
}

export function shouldRenderInstructorProtectedSurfaces(instructorSession) {
  return instructorHasProtectedSession(instructorSession);
}
