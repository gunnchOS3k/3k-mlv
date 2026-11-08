import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  createClearedProtectedLearnerUiState,
  instructorHasProtectedSession,
  learnerHasProtectedSession,
  shouldRenderInstructorProtectedSurfaces,
  shouldRenderLearnerProtectedSurfaces,
} from '../../packages/shared/src/campus/waikeLearningPanelState.js';

describe('WAIKE learning panel protected state isolation', () => {
  it('cleared UI state removes score placeholders and learner payload fields', () => {
    const cleared = createClearedProtectedLearnerUiState();
    assert.equal(cleared.assessScore, '');
    assert.equal(cleared.review, null);
    assert.equal(cleared.gradebookRow, null);
    assert.equal(cleared.catalog, null);
    assert.equal(cleared.draft, '');
    assert.equal(cleared.lessonHtml, '');
  });

  it('protected surfaces require in-memory bearer token', () => {
    assert.equal(learnerHasProtectedSession({ learnerId: 'a', token: null }), false);
    assert.equal(learnerHasProtectedSession({ learnerId: 'a', token: 'tok' }), true);
    assert.equal(shouldRenderLearnerProtectedSurfaces({ learnerId: 'a', token: null }), false);

    assert.equal(instructorHasProtectedSession({ learnerId: 'i', token: 'tok' }), true);
    assert.equal(shouldRenderInstructorProtectedSurfaces({ learnerId: 'i', token: null }), false);
  });

  it('instructor and learner sessions are independent for surface gating', () => {
    assert.equal(
      shouldRenderInstructorProtectedSurfaces({ learnerId: 'i', token: null }),
      false,
    );
    assert.equal(
      shouldRenderLearnerProtectedSurfaces({ learnerId: 'l', token: 'learner-tok' }),
      true,
    );
  });
});
