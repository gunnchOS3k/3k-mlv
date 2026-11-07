import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, it, after } from 'node:test';
import { fileURLToPath } from 'node:url';

import { LOCAL_MLV_TRACK_GRADEBOOK_CATALOG_TRACK_ID } from '../../packages/shared/src/campus/index.js';
import {
  createLocalMlvLearningHost,
  resolveWaikeOpsRoot,
} from '../../packages/shared/src/campus/localMlvLearningHost.js';
import { startLocalMlvLearningServer } from '../../packages/shared/src/campus/localMlvLearningServer.js';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OWNER = 'owner-assignment-return-1';
const INSTRUCTOR = 'instructor-assignment-return-2';
const STRANGER = 'stranger-assignment-return-3';
const NOW = '2026-11-06T21:10:00.000Z';
const LATER = '2026-11-06T21:20:00.000Z';
const LOCAL_SECRET = 'local-dev-only';
const WAIKE_OPS_ROOT = resolveWaikeOpsRoot(REPO_ROOT);
const ORIGINAL = 'Original HARDWARE_ENGINEERING A01 draft.';
const REVISION = 'Revised HARDWARE_ENGINEERING A01 draft after instructor return.';

const storeDir = mkdtempSync(join(tmpdir(), 'mlv-assignment-return-'));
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

function assertUnscored(body) {
  assert.equal(body.grades, null);
  assert.equal(body.progress_pct, null);
  assert.equal(body.lesson_completed, null);
  assert.equal(body.full_18_accepted, false);
  assert.equal(body.gradebook_written, false);
  assert.equal(body.HUMAN, false);
  assert.equal(body.RC2, false);
  assert.equal(body.V1, false);
}

