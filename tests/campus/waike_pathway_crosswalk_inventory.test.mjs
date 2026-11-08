import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  assertCrosswalkMatchesDisk,
  buildCanonicalPathwayMap,
  formatCanonicalPathwayReport,
  loadCrosswalkFromRepo,
  resolveWaikeOpsRoot,
} from '../../packages/shared/src/campus/index.js';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const WAIKE_OPS_ROOT = resolveWaikeOpsRoot(REPO_ROOT);
const COORD_INBOX = resolve(
  REPO_ROOT,
  '../../../v1-completion-coordination-20261103/inbox',
);
const FALLBACK_REPORT_DIR = join(REPO_ROOT, '.local/coordination-reports');

describe('canonical WAIKE pathway crosswalk inventory', () => {
  it('maps 18 catalog IDs with disk-backed lesson and assignment counts', () => {
    assert.ok(WAIKE_OPS_ROOT, 'waike-ops root must resolve');
    const crosswalk = loadCrosswalkFromRepo(REPO_ROOT);
    assert.equal(crosswalk.rows.length, 18);
    assert.equal(crosswalk.counts.catalog_track_ids, 18);

    const map = assertCrosswalkMatchesDisk({ waikeOpsRoot: WAIKE_OPS_ROOT, crosswalk });
    assert.equal(map.length, 18);

    const supplementalOnDisk = crosswalk.non_catalog_digital_rc_courses || [];
    assert.deepEqual(
      new Set(supplementalOnDisk),
      new Set(['COMPUTER_NETWORKING', 'CYBERSECURITY', 'GENERAL_IT']),
    );

    const ready = map.filter((row) => row.instructional_content_ready);
    assert.equal(ready.length, 18, 'all 18 catalog pathways must have on-disk lessons and assignments');

    const cyber = map.find((row) => row.catalog_track_id === 'CYBER_SOC');
    assert.equal(cyber.digital_rc_course_id, 'CYBER_SOC');
    assert.equal(cyber.lesson_count > 0, true);
    assert.equal(
      map.some((row) => row.catalog_track_id === 'CYBERSECURITY'),
      false,
      'CYBERSECURITY is supplemental only, not a 19th catalog row',
    );

    const conflictResolution =
      '16/18 on waike-research-ops main tree vs five missing names conflated supplemental dirs (21 keys) '
      + 'with catalog rows; machine map counts only the 18 crosswalk catalog_track_id rows and distinguishes '
      + '3 supplemental digital_rc courses (GENERAL_IT, COMPUTER_NETWORKING, CYBERSECURITY).';
    const report = formatCanonicalPathwayReport(map, { conflictResolution });
    let reportPath = join(COORD_INBOX, `MLV-PATHWAY-MAP-${process.env.MLV_HEAD_SHA || 'local'}.txt`);
    try {
      writeFileSync(reportPath, report);
    } catch {
      mkdirSync(FALLBACK_REPORT_DIR, { recursive: true });
      reportPath = join(FALLBACK_REPORT_DIR, `MLV-PATHWAY-MAP-${process.env.MLV_HEAD_SHA || 'local'}.txt`);
      writeFileSync(reportPath, report);
    }
    const reportHash = createHash('sha256').update(report).digest('hex');
    assert.equal(reportHash.length, 64);

    const enrollmentReady = map.filter((row) => row.enrollment_host_allows);
    assert.equal(enrollmentReady.length, 18);
    const campusReady = map.filter((row) => row.campus_console_allows);
    assert.equal(campusReady.length, 18);
  });

  it('exposes per-row map for programmatic checks', () => {
    const crosswalk = loadCrosswalkFromRepo(REPO_ROOT);
    const map = buildCanonicalPathwayMap({
      repoRoot: REPO_ROOT,
      waikeOpsRoot: WAIKE_OPS_ROOT,
      crosswalk,
    });
    assert.equal(new Set(map.map((row) => row.catalog_track_id)).size, 18);
    for (const row of map) {
      assert.match(row.catalog_track_id, /^[A-Z0-9_]+$/);
      assert.equal(typeof row.lesson_count, 'number');
      assert.equal(typeof row.assignment_count, 'number');
    }
  });
});
