import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, it, after } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  LOCAL_MLV_GRADEBOOK_ROW_SCHEMA,
  LOCAL_MLV_TRACK_GRADEBOOK_CATALOG_TRACK_ID,
} from '../../packages/shared/src/campus/index.js';
import {
  createLocalMlvLearningHost,
  resolveWaikeOpsRoot,
} from '../../packages/shared/src/campus/localMlvLearningHost.js';
import { startLocalMlvLearningServer } from '../../packages/shared/src/campus/localMlvLearningServer.js';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OWNER = 'owner-track-gradebook-1';
const STRANGER = 'stranger-track-gradebook-2';
const INSTRUCTOR = 'instructor-track-gradebook-3';
const OTHER_INSTRUCTOR = 'instructor-track-gradebook-4';
const EMPTY_OWNER = 'owner-track-gradebook-empty';
const NOW = '2026-11-05T19:00:00.000Z';
const LOCAL_SECRET = 'local-dev-only';
const WAIKE_OPS_ROOT = resolveWaikeOpsRoot(REPO_ROOT);

const storeDir = mkdtempSync(join(tmpdir(), 'mlv-track-gradebook-'));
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

async function enrollHardware(baseUrl, learnerId, { submitA01 = false, submitA02 = false } = {}) {
  const signedIn = await post(baseUrl, '/api/v1/mlv/local-learning/sign-in', {
    learnerId,
    localSecret: LOCAL_SECRET,
    campusSlug: 'gary',
    now: NOW,
  });
  const token = signedIn.body.token;
  await post(baseUrl, '/api/v1/mlv/local-learning/my-waike/walk', { now: NOW }, token);
  await post(baseUrl, '/api/v1/mlv/local-learning/waike/start-track', {
    catalogTrackId: LOCAL_MLV_TRACK_GRADEBOOK_CATALOG_TRACK_ID,
    now: NOW,
  }, token);
  if (submitA01 || submitA02) {
    const assignmentIds = [submitA01 && 'a01', submitA02 && 'a02'].filter(Boolean);
    for (let index = 0; index < assignmentIds.length; index += 1) {
      const assignmentId = assignmentIds[index];
      await post(baseUrl, '/api/v1/mlv/local-learning/assignments/start', {
        assignmentId,
        now: NOW,
      }, token);
      await post(baseUrl, '/api/v1/mlv/local-learning/assignments/save', {
        assignmentId,
        draft: `Track gradebook draft for ${assignmentId}.`,
        now: NOW,
      }, token);
      await post(baseUrl, '/api/v1/mlv/local-learning/assignments/submit', {
        assignmentId,
        now: NOW,
      }, token);
    }
  }
  return token;
}

