import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, it, after } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  LOCAL_MLV_ASSIGNMENT_PROGRESS_SCHEMA,
  LOCAL_MLV_TRACK_ENROLLMENT_SCHEMA,
  LOCAL_MLV_LEARNING_HOST_ID,
  WAIKE_CONSUMER_SUMMARY_ENDPOINT,
  WAIKE_SOURCE_TIP,
} from '../../packages/shared/src/campus/index.js';
import {
  createLocalMlvLearningHost,
  resolveWaikeOpsRoot,
} from '../../packages/shared/src/campus/localMlvLearningHost.js';
import { startLocalMlvLearningServer } from '../../packages/shared/src/campus/localMlvLearningServer.js';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OWNER = 'owner-learning-1';
const VISITOR = 'visitor-learning-2';
const INSTRUCTOR = 'instructor-learning-3';
const NOW = '2026-11-05T04:40:00.000Z';
const LOCAL_SECRET = 'local-dev-only';
const WAIKE_OPS_ROOT = resolveWaikeOpsRoot(REPO_ROOT);

const storeDir = mkdtempSync(join(tmpdir(), 'mlv-learning-'));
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

describe('MLV local hosted WAIKE learning session', () => {
  it('signs in, navigates via the integrated shell, saves assignment progress, and reloads after restart', async () => {
    assert.equal(WAIKE_OPS_ROOT !== null, true, 'waike-research-ops must be reachable for assignment source');

    const hostA = createLocalMlvLearningHost({
      repoRoot: REPO_ROOT,
      storeDir,
      waikeOpsRoot: WAIKE_OPS_ROOT,
      localSecret: LOCAL_SECRET,
    });
    let server;
    let restarted;
    let baseUrl;
    try {
      ({ server, baseUrl } = await startLocalMlvLearningServer(hostA, { port: 0 }));

    const signedIn = await post(baseUrl, '/api/v1/mlv/local-learning/sign-in', {
      learnerId: OWNER,
      localSecret: LOCAL_SECRET,
      campusSlug: 'gary',
      now: NOW,
    });
    assert.equal(signedIn.status, 200);
    assert.equal(signedIn.body.ok, true);
    assert.equal(signedIn.body.host_id, LOCAL_MLV_LEARNING_HOST_ID);
    assert.equal(signedIn.body.waike_source_tip, WAIKE_SOURCE_TIP);
    assert.equal(JSON.stringify(signedIn.body).includes(WAIKE_CONSUMER_SUMMARY_ENDPOINT), false);
    const token = signedIn.body.token;

    const walked = await post(baseUrl, '/api/v1/mlv/local-learning/my-waike/walk', { now: NOW }, token);
    assert.equal(walked.status, 200);
    assert.equal(walked.body.place, 'my-waike');

    const track = await post(baseUrl, '/api/v1/mlv/local-learning/waike/start-track', {
      catalogTrackId: 'HARDWARE_ENGINEERING',
      now: NOW,
    }, token);
    assert.equal(track.status, 200);
    assert.equal(track.body.catalog_track_id, 'HARDWARE_ENGINEERING');
    assert.equal(track.body.track_enrollment.schema, LOCAL_MLV_TRACK_ENROLLMENT_SCHEMA);
    assert.equal(track.body.track_enrollment.grades, null);
    assert.equal(track.body.grades, null);
    assert.equal(track.body.progress_pct, null);

    const catalog = await get(baseUrl, '/api/v1/mlv/local-learning/track/catalog', token);
    assert.equal(catalog.status, 200);
    assert.equal(catalog.body.catalog_track_id, 'HARDWARE_ENGINEERING');
    assert.equal(catalog.body.assignment_ids.includes('a01'), true);
    assert.equal(catalog.body.lesson_ids.includes('w01'), true);
    assert.equal(catalog.body.empty_assignment_catalog, false);
    assert.equal(catalog.body.empty_lesson_catalog, false);

    const expectedW01 = readFileSync(
      join(WAIKE_OPS_ROOT, 'curriculum/digital_rc/HARDWARE_ENGINEERING/weeks/w01/lesson.md'),
      'utf8',
    );
    const lesson = await get(baseUrl, '/api/v1/mlv/local-learning/lessons/body?lessonId=w01', token);
    assert.equal(lesson.status, 200);
    assert.equal(lesson.body.lesson_id, 'w01');
    assert.equal(lesson.body.lesson_body, expectedW01);
    assert.equal(lesson.body.grades, null);
    assert.equal(lesson.body.progress_pct, null);
    assert.equal(lesson.body.lesson_completed, null);

    const missingLesson = await get(baseUrl, '/api/v1/mlv/local-learning/lessons/body?lessonId=w99', token);
    assert.equal(missingLesson.status, 404);
    assert.equal(missingLesson.body.reason, 'unknown_lesson');

    const started = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/start', {
      assignmentId: 'a01',
      now: NOW,
    }, token);
    assert.equal(started.status, 200);
    assert.equal(started.body.assignment_progress.schema, LOCAL_MLV_ASSIGNMENT_PROGRESS_SCHEMA);
    assert.equal(started.body.assignment_progress.grades, null);

    const draft = 'SPICE netlist draft for A01 — local hosted save.';
    const saved = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/save', {
      assignmentId: 'a01',
      draft,
      now: NOW,
    }, token);
    assert.equal(saved.status, 200);
    assert.equal(saved.body.assignment_progress.draft, draft);
    assert.equal(saved.body.assignment_progress.phase, 'saved');
    assert.equal(saved.body.assignment_progress.instructor_feedback, null);
    assert.equal(saved.body.learner_session_phase, 'saved');

    const submitted = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/submit', {
      assignmentId: 'a01',
      now: NOW,
    }, token);
    assert.equal(submitted.status, 200);
    assert.equal(submitted.body.assignment_progress.submission.text, draft);
    assert.equal(submitted.body.assignment_progress.submission.submitted_at, NOW);
    assert.equal(submitted.body.assignment_progress.phase, 'submitted');
    assert.equal(submitted.body.instructor_feedback, null);
    assert.equal(submitted.body.instructor_assessment, null);
    assert.equal(submitted.body.assessment_score, null);
    assert.equal(submitted.body.grades, null);

    const instructorSignIn = await post(baseUrl, '/api/v1/mlv/local-learning/sign-in', {
      learnerId: INSTRUCTOR,
      localSecret: LOCAL_SECRET,
      now: NOW,
    });
    assert.equal(instructorSignIn.status, 200);
    const feedbackText = 'Check your SPICE ground reference — local instructor note only.';
    const feedback = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-feedback', {
      targetLearnerId: OWNER,
      assignmentId: 'a01',
      feedback: feedbackText,
      now: NOW,
    }, instructorSignIn.body.token);
    assert.equal(feedback.status, 200);
    assert.equal(feedback.body.instructor_feedback.text, feedbackText);
    assert.equal(feedback.body.instructor_feedback.instructor_id, INSTRUCTOR);
    assert.equal(feedback.body.grades, null);

    const assessmentScore = 87;
    const assessmentNote = 'Solid netlist structure; tighten ground naming next pass.';
    const assessment = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/instructor-assessment', {
      targetLearnerId: OWNER,
      assignmentId: 'a01',
      score: assessmentScore,
      note: assessmentNote,
      submission_revision_id: submitted.body.assignment_progress.submission.revision_id,
      now: NOW,
    }, instructorSignIn.body.token);
    assert.equal(assessment.status, 200);
    assert.equal(assessment.body.assessment_score, assessmentScore);
    assert.equal(assessment.body.instructor_assessment.note, assessmentNote);
    assert.equal(assessment.body.instructor_assessment.instructor_id, INSTRUCTOR);
    assert.equal(assessment.body.grades, null);
    assert.equal(assessment.body.progress_pct, null);

    const ownerScore = await get(
      baseUrl,
      '/api/v1/mlv/local-learning/assignments/progress?assignmentId=a01',
      token,
    );
    assert.equal(ownerScore.body.assessment_score, assessmentScore);
    assert.equal(ownerScore.body.instructor_assessment.note, assessmentNote);
    assert.equal(ownerScore.body.grades, null);

    await closeServer(server);
    server = null;

    const hostB = createLocalMlvLearningHost({
      repoRoot: REPO_ROOT,
      storeDir,
      waikeOpsRoot: WAIKE_OPS_ROOT,
      localSecret: LOCAL_SECRET,
    });
    restarted = await startLocalMlvLearningServer(hostB, { port: 0 });
    const signAgain = await post(restarted.baseUrl, '/api/v1/mlv/local-learning/sign-in', {
      learnerId: OWNER,
      localSecret: LOCAL_SECRET,
      now: NOW,
    });
    assert.equal(signAgain.status, 200);
    const token2 = signAgain.body.token;

    const reloaded = await post(restarted.baseUrl, '/api/v1/mlv/local-learning/reload', { now: NOW }, token2);
    assert.equal(reloaded.status, 200);
    assert.equal(reloaded.body.shell_saved, true);
    assert.equal(reloaded.body.track_enrollment.catalog_track_id, 'HARDWARE_ENGINEERING');

    const enrollment = await get(restarted.baseUrl, '/api/v1/mlv/local-learning/enrollment', token2);
    assert.equal(enrollment.status, 200);
    assert.equal(enrollment.body.track_enrollment.schema, LOCAL_MLV_TRACK_ENROLLMENT_SCHEMA);

    const progress = await get(
      restarted.baseUrl,
      '/api/v1/mlv/local-learning/assignments/progress?assignmentId=a01',
      token2,
    );
    assert.equal(progress.status, 200);
    assert.equal(progress.body.assignment_progress.draft, draft);
    assert.equal(progress.body.assignment_progress.submission.submitted_at, NOW);
    assert.equal(progress.body.instructor_feedback.text, feedbackText);
    assert.equal(progress.body.assessment_score, assessmentScore);
    assert.equal(progress.body.instructor_assessment.note, assessmentNote);
    assert.equal(progress.body.grades, null);
    assert.equal(progress.body.progress_pct, null);
    assert.equal(progress.body.live_endpoint_called, false);

    const lessonAfterScore = await get(
      restarted.baseUrl,
      '/api/v1/mlv/local-learning/lessons/body?lessonId=w01',
      token2,
    );
    assert.equal(lessonAfterScore.body.lesson_completed, null);
    assert.equal(enrollment.body.track_enrollment.progress_pct, null);
    assert.equal(enrollment.body.track_enrollment.grades, null);

    const noAuthEnrollment = await get(restarted.baseUrl, '/api/v1/mlv/local-learning/enrollment', null);
    assert.equal(noAuthEnrollment.status, 403);

    const noAuthLesson = await get(
      restarted.baseUrl,
      '/api/v1/mlv/local-learning/lessons/body?lessonId=w01',
      null,
    );
    assert.equal(noAuthLesson.status, 403);
    assert.equal(noAuthLesson.body.reason, 'auth_required');

    const noAuth = await get(
      restarted.baseUrl,
      '/api/v1/mlv/local-learning/assignments/progress?assignmentId=a01',
      null,
    );
    assert.equal(noAuth.status, 403);
    assert.equal(noAuth.body.reason, 'auth_required');

    const visitorSignIn = await post(restarted.baseUrl, '/api/v1/mlv/local-learning/sign-in', {
      learnerId: VISITOR,
      localSecret: LOCAL_SECRET,
      now: NOW,
    });
    assert.equal(visitorSignIn.status, 200);
    const visitorProgress = await get(
      restarted.baseUrl,
      '/api/v1/mlv/local-learning/assignments/progress?assignmentId=a01',
      visitorSignIn.body.token,
    );
    assert.equal(visitorProgress.status, 200);
    assert.equal(visitorProgress.body.assignment_progress, null);
    assert.equal(visitorProgress.body.instructor_feedback, null);
    assert.equal(visitorProgress.body.assessment_score, null);
    assert.equal(visitorProgress.body.instructor_assessment, null);

    const visitorEnrollment = await get(restarted.baseUrl, '/api/v1/mlv/local-learning/enrollment', visitorSignIn.body.token);
    assert.equal(visitorEnrollment.status, 200);
    assert.equal(visitorEnrollment.body.track_enrollment, null);

    const visitorLesson = await get(
      restarted.baseUrl,
      '/api/v1/mlv/local-learning/lessons/body?lessonId=w01',
      visitorSignIn.body.token,
    );
    assert.equal(visitorLesson.status, 403);
    assert.equal(visitorLesson.body.reason, 'track_not_enrolled');

    await closeServer(restarted.server);
    restarted = null;
    } finally {
      await closeServer(server);
      if (restarted?.server) await closeServer(restarted.server);
    }
  });

  it('reports an empty assignment catalog when the on-disk course folder is missing', async () => {
    const offlineOps = mkdtempSync(join(tmpdir(), 'mlv-waike-offline-'));
    const offlineStore = mkdtempSync(join(tmpdir(), 'mlv-learning-offline-'));
    const courseDir = join(offlineOps, 'curriculum/digital_rc/HARDWARE_ENGINEERING');
    mkdirSync(courseDir, { recursive: true });
    writeFileSync(join(offlineOps, 'curriculum/digital_rc/.keep'), '', 'utf8');
    if (!existsSync(join(offlineOps, 'curriculum/digital_rc'))) {
      throw new Error('offline fixture failed');
    }
    const host = createLocalMlvLearningHost({
      repoRoot: REPO_ROOT,
      storeDir: offlineStore,
      waikeOpsRoot: offlineOps,
      localSecret: LOCAL_SECRET,
    });
    let server;
    try {
      ({ server } = await startLocalMlvLearningServer(host, { port: 0 }));
      const baseUrl = `http://127.0.0.1:${server.address().port}`;
      const signedIn = await post(baseUrl, '/api/v1/mlv/local-learning/sign-in', {
        learnerId: 'offline-owner',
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
      const catalog = await get(baseUrl, '/api/v1/mlv/local-learning/track/catalog', token);
      assert.equal(catalog.status, 200);
      assert.equal(catalog.body.empty_assignment_catalog, true);
      assert.equal(catalog.body.assignment_ids.length, 0);
      const started = await post(baseUrl, '/api/v1/mlv/local-learning/assignments/start', {
        assignmentId: 'a01',
        now: NOW,
      }, token);
      assert.equal(started.status, 200);
      assert.equal(started.body.reason, 'empty_assignment_catalog');
    } finally {
      await closeServer(server);
      rmSync(offlineOps, { recursive: true, force: true });
      rmSync(offlineStore, { recursive: true, force: true });
    }
  });
});
