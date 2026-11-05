import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, it, after } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  LOCAL_MLV_ASSIGNMENT_PROGRESS_SCHEMA,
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
    assert.equal(track.body.grades, null);
    assert.equal(track.body.progress_pct, null);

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
    assert.equal(saved.body.learner_session_phase, 'saved');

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

    const progress = await get(
      restarted.baseUrl,
      '/api/v1/mlv/local-learning/assignments/progress?assignmentId=a01',
      token2,
    );
    assert.equal(progress.status, 200);
    assert.equal(progress.body.assignment_progress.draft, draft);
    assert.equal(progress.body.live_endpoint_called, false);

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

    await closeServer(restarted.server);
    restarted = null;
    } finally {
      await closeServer(server);
      if (restarted?.server) await closeServer(restarted.server);
    }
  });
});