describe('MLV HARDWARE_ENGINEERING track gradebook listing', () => {
  it('derives rows from submissions only, honors auth, corrections, reload, and empty track', async () => {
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

      const emptyToken = await enrollHardware(baseUrl, EMPTY_OWNER);
      const emptyList = await get(baseUrl, '/api/v1/mlv/local-learning/gradebook/track', emptyToken);
      assert.equal(emptyList.status, 200);
      assert.deepEqual(emptyList.body.gradebook_rows, []);
      assert.equal(emptyList.body.catalog_track_id, LOCAL_MLV_TRACK_GRADEBOOK_CATALOG_TRACK_ID);
      assert.equal(emptyList.body.grades, null);
      assert.equal(emptyList.body.progress_pct, null);
      assert.equal(emptyList.body.lesson_completed, null);
      assert.equal(emptyList.body.gradebook_written, false);
      assert.equal(emptyList.body.full_18_accepted, false);

      const ownerToken = await enrollHardware(baseUrl, OWNER, { submitA01: true, submitA02: true });
      const a01Progress = await get(
        baseUrl,
        '/api/v1/mlv/local-learning/assignments/progress?assignmentId=a01',
        ownerToken,
      );
      const a01SubmissionRevisionId = a01Progress.body.assignment_progress.submission.revision_id;

      const beforeAssessment = await get(baseUrl, '/api/v1/mlv/local-learning/gradebook/track', ownerToken);
      assert.equal(beforeAssessment.status, 200);
      assert.equal(beforeAssessment.body.gradebook_rows.length, 2);
      const unassessedRow = beforeAssessment.body.gradebook_rows.find((row) => row.assignment_id === 'a02');
      assert.equal(unassessedRow.gradebook_row.unassessed, true);
      assert.equal(unassessedRow.gradebook_row.assessed, false);
      assert.equal(unassessedRow.assessment_score, null);
      assert.equal(unassessedRow.instructor_assessment, null);

      const instructorSignIn = await post(baseUrl, '/api/v1/mlv/local-learning/sign-in', {
        learnerId: INSTRUCTOR,
        localSecret: LOCAL_SECRET,
        now: NOW,
      });
      const instructorToken = instructorSignIn.body.token;

      const instructorDeniedEarly = await get(
        baseUrl,
        `/api/v1/mlv/local-learning/gradebook/track?targetLearnerId=${OWNER}`,
        instructorToken,
      );
      assert.equal(instructorDeniedEarly.status, 403);
      assert.equal(instructorDeniedEarly.body.reason, 'instructor_assessment_view_denied');

      await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-feedback', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        feedback: 'Track listing feedback on a01.',
        now: NOW,
      }, instructorToken);

      const instructorList = await get(
        baseUrl,
        `/api/v1/mlv/local-learning/gradebook/track?targetLearnerId=${OWNER}`,
        instructorToken,
      );
      assert.equal(instructorList.status, 200);
      assert.equal(instructorList.body.gradebook_rows.length, 2);

      const initialScore = 79;
      const initialNote = 'Track gradebook initial note.';
      const assessment = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-assessment', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        score: initialScore,
        note: initialNote,
        submission_revision_id: a01SubmissionRevisionId,
        now: NOW,
      }, instructorToken);
      assert.equal(assessment.status, 200);

      const duplicateAssessment = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-assessment', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        score: 55,
        note: 'duplicate blocked',
        submission_revision_id: a01SubmissionRevisionId,
        now: NOW,
      }, instructorToken);
      assert.equal(duplicateAssessment.status, 403);
      assert.equal(duplicateAssessment.body.reason, 'assessment_already_recorded');

      const ownerTrack = await get(baseUrl, '/api/v1/mlv/local-learning/gradebook/track', ownerToken);
      const assessedA01 = ownerTrack.body.gradebook_rows.find((row) => row.assignment_id === 'a01');
      assert.equal(assessedA01.assessment_score, initialScore);
      assert.equal(assessedA01.gradebook_row.schema, LOCAL_MLV_GRADEBOOK_ROW_SCHEMA);
      assert.equal(assessedA01.gradebook_row.assessed, true);

      const correctedScore = 86;
      const correctedNote = 'Track gradebook corrected note.';
      await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-assessment/correct', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        score: correctedScore,
        note: correctedNote,
        previous_score: initialScore,
        previous_note: initialNote,
        now: NOW,
      }, instructorToken);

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

      const afterCorrect = await get(baseUrl, '/api/v1/mlv/local-learning/gradebook/track', ownerToken);
      const correctedRow = afterCorrect.body.gradebook_rows.find((row) => row.assignment_id === 'a01');
      assert.equal(correctedRow.assessment_score, correctedScore);
      assert.equal(correctedRow.instructor_assessment.note, 'Track gradebook corrected note.');

      const noToken = await get(baseUrl, '/api/v1/mlv/local-learning/gradebook/track', null);
      assert.equal(noToken.status, 403);
      assert.equal(noToken.body.reason, 'auth_required');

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

      const unenrolledTrack = await get(baseUrl, '/api/v1/mlv/local-learning/gradebook/track', strangerSignIn.body.token);
      assert.equal(unenrolledTrack.status, 403);
      assert.equal(unenrolledTrack.body.reason, 'track_not_enrolled');

      const otherInstructorSignIn = await post(baseUrl, '/api/v1/mlv/local-learning/sign-in', {
        learnerId: OTHER_INSTRUCTOR,
        localSecret: LOCAL_SECRET,
        now: NOW,
      });
      const otherInstructorDenied = await get(
        baseUrl,
        `/api/v1/mlv/local-learning/gradebook/track?targetLearnerId=${OWNER}`,
        otherInstructorSignIn.body.token,
      );
      assert.equal(otherInstructorDenied.status, 403);
      assert.equal(otherInstructorDenied.body.reason, 'instructor_assessment_view_denied');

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

      const afterReload = await get(reBase, '/api/v1/mlv/local-learning/gradebook/track', token2);
      assert.equal(afterReload.body.gradebook_rows.length, 2);
      const reloadedA01 = afterReload.body.gradebook_rows.find((row) => row.assignment_id === 'a01');
      assert.equal(reloadedA01.assessment_score, correctedScore);
      assert.equal(afterReload.body.HUMAN, false);
      assert.equal(afterReload.body.RC2, false);
      assert.equal(afterReload.body.V1, false);

      await closeServer(restarted.server);
    } finally {
      await closeServer(server);
    }
  });
});