describe('MLV instructor return and learner resubmit', () => {
  it('returns one HARDWARE_ENGINEERING submission and resubmits in the same session without /reload', async () => {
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

      const signedIn = await post(baseUrl, '/api/v1/mlv/local-learning/sign-in', {
        learnerId: OWNER,
        localSecret: LOCAL_SECRET,
        campusSlug: 'gary',
        now: NOW,
      });
      assert.equal(signedIn.status, 200);
      const token = signedIn.body.token;
      await post(baseUrl, '/api/v1/mlv/local-learning/my-waike/walk', { now: NOW }, token);
      const track = await post(baseUrl, '/api/v1/mlv/local-learning/waike/start-track', {
        catalogTrackId: 'HARDWARE_ENGINEERING',
        now: NOW,
      }, token);
      assert.equal(track.body.catalog_track_id, LOCAL_MLV_TRACK_GRADEBOOK_CATALOG_TRACK_ID);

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
      assert.equal(submitted.status, 200);
      assert.equal(submitted.body.assignment_progress.submission.text, ORIGINAL);
      assertUnscored(submitted.body);

      const quietSave = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/save', {
        assignmentId: 'a01',
        draft: 'silent unsubmit',
        now: NOW,
      }, token);
      assert.equal(quietSave.status, 403);
      assert.equal(quietSave.body.reason, 'revision_return_required');
      assert.equal(quietSave.body.submission.text, ORIGINAL);

      const earlyReturn = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/return', {
        targetLearnerId: OWNER,
        assignmentId: 'a02',
        note: 'not started',
        now: NOW,
      }, token);
      assert.equal(earlyReturn.status, 403);
      assert.equal(earlyReturn.body.reason, 'instructor_actor_required');

      const instructorSignIn = await post(baseUrl, '/api/v1/mlv/local-learning/sign-in', {
        learnerId: INSTRUCTOR,
        localSecret: LOCAL_SECRET,
        now: NOW,
      });
      const instructorToken = instructorSignIn.body.token;
      const beforeSubmit = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/return', {
        targetLearnerId: OWNER,
        assignmentId: 'a02',
        note: 'No standing submission.',
        now: NOW,
      }, instructorToken);
      assert.equal(beforeSubmit.status, 403);
      assert.equal(beforeSubmit.body.reason, 'submission_required');

      const linked = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-feedback', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        feedback: 'Return this netlist after you name the ground node.',
        now: NOW,
      }, instructorToken);
      assert.equal(linked.status, 200);

      const strangerSignIn = await post(baseUrl, '/api/v1/mlv/local-learning/sign-in', {
        learnerId: STRANGER,
        localSecret: LOCAL_SECRET,
        now: NOW,
      });
      const strangerReturn = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/return', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        note: 'Stranger cannot return work.',
        now: NOW,
      }, strangerSignIn.body.token);
      assert.equal(strangerReturn.status, 403);
      assert.equal(strangerReturn.body.reason, 'instructor_return_denied');
      assertUnscored(strangerReturn.body);

      const returned = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/return', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        note: 'Name the ground node, then resubmit this draft.',
        now: NOW,
      }, instructorToken);
      assert.equal(returned.status, 200);
      assert.equal(returned.body.revision_request.status, 'open');
      assert.equal(returned.body.revision_request.instructor_id, INSTRUCTOR);
      assert.equal(returned.body.submission.text, ORIGINAL);
      assert.equal(returned.body.assessment_score, null);
      assertUnscored(returned.body);

      const duplicate = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/return', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        note: 'Second return while open.',
        now: NOW,
      }, instructorToken);
      assert.equal(duplicate.status, 403);
      assert.equal(duplicate.body.reason, 'revision_already_open');

      const duringOpen = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-assessment', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        score: 90,
        note: 'Must not score text that is out for revision.',
        submission_revision_id: submitted.body.assignment_progress.submission.revision_id,
        now: NOW,
      }, instructorToken);
      assert.equal(duringOpen.status, 403);
      assert.equal(duringOpen.body.reason, 'revision_open');
      assertUnscored(duringOpen.body);

      const revised = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/save', {
        assignmentId: 'a01',
        draft: REVISION,
        now: LATER,
      }, token);
      assert.equal(revised.status, 200);
      assert.equal(revised.body.assignment_progress.draft, REVISION);
      assert.equal(revised.body.assignment_progress.phase, 'submitted');
      assert.equal(revised.body.assignment_progress.submission.text, ORIGINAL);
      assert.equal(revised.body.learner_session_phase, 'saved');
      assertUnscored(revised.body);

      const sameText = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/submit', {
        assignmentId: 'a01',
        draft: ORIGINAL,
        now: LATER,
      }, token);
      assert.equal(sameText.status, 403);
      assert.equal(sameText.body.reason, 'revision_draft_required');

      const resubmitted = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/submit', {
        assignmentId: 'a01',
        now: LATER,
      }, token);
      assert.equal(resubmitted.status, 200);
      assert.equal(resubmitted.body.assignment_progress.submission.text, REVISION);
      assert.equal(resubmitted.body.assignment_progress.prior_submission.text, ORIGINAL);
      assert.equal(resubmitted.body.assignment_progress.revision_request.status, 'resubmitted');
      assert.equal(resubmitted.body.assessment_score, null);
      assertUnscored(resubmitted.body);

      const gradebook = await get(baseUrl, '/api/v1/mlv/local-learning/gradebook/track', token);
      assert.equal(gradebook.status, 200);
      assert.equal(gradebook.body.gradebook_rows.length, 1);
      assert.equal(gradebook.body.gradebook_rows[0].assessment_score, null);
      assert.equal(gradebook.body.gradebook_rows[0].gradebook_row.assessed, false);
      assert.equal(gradebook.body.grades, null);
      assert.equal(gradebook.body.progress_pct, null);
      assert.equal(gradebook.body.lesson_completed, null);
      assert.equal(gradebook.body.full_18_accepted, false);

      const staleAssess = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-assessment', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        score: 70,
        note: 'Stale first-revision assess must not bind.',
        submission_revision_id: submitted.body.assignment_progress.submission.revision_id,
        now: LATER,
      }, instructorToken);
      assert.equal(staleAssess.status, 403);
      assert.equal(staleAssess.body.reason, 'submission_revision_stale');

      const assessment = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-assessment', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        score: 81,
        note: 'Score attaches only after the revision is resubmitted.',
        submission_revision_id: resubmitted.body.assignment_progress.submission.revision_id,
        now: LATER,
      }, instructorToken);
      assert.equal(assessment.status, 200);
      assert.equal(assessment.body.assessment_score, 81);
      assert.equal(assessment.body.grades, null);
      assert.equal(assessment.body.progress_pct, null);
      assert.equal(assessment.body.lesson_completed, null);
      assert.equal(assessment.body.full_18_accepted, false);

      const returnedAfterScore = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/return', {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        note: 'A return does not replace a recorded assessment.',
        now: LATER,
      }, instructorToken);
      assert.equal(returnedAfterScore.status, 403);
      assert.equal(returnedAfterScore.body.reason, 'assessment_already_recorded');
      assertUnscored(returnedAfterScore.body);
    } finally {
      await closeServer(server);
    }
  });
});
