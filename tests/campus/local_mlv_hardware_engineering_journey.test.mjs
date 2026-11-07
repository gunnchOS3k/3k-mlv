import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, it, after } from 'node:test';
import { fileURLToPath } from 'node:url';

import { CAMPUS_MY_WAIKE, LOCAL_MLV_TRACK_GRADEBOOK_CATALOG_TRACK_ID } from '../../packages/shared/src/campus/index.js';
import {
  createLocalMlvLearningHost,
  resolveWaikeOpsRoot,
} from '../../packages/shared/src/campus/localMlvLearningHost.js';
import { startLocalMlvLearningServer } from '../../packages/shared/src/campus/localMlvLearningServer.js';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OWNER = 'owner-he-journey-1';
const INSTRUCTOR = 'instructor-he-journey-2';
const SECOND_CORRECTOR = 'instructor-he-journey-3';
const STRANGER = 'stranger-he-journey-4';
const UNENROLLED = 'unenrolled-he-journey-5';
const NOW = '2026-11-07T04:00:00.000Z';
const LATER = '2026-11-07T04:15:00.000Z';
const LOCAL_SECRET = 'local-dev-only';
const WAIKE_OPS_ROOT = resolveWaikeOpsRoot(REPO_ROOT);

const LESSON_PATH = join(
  WAIKE_OPS_ROOT,
  'curriculum/digital_rc/HARDWARE_ENGINEERING/weeks/w01/lesson.md',
);
const ASSIGNMENT_PATH = join(
  WAIKE_OPS_ROOT,
  'curriculum/digital_rc/HARDWARE_ENGINEERING/assignments/a01.md',
);

const ORIGINAL = 'Original HARDWARE_ENGINEERING A01 end-to-end draft.';
const REVISION = 'Revised HARDWARE_ENGINEERING A01 after instructor return.';

const storeDir = mkdtempSync(join(tmpdir(), 'mlv-he-journey-'));
after(() => {
  rmSync(storeDir, { recursive: true, force: true });
});

function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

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

function assertUnscored(body) {
  assert.equal(body.grades, null);
  assert.equal(body.progress_pct, null);
  assert.equal(body.lesson_completed, null);
  assert.equal(body.gradebook_written, false);
  assert.equal(body.full_18_accepted, false);
  assert.equal(body.HUMAN, false);
  assert.equal(body.RC2, false);
  assert.equal(body.V1, false);
}

