/**
 * UI-adjacent tests: markdown sanitizer (pure) and LocalMlvLearningClient against the local host (API).
 * React panel wiring is exercised indirectly via the client; no Playwright in this package.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, it, after } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  LocalMlvLearningClient,
  renderSanitizedMarkdown,
  buildWaikePathwayInventory,
  loadCrosswalkFromRepo,
  resolveWaikeOpsRoot,
} from '../../packages/shared/src/campus/index.js';
import {
  createLocalMlvLearningHost,
} from '../../packages/shared/src/campus/localMlvLearningHost.js';
import { startLocalMlvLearningServer } from '../../packages/shared/src/campus/localMlvLearningServer.js';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OWNER = 'ui-panel-learner-1';
const INSTRUCTOR = 'ui-panel-instructor-2';
const STRANGER = 'ui-panel-stranger-3';
const LOCAL_SECRET = 'local-dev-only';
const NOW = '2026-11-07T05:00:00.000Z';
const WAIKE_OPS_ROOT = resolveWaikeOpsRoot(REPO_ROOT);

const storeDir = mkdtempSync(join(tmpdir(), 'mlv-ui-panel-'));
after(() => {
  rmSync(storeDir, { recursive: true, force: true });
});

async function closeServer(server) {
  if (!server?.listening) return;
  server.closeAllConnections?.();
  await new Promise((resolvePromise, rejectPromise) => {
    server.close((error) => (error ? rejectPromise(error) : resolvePromise()));
  });
}

describe('mlv-web WAIKE learning UI support', () => {
  it('(UI) escapes raw HTML in sanitized markdown render', () => {
    const md = '# Title\n\n<script>alert(1)</script>\n\n- **bold** item\n\n`code`';
    const { html } = renderSanitizedMarkdown(md);
    assert.match(html, /<h1>Title<\/h1>/);
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.equal(html.includes('<script>'), false);
    assert.match(html, /<strong>bold<\/strong>/);
    assert.match(html, /<code>code<\/code>/);
  });

  it('(API-backed UI client) reports host unavailable without inventing grades', async () => {
    const client = new LocalMlvLearningClient('http://127.0.0.1:1');
    const health = await client.health();
    assert.equal(health.ok, false);
    assert.equal(health.body.reason, 'host_unavailable');
  });

  it('(API-backed UI client) learner draft save submit return resubmit assess gradebook flow', async () => {
    assert.ok(WAIKE_OPS_ROOT);
    const host = createLocalMlvLearningHost({
      repoRoot: REPO_ROOT,
      storeDir,
      waikeOpsRoot: WAIKE_OPS_ROOT,
      localSecret: LOCAL_SECRET,
    });
    let server;
    try {
      ({ server } = await startLocalMlvLearningServer(host, { port: 0 }));
      const client = new LocalMlvLearningClient(`http://127.0.0.1:${server.address().port}`);

      const learnerIn = await client.signIn({
        learnerId: OWNER,
        localSecret: LOCAL_SECRET,
        campusSlug: 'gary',
        now: NOW,
      });
      assert.equal(learnerIn.ok, true);
      const learnerToken = learnerIn.body.token;
      await client.walkMyWaike(learnerToken, { now: NOW });
      await client.startTrack(learnerToken, { now: NOW });

      const lesson = await client.lessonBody(learnerToken, 'w01');
      assert.equal(lesson.ok, true);
      const rendered = renderSanitizedMarkdown(lesson.body.lesson_body);
      assert.equal(rendered.html.length > 20, true);

      await client.startAssignment(learnerToken, { assignmentId: 'a01', now: NOW });
      await client.saveDraft(learnerToken, { assignmentId: 'a01', draft: 'UI path draft', now: NOW });
      const submittedFromSaved = await client.submit(learnerToken, { assignmentId: 'a01', draft: '', now: NOW });
      assert.equal(submittedFromSaved.ok, true);
      const firstRev = submittedFromSaved.body.assignment_progress.submission.revision_id;
      const restartOpen = await client.startAssignment(learnerToken, { assignmentId: 'a01', now: NOW });
      assert.equal(restartOpen.ok, true);
      assert.equal(restartOpen.body.assignment_progress.submission.revision_id, firstRev);

      const instructorIn = await client.signIn({
        learnerId: INSTRUCTOR,
        localSecret: LOCAL_SECRET,
        now: NOW,
      });
      const instructorToken = instructorIn.body.token;
      await client.instructorFeedback(instructorToken, {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        feedback: 'UI instructor feedback',
        now: NOW,
      });
      const returned = await client.instructorReturn(instructorToken, {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        note: 'Revise grounding',
        now: NOW,
      });
      assert.equal(returned.ok, true);

      const strangerIn = await client.signIn({ learnerId: STRANGER, localSecret: LOCAL_SECRET, now: NOW });
      const denied = await client.instructorReturn(strangerIn.body.token, {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        note: 'denied',
        now: NOW,
      });
      assert.equal(denied.ok, false);
      assert.equal(denied.body.reason, 'instructor_return_denied');

      await client.saveDraft(learnerToken, { assignmentId: 'a01', draft: 'UI path revision', now: NOW });
      const resubmitted = await client.submit(learnerToken, { assignmentId: 'a01', now: NOW });
      const latestRev = resubmitted.body.assignment_progress.submission.revision_id;
      assert.notEqual(latestRev, firstRev);

      const assess = await client.instructorAssessment(instructorToken, {
        targetLearnerId: OWNER,
        assignmentId: 'a01',
        score: 81,
        note: 'Bound to latest',
        submission_revision_id: latestRev,
        now: NOW,
      });
      assert.equal(assess.ok, true);

      const review = await client.learnerReview(learnerToken, 'a01');
      assert.equal(review.ok, true);
      assert.equal(review.body.assessment_score, 81);

      const gb = await client.trackGradebook(learnerToken);
      assert.equal(gb.ok, true);
      const row = gb.body.gradebook_rows.find((item) => item.assignment_id === 'a01');
      assert.equal(row.submission.revision_id, latestRev);

      const badJson = await client.post('/api/v1/mlv/local-learning/not-a-route', {}, learnerToken);
      assert.equal(badJson.ok, false);
    } finally {
      await closeServer(server);
    }
  });

  it('(inventory) lists 18 pathways with shared catalog discovery in Campus console', () => {
    const crosswalk = loadCrosswalkFromRepo(REPO_ROOT);
    assert.equal(crosswalk.rows.length, 18);
    const inventory = buildWaikePathwayInventory({
      repoRoot: REPO_ROOT,
      waikeOpsRoot: WAIKE_OPS_ROOT,
      crosswalk,
    });
    assert.equal(inventory.length, 18);
    const he = inventory.find((row) => row.catalog_track_id === 'HARDWARE_ENGINEERING');
    assert.equal(he.campus_ui_coverage, 'WaikeLearningPanel_catalog_discovery');
    assert.equal(he.gradebook_he_primary, true);
    const sb = inventory.find((row) => row.catalog_track_id === 'SOFTWARE_BUILDER');
    assert.equal(sb.campus_ui_coverage, 'WaikeLearningPanel_catalog_discovery');
    assert.equal(sb.api_coverage, 'local_mlv_learning_host_catalog_loader');
    const cyber = inventory.find((row) => row.catalog_track_id === 'CYBER_SOC');
    assert.equal(cyber.campus_ui_coverage, 'WaikeLearningPanel_catalog_discovery');
    assert.equal(cyber.api_coverage, 'local_mlv_learning_host_catalog_loader');
  });

  it('(API-backed UI client) HARDWARE_ENGINEERING catalog lists w02 and serves lesson bytes', async () => {
    assert.ok(WAIKE_OPS_ROOT);
    const host = createLocalMlvLearningHost({
      repoRoot: REPO_ROOT,
      storeDir,
      waikeOpsRoot: WAIKE_OPS_ROOT,
      localSecret: LOCAL_SECRET,
    });
    let server;
    try {
      ({ server } = await startLocalMlvLearningServer(host, { port: 0 }));
      const client = new LocalMlvLearningClient(`http://127.0.0.1:${server.address().port}`);
      const signed = await client.signIn({
        learnerId: 'ui-he-w02-learner',
        localSecret: LOCAL_SECRET,
        now: NOW,
      });
      const token = signed.body.token;
      await client.startTrack(token, { catalogTrackId: 'HARDWARE_ENGINEERING', now: NOW });
      const listed = await client.catalog(token);
      assert.ok(listed.body.lesson_ids.includes('w02'));
      const lesson = await client.lessonBody(token, 'w02');
      assert.equal(lesson.ok, true);
      const lessonPath = join(WAIKE_OPS_ROOT, 'curriculum/digital_rc/HARDWARE_ENGINEERING/weeks/w02/lesson.md');
      const { readFileSync } = await import('node:fs');
      assert.equal(lesson.body.lesson_body, readFileSync(lessonPath, 'utf8'));
    } finally {
      await closeServer(server);
    }
  });

  it('(API-backed UI client) DATA_DASHBOARDS enrolls and serves w01 lesson bytes', async () => {
    assert.ok(WAIKE_OPS_ROOT);
    const host = createLocalMlvLearningHost({
      repoRoot: REPO_ROOT,
      storeDir,
      waikeOpsRoot: WAIKE_OPS_ROOT,
      localSecret: LOCAL_SECRET,
    });
    let server;
    try {
      ({ server } = await startLocalMlvLearningServer(host, { port: 0 }));
      const client = new LocalMlvLearningClient(`http://127.0.0.1:${server.address().port}`);
      const signed = await client.signIn({
        learnerId: 'dd-track-learner',
        localSecret: LOCAL_SECRET,
        now: NOW,
      });
      const token = signed.body.token;
      const track = await client.startTrack(token, { catalogTrackId: 'DATA_DASHBOARDS', now: NOW });
      assert.equal(track.ok, true);
      const lesson = await client.lessonBody(token, 'w01');
      assert.equal(lesson.ok, true);
      const lessonPath = `${WAIKE_OPS_ROOT}/curriculum/digital_rc/DATA_DASHBOARDS/weeks/w01/lesson.md`;
      const { readFileSync } = await import('node:fs');
      assert.equal(lesson.body.lesson_body, readFileSync(lessonPath, 'utf8'));
    } finally {
      await closeServer(server);
    }
  });

  it('(API-backed UI client) SOFTWARE_BUILDER enrolls and serves w01 lesson bytes', async () => {
    assert.ok(WAIKE_OPS_ROOT);
    const host = createLocalMlvLearningHost({
      repoRoot: REPO_ROOT,
      storeDir,
      waikeOpsRoot: WAIKE_OPS_ROOT,
      localSecret: LOCAL_SECRET,
    });
    let server;
    try {
      ({ server } = await startLocalMlvLearningServer(host, { port: 0 }));
      const client = new LocalMlvLearningClient(`http://127.0.0.1:${server.address().port}`);
      const signed = await client.signIn({
        learnerId: 'sb-track-learner',
        localSecret: LOCAL_SECRET,
        now: NOW,
      });
      const token = signed.body.token;
      const track = await client.startTrack(token, { catalogTrackId: 'SOFTWARE_BUILDER', now: NOW });
      assert.equal(track.ok, true);
      assert.equal(track.body.catalog_track_id, 'SOFTWARE_BUILDER');
      const lesson = await client.lessonBody(token, 'w01');
      assert.equal(lesson.ok, true);
      const lessonPath = `${WAIKE_OPS_ROOT}/curriculum/digital_rc/SOFTWARE_BUILDER/weeks/w01/lesson.md`;
      const { readFileSync } = await import('node:fs');
      assert.equal(lesson.body.lesson_body, readFileSync(lessonPath, 'utf8'));
    } finally {
      await closeServer(server);
    }
  });
});
