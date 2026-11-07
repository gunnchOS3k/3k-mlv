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
const OWNER = 'owner-authorized-corrector-1';
const INSTRUCTOR = 'instructor-authorized-corrector-2';
const SECOND_CORRECTOR = 'instructor-authorized-corrector-3';
const STRANGER = 'stranger-authorized-corrector-4';
const UNAUTHORIZED_INSTRUCTOR = 'instructor-authorized-corrector-5';
const NOW = '2026-11-06T22:00:00.000Z';
const LOCAL_SECRET = 'local-dev-only';
const WAIKE_OPS_ROOT = resolveWaikeOpsRoot(REPO_ROOT);

const storeDir = mkdtempSync(join(tmpdir(), 'mlv-authorized-corrector-'));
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

function assertUnscored(body, { includeLessonCompleted = true } = {}) {
  assert.equal(body.grades, null);
  assert.equal(body.progress_pct, null);
  if (includeLessonCompleted) {
    assert.equal(body.lesson_completed, null);
  }
  assert.equal(body.gradebook_written, false);
  assert.equal(body.full_18_accepted, false);
  assert.equal(body.HUMAN, false);
  assert.equal(body.RC2, false);
  assert.equal(body.V1, false);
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
  const draft = 'Authorized corrector journey netlist draft.';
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

describe('MLV authorized second assessment corrector', () => {
  it('allows configured corrector to fix scores, learner sees track list live, others denied', async () => {
    assert.equal(WAIKE_OPS_ROOT !== null, true);

    const host = createLocalMlvLearningHost({
      repoRoot: REPO_ROOT,
      storeDir,
      waikeOpsRoot: WAIKE_OPS_ROOT,
      localSecret: LOCAL_SECRET,
      authorizedAssessmentCorrectors: [SECOND_CORRECTOR],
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

      const initialScore = 81;
      const initialNote = 'Solid baseline before peer review.';
      const assessment = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-assessment', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        score: initialScore,
        note: initialNote,
        submission_revision_id: submissionRevisionId,
        now: NOW,
      }, instructorToken);
      assert.equal(assessment.status, 200);
      assert.equal(assessment.body.instructor_id, INSTRUCTOR);

      const unauthorizedSignIn = await post(baseUrl, '/api/v1/mlv/local-learning/sign-in', {
        learnerId: UNAUTHORIZED_INSTRUCTOR,
        localSecret: LOCAL_SECRET,
        now: NOW,
      });
      const unauthorizedToken = unauthorizedSignIn.body.token;

      const unauthorizedView = await get(
        baseUrl,
        `/api/v1/mlv/local-learning/assignments/instructor-assessment/view?targetLearnerId=${OWNER}&assignmentId=a01`,
        unauthorizedToken,
      );
      assert.equal(unauthorizedView.status, 403);
      assert.equal(unauthorizedView.body.reason, 'instructor_assessment_view_denied');

      const unauthorizedCorrect = await post(
        baseUrl,
        '/api/v1/mlv/local-learning/assignments/instructor-assessment/correct',
        {
          targetLearnerId: OWNER,
          assignmentId: 'a01',
          score: 50,
          note: 'blocked',
          now: NOW,
        },
        unauthorizedToken,
      );
      assert.equal(unauthorizedCorrect.status, 403);
      assert.equal(unauthorizedCorrect.body.reason, 'instructor_correction_denied');

      const secondSignIn = await post(baseUrl, '/api/v1/mlv/local-learning/sign-in', {
        learnerId: SECOND_CORRECTOR,
        localSecret: LOCAL_SECRET,
        now: NOW,
      });
      const secondToken = secondSignIn.body.token;

      const secondView = await get(
        baseUrl,
        `/api/v1/mlv/local-learning/assignments/instructor-assessment/view?targetLearnerId=${OWNER}&assignmentId=a01`,
        secondToken,
      );
      assert.equal(secondView.status, 200);
      assert.equal(secondView.body.instructor_assessment.instructor_id, INSTRUCTOR);
      assert.equal(secondView.body.assessment_score, initialScore);

      const correctedScore = 90;
      const correctedNote = 'Peer corrector tightened naming consistency.';
      const corrected = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-assessment/correct', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        score: correctedScore,
        note: correctedNote,
        previous_score: initialScore,
        previous_note: initialNote,
        now: NOW,
      }, secondToken);
      assert.equal(corrected.status, 200);
      assert.equal(corrected.body.corrected_by, SECOND_CORRECTOR);
      assert.equal(corrected.body.instructor_id, INSTRUCTOR);
      assert.equal(corrected.body.submission.text, draft);
      assertUnscored(corrected.body, { includeLessonCompleted: false });

      const badCorrect = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-assessment/correct', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        score: Number.NaN,
        note: '',
        previous_score: correctedScore,
        previous_note: correctedNote,
        now: NOW,
      }, secondToken);
      assert.equal(badCorrect.status, 403);
      assert.equal(badCorrect.body.reason, 'score_required');

      const learnerReview = await get(
        baseUrl,
        '/api/v1/mlv/local-learning/assignments/learner-review?assignmentId=a01',
        ownerToken,
      );
      assert.equal(learnerReview.status, 200);
      assert.equal(learnerReview.body.assessment_score, correctedScore);
      assert.equal(learnerReview.body.instructor_assessment.note, correctedNote);
      assert.equal(learnerReview.body.instructor_assessment.corrected_by, SECOND_CORRECTOR);
      assert.equal(learnerReview.body.instructor_assessment.instructor_id, INSTRUCTOR);
      assert.equal(learnerReview.body.gradebook_row.schema, LOCAL_MLV_GRADEBOOK_ROW_SCHEMA);
      assertUnscored(learnerReview.body);

      const ownerTrack = await get(baseUrl, '/api/v1/mlv/local-learning/gradebook/track', ownerToken);
      assert.equal(ownerTrack.status, 200);
      const trackRow = ownerTrack.body.gradebook_rows.find((row) => row.assignment_id === 'a01');
      assert.equal(trackRow.assessment_score, correctedScore);
      assert.equal(trackRow.instructor_assessment.corrected_by, SECOND_CORRECTOR);
      assertUnscored(ownerTrack.body);

      const secondTrackView = await get(
        baseUrl,
        `/api/v1/mlv/local-learning/gradebook/track?targetLearnerId=${OWNER}`,
        secondToken,
      );
      assert.equal(secondTrackView.status, 200);
      assert.equal(secondTrackView.body.gradebook_rows.length, 1);

      const strangerSignIn = await post(baseUrl, '/api/v1/mlv/local-learning/sign-in', {
        learnerId: STRANGER,
        localSecret: LOCAL_SECRET,
        now: NOW,
      });
      const strangerDenied = await get(
        baseUrl,
        `/api/v1/mlv/local-learning/gradebook/track?requesterId=${OWNER}`,
        strangerSignIn.body.token,
      );
      assert.equal(strangerDenied.status, 403);
      assert.equal(strangerDenied.body.reason, 'owner_required');
    } finally {
      await closeServer(server);
    }
  });
});
