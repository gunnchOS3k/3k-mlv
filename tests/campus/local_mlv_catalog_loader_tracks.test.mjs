/**
 * Catalog loader enrollment for crosswalk-mapped pathways (real files, not campus panel wiring).
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, it, after } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  LocalMlvLearningClient,
  catalogLoaderTrackIdsFromCrosswalk,
  loadCrosswalkFromRepo,
  resolveWaikeOpsCanonicalMainRoot,
  resolveWaikeOpsFallbackRoot,
  resolveWaikeOpsRoot,
} from '../../packages/shared/src/campus/index.js';
import { createLocalMlvLearningHost } from '../../packages/shared/src/campus/localMlvLearningHost.js';
import { startLocalMlvLearningServer } from '../../packages/shared/src/campus/localMlvLearningServer.js';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const WAIKE_OPS_ROOT = resolveWaikeOpsRoot(REPO_ROOT);
const WAIKE_MAIN_ROOT = resolveWaikeOpsCanonicalMainRoot(REPO_ROOT);
const WAIKE_FALLBACK_ROOT = resolveWaikeOpsFallbackRoot(REPO_ROOT);
const LOCAL_SECRET = 'local-dev-only';
const NOW = '2026-11-07T06:00:00.000Z';

const storeDir = mkdtempSync(join(tmpdir(), 'mlv-catalog-loader-'));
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

describe('local learning host catalog loader tracks', () => {
  it('(crosswalk) exposes 18 unambiguous catalog loader track ids', () => {
    const crosswalk = loadCrosswalkFromRepo(REPO_ROOT);
    assert.equal(crosswalk.rows.length, 18);
    const loaderIds = catalogLoaderTrackIdsFromCrosswalk(crosswalk);
    assert.equal(loaderIds.length, 18);
    assert.ok(loaderIds.includes('CYBER_SOC'));
    assert.ok(!loaderIds.includes('CYBERSECURITY'));
  });

  it('(CYBER_SOC) enrolls via crosswalk and serves on-disk lesson catalog when package resolves', async () => {
    assert.equal(WAIKE_OPS_ROOT, WAIKE_MAIN_ROOT);
    assert.ok(WAIKE_FALLBACK_ROOT);
    const host = createLocalMlvLearningHost({
      repoRoot: REPO_ROOT,
      storeDir,
      localSecret: LOCAL_SECRET,
    });
    let server;
    try {
      ({ server } = await startLocalMlvLearningServer(host, { port: 0 }));
      const client = new LocalMlvLearningClient(`http://127.0.0.1:${server.address().port}`);
      const signed = await client.signIn({
        learnerId: 'catalog-loader-cyber-learner',
        localSecret: LOCAL_SECRET,
        now: NOW,
      });
      const token = signed.body.token;
      const track = await client.startTrack(token, { catalogTrackId: 'CYBER_SOC', now: NOW });
      assert.equal(track.ok, true);
      const listed = await client.catalog(token);
      assert.equal(listed.ok, true);
      assert.equal(listed.body.digital_rc_course_id, 'CYBER_SOC');
      if (listed.body.lesson_count > 0) {
        assert.equal(listed.body.empty_lesson_catalog, false);
        const lesson = await client.lessonBody(token, listed.body.lesson_ids[0]);
        assert.equal(lesson.ok, true);
        const { readFileSync } = await import('node:fs');
        const lessonPath = join(
          WAIKE_FALLBACK_ROOT,
          'curriculum/digital_rc/CYBER_SOC/weeks',
          listed.body.lesson_ids[0],
          'lesson.md',
        );
        assert.equal(lesson.body.lesson_body, readFileSync(lessonPath, 'utf8'));
      } else {
        assert.equal(listed.body.empty_lesson_catalog, true);
      }
    } finally {
      await closeServer(server);
    }
  });

  it('(HARDWARE_ENGINEERING) re-sign-in is idempotent while learner session stays open', async () => {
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
      const learner = 'he-resign-in-learner';
      let token = (await client.signIn({ learnerId: learner, localSecret: LOCAL_SECRET, now: NOW })).body.token;
      await client.startTrack(token, { catalogTrackId: 'HARDWARE_ENGINEERING', now: NOW });
      const again = await client.startTrack(token, { catalogTrackId: 'HARDWARE_ENGINEERING', now: NOW });
      assert.equal(again.ok, true, 'second startTrack should succeed when session already open');
      token = (await client.signIn({ learnerId: learner, localSecret: LOCAL_SECRET, now: NOW })).body.token;
      const afterSignIn = await client.startTrack(token, { catalogTrackId: 'HARDWARE_ENGINEERING', now: NOW });
      assert.equal(afterSignIn.ok, true);
    } finally {
      await closeServer(server);
    }
  });

  it('(CLOUD_DEVOPS) enrolls and serves w02 lesson bytes from disk', async () => {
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
        learnerId: 'catalog-loader-cloud-learner',
        localSecret: LOCAL_SECRET,
        now: NOW,
      });
      const token = signed.body.token;
      const track = await client.startTrack(token, { catalogTrackId: 'CLOUD_DEVOPS', now: NOW });
      assert.equal(track.ok, true);
      const listed = await client.catalog(token);
      assert.ok(listed.body.lesson_ids.includes('w02'));
      const w02 = await client.lessonBody(token, 'w02');
      assert.equal(w02.ok, true);
      const lessonPath = join(WAIKE_MAIN_ROOT, 'curriculum/digital_rc/CLOUD_DEVOPS/weeks/w02/lesson.md');
      const { readFileSync } = await import('node:fs');
      assert.equal(w02.body.lesson_body, readFileSync(lessonPath, 'utf8'));
    } finally {
      await closeServer(server);
    }
  });
});
