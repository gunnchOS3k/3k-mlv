import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, it, after } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  createLocalMlvLearningHost,
  resolveWaikeOpsRoot,
} from '../../packages/shared/src/campus/localMlvLearningHost.js';
import { startLocalMlvLearningServer } from '../../packages/shared/src/campus/localMlvLearningServer.js';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OWNER = 'owner-assessment-audit-1';
const INSTRUCTOR = 'instructor-assessment-audit-2';
const SECOND_CORRECTOR = 'instructor-assessment-audit-3';
const UNAUTHORIZED_INSTRUCTOR = 'instructor-assessment-audit-4';
const NOW = '2026-11-06T23:00:00.000Z';
const LOCAL_SECRET = 'local-dev-only';
const WAIKE_OPS_ROOT = resolveWaikeOpsRoot(REPO_ROOT);

const storeDir = mkdtempSync(join(tmpdir(), 'mlv-assessment-audit-'));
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
  await post(baseUrl, '/api/v1/mlv/local-learning/assignments/save', {
    assignmentId: 'a01',
    draft: 'Assessment audit journey draft.',
    now: NOW,
  }, token);
  const submitted = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/submit', {
    assignmentId: 'a01',
    now: NOW,
  }, token);
  return {
    token,
    submissionRevisionId: submitted.body.assignment_progress.submission.revision_id,
  };
}