describe('MLV HARDWARE_ENGINEERING learner instructor journey', () => {
  it('resolves curriculum, full return path, revision-bound assessment, audit, reload, and denials', async () => {
    assert.equal(WAIKE_OPS_ROOT !== null, true);

    const lessonBytesBefore = sha256File(LESSON_PATH);
    const assignmentBytesBefore = sha256File(ASSIGNMENT_PATH);

    const hostA = createLocalMlvLearningHost({
      repoRoot: REPO_ROOT,
      storeDir,
      waikeOpsRoot: WAIKE_OPS_ROOT,
      localSecret: LOCAL_SECRET,
      authorizedAssessmentCorrectors: [SECOND_CORRECTOR],
    });
    let server;
    try {
      ({ server } = await startLocalMlvLearningServer(hostA, { port: 0 }));
      const baseUrl = `http://127.0.0.1:${server.address().port}`;

      const signedIn = await post(baseUrl, '/api/v1/mlv/local-learning/sign-in', {
        learnerId: OWNER,
        localSecret: LOCAL_SECRET,
        campusSlug: 'gary',
        now: NOW,
      });
      assert.equal(signedIn.status, 200);
      const token = signedIn.body.token;

      const walked = await post(baseUrl, '/api/v1/mlv/local-learning/my-waike/walk', { now: NOW }, token);
      assert.equal(walked.status, 200);
      assert.equal(walked.body.place, CAMPUS_MY_WAIKE);

      const track = await post(baseUrl, '/api/v1/mlv/local-learning/waike/start-track', {
        catalogTrackId: LOCAL_MLV_TRACK_GRADEBOOK_CATALOG_TRACK_ID,
        now: NOW,
      }, token);
      assert.equal(track.body.catalog_track_id, LOCAL_MLV_TRACK_GRADEBOOK_CATALOG_TRACK_ID);

      const catalog = await get(baseUrl, '/api/v1/mlv/local-learning/track/catalog', token);
      assert.equal(catalog.body.lesson_ids.includes('w01'), true);
      assert.equal(catalog.body.assignment_ids.includes('a01'), true);

      const expectedLesson = readFileSync(LESSON_PATH, 'utf8');
      const lesson = await get(baseUrl, '/api/v1/mlv/local-learning/lessons/body?lessonId=w01', token);
      assert.equal(lesson.body.lesson_body, expectedLesson);
      assertUnscored(lesson.body);

      const expectedAssignment = readFileSync(ASSIGNMENT_PATH, 'utf8');
      const assignmentBody = await get(
        baseUrl,
        '/api/v1/mlv/local-learning/assignments/body?assignmentId=a01',
        token,
      );
      assert.equal(assignmentBody.status, 200);
      assert.equal(assignmentBody.body.assignment_body, expectedAssignment);

      const unenrolledSignIn = await post(baseUrl, '/api/v1/mlv/local-learning/sign-in', {
        learnerId: UNENROLLED,
        localSecret: LOCAL_SECRET,
        now: NOW,
      });
      const unenrolledLesson = await get(
        baseUrl,
        '/api/v1/mlv/local-learning/lessons/body?lessonId=w01',
        unenrolledSignIn.body.token,
      );
      assert.equal(unenrolledLesson.status, 403);
      assert.equal(unenrolledLesson.body.reason, 'track_not_enrolled');

      await post(baseUrl, '/api/v1/mlv/local-learning/assignments/start', {
        assignmentId: 'a01',
        now: NOW,
      }, token);
      await post(baseUrl, '/api/v1/mlv/local-learning/assignments/save', {
        assignmentId: 'a01',
        draft: ORIGINAL,
        now: NOW,
      }, token);
      const submitted = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/submit', {
        assignmentId: 'a01',
        now: NOW,
      }, token);
      const firstRevisionId = submitted.body.assignment_progress.submission.revision_id;
      assert.equal(typeof firstRevisionId, 'string');

      const instructorSignIn = await post(baseUrl, '/api/v1/mlv/local-learning/sign-in', {
        learnerId: INSTRUCTOR,
        localSecret: LOCAL_SECRET,
        now: NOW,
      });
      const instructorToken = instructorSignIn.body.token;

      await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-feedback', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        feedback: 'Linked instructor before return.',
        now: NOW,
      }, instructorToken);

      const returned = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/return', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        note: 'Name the ground node, then resubmit.',
        now: NOW,
      }, instructorToken);
      assert.equal(returned.status, 200);
      assert.equal(returned.body.revision_request.text, 'Name the ground node, then resubmit.');

      const strangerSignIn = await post(baseUrl, '/api/v1/mlv/local-learning/sign-in', {
        learnerId: STRANGER,
        localSecret: LOCAL_SECRET,
        now: NOW,
      });
      const strangerReturn = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/return', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        note: 'Stranger denied.',
        now: NOW,
      }, strangerSignIn.body.token);
      assert.equal(strangerReturn.status, 403);
      assert.equal(strangerReturn.body.reason, 'instructor_return_denied');

      const progressAfterReturn = await get(
        baseUrl,
        '/api/v1/mlv/local-learning/assignments/progress?assignmentId=a01',
        token,
      );
      assert.equal(progressAfterReturn.body.assignment_progress.revision_request.status, 'open');
      assert.equal(progressAfterReturn.body.assignment_progress.submission.text, ORIGINAL);
      assert.equal(progressAfterReturn.body.grades, null);
      assert.equal(progressAfterReturn.body.progress_pct, null);

      const revised = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/save', {
        assignmentId: 'a01',
        draft: REVISION,
        now: LATER,
      }, token);
      assert.equal(revised.status, 200);
      assert.equal(revised.body.assignment_progress.draft, REVISION);

      const resubmitted = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/submit', {
        assignmentId: 'a01',
        now: LATER,
      }, token);
      const latestRevisionId = resubmitted.body.assignment_progress.submission.revision_id;
      assert.notEqual(latestRevisionId, firstRevisionId);
      assert.equal(resubmitted.body.assignment_progress.prior_submission.revision_id, firstRevisionId);

      const staleAssess = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-assessment', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        score: 66,
        note: 'Must not bind to superseded revision.',
        submission_revision_id: firstRevisionId,
        now: LATER,
      }, instructorToken);
      assert.equal(staleAssess.status, 403);
      assert.equal(staleAssess.body.reason, 'submission_revision_stale');

      const initialScore = 84;
      const initialNote = 'Revision matches rubric.';
      const assessment = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-assessment', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        score: initialScore,
        note: initialNote,
        submission_revision_id: latestRevisionId,
        now: LATER,
      }, instructorToken);
      assert.equal(assessment.status, 200);
      assert.equal(assessment.body.instructor_assessment.submission_revision_id, latestRevisionId);

      const duplicateAssess = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-assessment', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        score: 99,
        note: 'duplicate blocked',
        submission_revision_id: latestRevisionId,
        now: LATER,
      }, instructorToken);
      assert.equal(duplicateAssess.status, 403);
      assert.equal(duplicateAssess.body.reason, 'assessment_already_recorded');

      const learnerReview = await get(
        baseUrl,
        '/api/v1/mlv/local-learning/assignments/learner-review?assignmentId=a01',
        token,
      );
      assert.equal(learnerReview.body.submission.text, REVISION);
      assert.equal(learnerReview.body.prior_submission.text, ORIGINAL);
      assert.equal(learnerReview.body.revision_request.text, 'Name the ground node, then resubmit.');
      assert.equal(learnerReview.body.revision_history.length, 2);
      assert.equal(learnerReview.body.assessment_score, initialScore);
      assert.equal(learnerReview.body.assessment_matches_latest_submission, true);

      const trackGradebook = await get(baseUrl, '/api/v1/mlv/local-learning/gradebook/track', token);
      const row = trackGradebook.body.gradebook_rows.find((item) => item.assignment_id === 'a01');
      assert.equal(row.submission.revision_id, latestRevisionId);
      assert.equal(row.assessment_score, initialScore);
      assert.equal(row.revision_request.text, 'Name the ground node, then resubmit.');

      const correctedScore = 88;
      const correctedNote = 'Allowlisted corrector adjustment.';
      const corrected = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-assessment/correct', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        score: correctedScore,
        note: correctedNote,
        previous_score: initialScore,
        previous_note: initialNote,
        now: LATER,
      }, instructorSignIn.body.token);
      assert.equal(corrected.status, 200);
      assert.equal(typeof corrected.body.revision_id, 'string');

      const secondCorrectorSignIn = await post(baseUrl, '/api/v1/mlv/local-learning/sign-in', {
        learnerId: SECOND_CORRECTOR,
        localSecret: LOCAL_SECRET,
        now: NOW,
      });
      const audit = await get(
        baseUrl,
        `/api/v1/mlv/local-learning/assignments/instructor-assessment/audit?targetLearnerId=${OWNER}&assignmentId=a01`,
        secondCorrectorSignIn.body.token,
      );
      assert.equal(audit.status, 200);
      assert.equal(audit.body.correction_history_exists, true);

      const conflict = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-assessment/correct', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        score: 50,
        note: 'conflict',
        previous_score: initialScore,
        previous_note: initialNote,
        now: LATER,
      }, secondCorrectorSignIn.body.token);
      assert.equal(conflict.status, 403);
      assert.equal(conflict.body.reason, 'assessment_correction_conflict');

      await closeServer(server);
      server = null;

      const hostB = createLocalMlvLearningHost({
        repoRoot: REPO_ROOT,
        storeDir,
        waikeOpsRoot: WAIKE_OPS_ROOT,
        localSecret: LOCAL_SECRET,
        authorizedAssessmentCorrectors: [SECOND_CORRECTOR],
      });
      const restarted = await startLocalMlvLearningServer(hostB, { port: 0 });
      const signAgain = await post(restarted.baseUrl, '/api/v1/mlv/local-learning/sign-in', {
        learnerId: OWNER,
        localSecret: LOCAL_SECRET,
        now: LATER,
      });
      const tokenAfterRestart = signAgain.body.token;
      const reloaded = await post(
        restarted.baseUrl,
        '/api/v1/mlv/local-learning/reload',
        { now: LATER },
        tokenAfterRestart,
      );
      assert.equal(reloaded.status, 200);

      const afterReload = await get(
        restarted.baseUrl,
        '/api/v1/mlv/local-learning/assignments/learner-review?assignmentId=a01',
        tokenAfterRestart,
      );
      assert.equal(afterReload.body.submission.text, REVISION);
      assert.equal(afterReload.body.assessment_score, correctedScore);
      assert.equal(afterReload.body.instructor_assessment.submission_revision_id, latestRevisionId);
      assert.equal(afterReload.body.revision_history.length, 2);

      const correctorSignInAgain = await post(restarted.baseUrl, '/api/v1/mlv/local-learning/sign-in', {
        learnerId: SECOND_CORRECTOR,
        localSecret: LOCAL_SECRET,
        now: LATER,
      });
      const auditAfterReload = await get(
        restarted.baseUrl,
        `/api/v1/mlv/local-learning/assignments/instructor-assessment/audit?targetLearnerId=${OWNER}&assignmentId=a01`,
        correctorSignInAgain.body.token,
      );
      assert.equal(auditAfterReload.body.correction_history.length, 1);

      await closeServer(restarted.server);
    } finally {
      await closeServer(server);
    }

    assert.equal(sha256File(LESSON_PATH), lessonBytesBefore);
    assert.equal(sha256File(ASSIGNMENT_PATH), assignmentBytesBefore);
  });
});
