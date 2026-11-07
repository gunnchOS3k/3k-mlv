import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, it, after } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  LOCAL_MLV_GRADEBOOK_ROW_SCHEMA,
} from '../../packages/shared/src/campus/index.js';
import {
  createLocalMlvLearningHost,
  resolveWaikeOpsRoot,
} from '../../packages/shared/src/campus/localMlvLearningHost.js';
import { startLocalMlvLearningServer } from '../../packages/shared/src/campus/localMlvLearningServer.js';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OWNER = 'owner-gradebook-1';
const STRANGER = 'stranger-gradebook-2';
const INSTRUCTOR = 'instructor-gradebook-3';
const OTHER_INSTRUCTOR = 'instructor-gradebook-4';
const NOW = '2026-11-05T18:00:00.000Z';
const LOCAL_SECRET = 'local-dev-only';
const WAIKE_OPS_ROOT = resolveWaikeOpsRoot(REPO_ROOT);

const storeDir = mkdtempSync(join(tmpdir(), 'mlv-gradebook-'));
after(() => {
  rmSync(storeDir, { recursive: true, force: true });
});

async function post(baseUrl, path, body, token) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

async function get(baseUrl, path, token) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, { headers });
  return { status: res.status, body: await res.json() };
}

async function closeServer(server) {
  if (!server?.listening) return;
  server.closeAllConnections?.();
  await new Promise((resolvePromise, rejectPromise) => {
    server.close((error) => (error ? rejectPromise(error) : resolvePromise()));
  });
}

async function enrollAndSubmit(baseUrl, learnerId) {
  const signedIn = await post(baseUrl, '/api/v1/mlv/local-learning/sign-in', {
    learnerId,
    localSecret: LOCAL_SECRET,
    campusSlug: 'gary',
    now: NOW,
  });
  const token = signedIn.body.token;
  await post(baseUrl, '/api/v1/mlv/local-learning/my-waike/walk', { now: NOW }, token);
  await post(baseUrl, '/api/v1/mlv/local-learning/waike/start-track', {
    catalogTrackId: 'HARDWARE_ENGINEERING',
    now: NOW,
  }, token);
  await post(baseUrl, '/api/v1/mlv/local-learning/assignments/start', {
    assignmentId: 'a01',
    now: NOW,
  }, token);
  const draft = 'Gradebook journey netlist draft.';
  await post(baseUrl, '/api/v1/mlv/local-learning/assignments/save', {
    assignmentId: 'a01',
    draft,
    now: NOW,
  }, token);
  const submitted = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/submit', {
    assignmentId: 'a01',
    now: NOW,
  }, token);
  return {
    token,
    draft,
    submissionRevisionId: submitted.body.assignment_progress.submission.revision_id,
  };
}