describe('MLV durable assessment correction audit', () => {
  it('keeps history across reload; audit gated; conflict and replay leave state intact', async () => {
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

      const { token: ownerToken, submissionRevisionId } = await enrollAndSubmit(baseUrl, OWNER);

      const instructorSignIn = await post(baseUrl, '/api/v1/mlv/local-learning/sign-in', {
        learnerId: INSTRUCTOR,
        localSecret: LOCAL_SECRET,
        now: NOW,
      });
      const instructorToken = instructorSignIn.body.token;

      const initialScore = 77;
      const initialNote = 'Baseline assessment note.';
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
      assert.equal(typeof assessment.body.instructor_assessment.assessment_id, 'string');

      await post(baseUrl, '/api/v1/mlv/local-learning/assignments/start', {
        assignmentId: 'a02',
        now: NOW,
      }, ownerToken);
      await post(baseUrl, '/api/v1/mlv/local-learning/assignments/save', {
        assignmentId: 'a02',
        draft: 'Second assignment for forbidden metadata probe.',
        now: NOW,
      }, ownerToken);
      const a02Submitted = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/submit', {
        assignmentId: 'a02',
        now: NOW,
      }, ownerToken);

      const forbiddenCreate = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-assessment', {
        targetLearnerId: OWNER,
        assignmentId: 'a02',
        score: 50,
        note: 'blocked',
        assessment_id: 'client-asmt',
        submission_revision_id: a02Submitted.body.assignment_progress.submission.revision_id,
        now: NOW,
      }, instructorToken);
      assert.equal(forbiddenCreate.status, 403);
      assert.equal(forbiddenCreate.body.reason, 'assessment_client_metadata_forbidden');

      const unauthorizedSignIn = await post(baseUrl, '/api/v1/mlv/local-learning/sign-in', {
        learnerId: UNAUTHORIZED_INSTRUCTOR,
        localSecret: LOCAL_SECRET,
        now: NOW,
      });
      const unauthorizedToken = unauthorizedSignIn.body.token;

      const unauthorizedAudit = await get(
        baseUrl,
        `/api/v1/mlv/local-learning/assignments/instructor-assessment/audit?targetLearnerId=${OWNER}&assignmentId=a01`,
        unauthorizedToken,
      );
      assert.equal(unauthorizedAudit.status, 403);
      assert.equal(unauthorizedAudit.body.reason, 'instructor_assessment_audit_denied');

      const secondSignIn = await post(baseUrl, '/api/v1/mlv/local-learning/sign-in', {
        learnerId: SECOND_CORRECTOR,
        localSecret: LOCAL_SECRET,
        now: NOW,
      });
      const secondToken = secondSignIn.body.token;

      const firstCorrectedScore = 84;
      const firstCorrectedNote = 'First authorized correction.';
      const firstCorrect = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-assessment/correct', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        score: firstCorrectedScore,
        note: firstCorrectedNote,
        previous_score: initialScore,
        previous_note: initialNote,
        now: NOW,
      }, secondToken);
      assert.equal(firstCorrect.status, 200);
      assert.equal(firstCorrect.body.corrected_by, SECOND_CORRECTOR);
      assert.equal(firstCorrect.body.instructor_id, INSTRUCTOR);
      assert.equal(typeof firstCorrect.body.revision_id, 'string');
      const firstRevisionId = firstCorrect.body.revision_id;
      assertUnscored(firstCorrect.body, { includeLessonCompleted: false });

      const secondCorrectedScore = 91;
      const secondCorrectedNote = 'Second sequential correction.';
      const secondCorrect = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-assessment/correct', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        score: secondCorrectedScore,
        note: secondCorrectedNote,
        previous_score: firstCorrectedScore,
        previous_note: firstCorrectedNote,
        now: NOW,
      }, instructorToken);
      assert.equal(secondCorrect.status, 200);
      assert.equal(secondCorrect.body.corrected_by, INSTRUCTOR);
      assert.notEqual(secondCorrect.body.revision_id, firstRevisionId);

      const instructorAudit = await get(
        baseUrl,
        `/api/v1/mlv/local-learning/assignments/instructor-assessment/audit?targetLearnerId=${OWNER}&assignmentId=a01`,
        instructorToken,
      );
      assert.equal(instructorAudit.status, 200);
      assert.equal(instructorAudit.body.correction_history.length, 2);
      assert.equal(instructorAudit.body.correction_history[0].previous.score, initialScore);
      assert.equal(instructorAudit.body.correction_history[0].new.score, firstCorrectedScore);
      assert.equal(instructorAudit.body.correction_history[1].previous.score, firstCorrectedScore);
      assert.equal(instructorAudit.body.correction_history[1].new.score, secondCorrectedScore);
      assert.equal(instructorAudit.body.correction_history[0].actor_id, SECOND_CORRECTOR);
      assert.equal(instructorAudit.body.correction_history[1].actor_id, INSTRUCTOR);
      assert.equal(typeof instructorAudit.body.correction_history[0].revision_id, 'string');
      assert.equal(typeof instructorAudit.body.correction_history[0].corrected_at, 'string');

      const conflict = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-assessment/correct', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        score: 40,
        note: 'stale previous',
        previous_score: initialScore,
        previous_note: initialNote,
        now: NOW,
      }, secondToken);
      assert.equal(conflict.status, 403);
      assert.equal(conflict.body.reason, 'assessment_correction_conflict');
      assert.equal(conflict.body.assessment_score, secondCorrectedScore);

      const replay = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-assessment/correct', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        score: 50,
        note: 'replay revision',
        previous_score: secondCorrectedScore,
        previous_note: secondCorrectedNote,
        revision_id: firstRevisionId,
        now: NOW,
      }, secondToken);
      assert.equal(replay.status, 403);
      assert.equal(replay.body.reason, 'assessment_revision_replay');
      assert.equal(replay.body.assessment_score, secondCorrectedScore);

      const learnerReview = await get(
        baseUrl,
        '/api/v1/mlv/local-learning/assignments/learner-review?assignmentId=a01',
        ownerToken,
      );
      assert.equal(learnerReview.status, 200);
      assert.equal(learnerReview.body.assessment_score, secondCorrectedScore);
      assert.equal(learnerReview.body.instructor_assessment.instructor_id, INSTRUCTOR);
      assert.equal(learnerReview.body.instructor_assessment.corrected_by, INSTRUCTOR);
      assert.equal(learnerReview.body.instructor_assessment.latest_revision_id, secondCorrect.body.revision_id);
      assert.equal(learnerReview.body.instructor_assessment.correction_history_exists, true);
      assert.equal(learnerReview.body.instructor_assessment.correction_history, undefined);
      assertUnscored(learnerReview.body);

      const learnerAuditDenied = await get(
        baseUrl,
        `/api/v1/mlv/local-learning/assignments/instructor-assessment/audit?targetLearnerId=${OWNER}&assignmentId=a01`,
        ownerToken,
      );
      assert.equal(learnerAuditDenied.status, 403);
      assert.equal(learnerAuditDenied.body.reason, 'instructor_actor_required');

      await post(baseUrl, '/api/v1/mlv/local-learning/reload', { now: NOW }, ownerToken);

      const auditAfterReload = await get(
        baseUrl,
        `/api/v1/mlv/local-learning/assignments/instructor-assessment/audit?targetLearnerId=${OWNER}&assignmentId=a01`,
        secondToken,
      );
      assert.equal(auditAfterReload.status, 200);
      assert.equal(auditAfterReload.body.correction_history.length, 2);
      assert.equal(auditAfterReload.body.instructor_assessment.instructor_id, INSTRUCTOR);
      assert.equal(auditAfterReload.body.instructor_assessment.score, secondCorrectedScore);

      const trackAfterReload = await get(baseUrl, '/api/v1/mlv/local-learning/gradebook/track', ownerToken);
      const trackRow = trackAfterReload.body.gradebook_rows.find((row) => row.assignment_id === 'a01');
      assert.equal(trackRow.assessment_score, secondCorrectedScore);
      assert.equal(trackRow.instructor_assessment.correction_history_exists, true);
      assert.equal(trackRow.instructor_assessment.latest_revision_id, secondCorrect.body.revision_id);
    } finally {
      await closeServer(server);
    }
  });
});
