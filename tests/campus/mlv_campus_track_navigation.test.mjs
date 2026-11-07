import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, it, after } from 'node:test';
import { fileURLToPath } from 'node:url';

import { createHandoffPlan } from '../../apps/mlv-web/src/world/handoffRoutes.mjs';
import {
  LocalMlvLearningClient,
  appendTrackToWaikeCoursesDestination,
  buildAcademicCampusHash,
  catalogTrackIdForCampusRoom,
  createLocalMlvLearningHost,
  resolveCampusWaikeCatalogTrackId,
  resolveWaikeOpsRoot,
  startLocalMlvLearningServer,
} from '../../packages/shared/src/campus/index.js';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const LOCAL_SECRET = 'local-dev-only';
const NOW = '2026-11-07T06:30:00.000Z';
const WAIKE_OPS_ROOT = resolveWaikeOpsRoot(REPO_ROOT);

const storeDir = mkdtempSync(join(tmpdir(), 'mlv-track-nav-'));
after(() => rmSync(storeDir, { recursive: true, force: true }));

async function closeServer(server) {
  if (!server?.listening) return;
  server.closeAllConnections?.();
  await new Promise((resolvePromise, rejectPromise) => {
    server.close((error) => (error ? rejectPromise(error) : resolvePromise()));
  });
}

describe('campus WAIKE catalog track navigation', () => {
  it('maps software studio rooms to SOFTWARE_BUILDER without manual hash editing', () => {
    assert.equal(catalogTrackIdForCampusRoom('AI_CLOUD_STUDIO'), 'SOFTWARE_BUILDER');
    assert.equal(catalogTrackIdForCampusRoom('HARDWARE_REPAIR_LAB'), 'HARDWARE_ENGINEERING');
    const hash = buildAcademicCampusHash({
      surface: 'courses',
      campus: 'gary',
      catalogTrackId: 'SOFTWARE_BUILDER',
    });
    assert.match(hash, /track=SOFTWARE_BUILDER/);
  });

  it('waike handoff propagates track query onto academic hash', () => {
    const plan = createHandoffPlan('waike', 'waike://courses?campus=gary&track=SOFTWARE_BUILDER', {
      returnContext: { world: 'CAMPUS', zone: 'gary-learning', anchor: 'GARY_LEARNING' },
    });
    assert.equal(plan.ok, true);
    assert.match(plan.url, /track=SOFTWARE_BUILDER/);
    assert.match(plan.url, /campus=gary/);
  });

  it('server enrollment wins over mismatched client track request', async () => {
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
        learnerId: 'sb-enrolled-learner',
        localSecret: LOCAL_SECRET,
        now: NOW,
      });
      const token = signed.body.token;
      const enrolled = await client.startTrack(token, { catalogTrackId: 'SOFTWARE_BUILDER', now: NOW });
      assert.equal(enrolled.ok, true);
      const denied = await client.startTrack(token, { catalogTrackId: 'HARDWARE_ENGINEERING', now: NOW });
      assert.equal(denied.ok, false);
      assert.equal(denied.body.reason, 'enrollment_track_mismatch');
      const read = await client.enrollment(token);
      assert.equal(read.body.track_enrollment.catalog_track_id, 'SOFTWARE_BUILDER');
      const effective = resolveCampusWaikeCatalogTrackId({
        hashTrackId: 'HARDWARE_ENGINEERING',
        enrolledCatalogTrackId: read.body.track_enrollment.catalog_track_id,
      });
      assert.equal(effective, 'SOFTWARE_BUILDER');
    } finally {
      await closeServer(server);
    }
  });

  it('appendTrackToWaikeCoursesDestination adds track only for courses surface', () => {
    const out = appendTrackToWaikeCoursesDestination('waike://courses?campus=gary', 'SOFTWARE_BUILDER');
    assert.match(out, /track=SOFTWARE_BUILDER/);
    const grades = appendTrackToWaikeCoursesDestination('waike://grades?campus=gary', 'SOFTWARE_BUILDER');
    assert.equal(grades, 'waike://grades?campus=gary');
  });
});