describe('MLV learner gradebook and instructor correction journey', () => {
  it('learner reviews assessment, instructor corrects, gradebook stays derived-only, stranger denied', async () => {
    assert.equal(WAIKE_OPS_ROOT !== null, true);

    const host = createLocalMlvLearningHost({
      repoRoot: REPO_ROOT,
      storeDir,
      waikeOpsRoot: WAIKE_OPS_ROOT,
      localSecret: LOCAL_SECRET,
    });
    let server;
    try {
      ({ server } = await startLocalMlvLearningServer(host, { port: 0 }));
      const baseUrl = `http://127.0.0.1:${server.address().port}`;

      const { token: ownerToken, draft, submissionRevisionId } = await enrollAndSubmit(baseUrl, OWNER);

      const instructorSignIn = await post(baseUrl, '/api/v1/mlv/local-learning/sign-in', {
        learnerId: INSTRUCTOR,
        localSecret: LOCAL_SECRET,
        now: NOW,
      });
      const instructorToken = instructorSignIn.body.token;
      const feedbackText = 'Ground reference needs one more pass.';
      await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-feedback', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        feedback: feedbackText,
        now: NOW,
      }, instructorToken);

      const initialScore = 82;
      const initialNote = 'Good structure; naming could tighten.';
      const assessment = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-assessment', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        score: initialScore,
        note: initialNote,
        submission_revision_id: submissionRevisionId,
        now: NOW,
      }, instructorToken);
      assert.equal(assessment.status, 200);
      assert.equal(assessment.body.assessment_score, initialScore);

      const unassessedBefore = await get(
        baseUrl,
        '/api/v1/mlv/local-learning/gradebook/row?assignmentId=a99',
        ownerToken,
      );
      assert.equal(unassessedBefore.status, 200);
      assert.equal(unassessedBefore.body.gradebook_row, null);
      assert.equal(unassessedBefore.body.grades, null);

      const learnerReview = await get(
        baseUrl,
        '/api/v1/mlv/local-learning/assignments/learner-review?assignmentId=a01',
        ownerToken,
      );
      assert.equal(learnerReview.status, 200);
      assert.equal(learnerReview.body.instructor_feedback.text, feedbackText);
      assert.equal(learnerReview.body.instructor_assessment.note, initialNote);
      assert.equal(learnerReview.body.assessment_score, initialScore);
      assert.equal(learnerReview.body.submission.text, draft);
      assert.equal(learnerReview.body.gradebook_row.schema, LOCAL_MLV_GRADEBOOK_ROW_SCHEMA);
      assert.equal(learnerReview.body.gradebook_row.assessed, true);
      assert.equal(learnerReview.body.gradebook_row.submission_linked, true);
      assert.equal(learnerReview.body.grades, null);
      assert.equal(learnerReview.body.lesson_completed, null);

      const gradebook = await get(
        baseUrl,
        '/api/v1/mlv/local-learning/gradebook/row?assignmentId=a01',
        ownerToken,
      );
      assert.equal(gradebook.status, 200);
      assert.equal(gradebook.body.gradebook_row.assessment_score, initialScore);
      assert.equal(gradebook.body.gradebook_written, false);
      assert.equal(gradebook.body.grades, null);

      const instructorView = await get(
        baseUrl,
        `/api/v1/mlv/local-learning/assignments/instructor-assessment/view?targetLearnerId=${OWNER}&assignmentId=a01`,
        instructorToken,
      );
      assert.equal(instructorView.status, 200);
      assert.equal(instructorView.body.instructor_assessment.score, initialScore);

      const learnerCannotAssess = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-assessment', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        score: 50,
        note: 'blocked',
        now: NOW,
      }, ownerToken);
      assert.equal(learnerCannotAssess.status, 403);
      assert.equal(learnerCannotAssess.body.reason, 'instructor_actor_required');

      const otherInstructorSignIn = await post(baseUrl, '/api/v1/mlv/local-learning/sign-in', {
        learnerId: OTHER_INSTRUCTOR,
        localSecret: LOCAL_SECRET,
        now: NOW,
      });
      const deniedView = await get(
        baseUrl,
        `/api/v1/mlv/local-learning/assignments/instructor-assessment/view?targetLearnerId=${OWNER}&assignmentId=a01`,
        otherInstructorSignIn.body.token,
      );
      assert.equal(deniedView.status, 403);
      assert.equal(deniedView.body.reason, 'instructor_assessment_view_denied');

      const correctedScore = 88;
      const correctedNote = 'Naming improved after review.';
      const corrected = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-assessment/correct', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        score: correctedScore,
        note: correctedNote,
        previous_score: initialScore,
        previous_note: initialNote,
        now: NOW,
      }, instructorToken);
      assert.equal(corrected.status, 200);
      assert.equal(corrected.body.assessment_score, correctedScore);
      assert.equal(corrected.body.submission.text, draft);

      const badCorrect = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-assessment/correct', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        score: Number.NaN,
        note: 'bad',
        previous_score: correctedScore,
        previous_note: correctedNote,
        now: NOW,
      }, instructorToken);
      assert.equal(badCorrect.status, 403);
      assert.equal(badCorrect.body.reason, 'score_required');

      const afterBad = await get(
        baseUrl,
        '/api/v1/mlv/local-learning/assignments/learner-review?assignmentId=a01',
        ownerToken,
      );
      assert.equal(afterBad.body.assessment_score, correctedScore);
      assert.equal(afterBad.body.instructor_assessment.note, correctedNote);

      await closeServer(server);
      server = null;

      const hostReload = createLocalMlvLearningHost({
        repoRoot: REPO_ROOT,
        storeDir,
        waikeOpsRoot: WAIKE_OPS_ROOT,
        localSecret: LOCAL_SECRET,
      });
      const restarted = await startLocalMlvLearningServer(hostReload, { port: 0 });
      const reBase = restarted.baseUrl;
      const signAgain = await post(reBase, '/api/v1/mlv/local-learning/sign-in', {
        learnerId: OWNER,
        localSecret: LOCAL_SECRET,
        now: NOW,
      });
      const token2 = signAgain.body.token;
      await post(reBase, '/api/v1/mlv/local-learning/reload', { now: NOW }, token2);

      const reviewAfterReload = await get(
        reBase,
        '/api/v1/mlv/local-learning/assignments/learner-review?assignmentId=a01',
        token2,
      );
      assert.equal(reviewAfterReload.body.assessment_score, correctedScore);
      assert.equal(reviewAfterReload.body.instructor_assessment.corrected_by, INSTRUCTOR);

      const noToken = await get(
        reBase,
        '/api/v1/mlv/local-learning/assignments/learner-review?assignmentId=a01',
        null,
      );
      assert.equal(noToken.status, 403);
      assert.equal(noToken.body.reason, 'auth_required');

      const strangerSignIn = await post(reBase, '/api/v1/mlv/local-learning/sign-in', {
        learnerId: STRANGER,
        localSecret: LOCAL_SECRET,
        now: NOW,
      });
      const strangerToken = strangerSignIn.body.token;

      const strangerReview = await get(
        reBase,
        `/api/v1/mlv/local-learning/assignments/learner-review?assignmentId=a01&requesterId=${OWNER}`,
        strangerToken,
      );
      assert.equal(strangerReview.status, 403);
      assert.equal(strangerReview.body.reason, 'owner_required');

      const unenrolledGradebook = await get(
        reBase,
        '/api/v1/mlv/local-learning/gradebook/row?assignmentId=a01',
        strangerToken,
      );
      assert.equal(unenrolledGradebook.status, 403);
      assert.equal(unenrolledGradebook.body.reason, 'track_not_enrolled');

      await closeServer(restarted.server);
    } finally {
      await closeServer(server);
    }
  });
});
