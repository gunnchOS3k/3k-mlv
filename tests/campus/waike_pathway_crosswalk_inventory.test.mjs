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
  inspectWaikeOpsFallback,
  loadCrosswalkFromRepo,
  resolveWaikeOpsCanonicalMainRoot,
  resolveWaikeOpsFallbackRoot,
  resolveWaikeOpsRoot,
  readWorktreeHeadSha,
  resolveWaikeOpsRootForCourse,
  WAIKE_OPS_FALLBACK_PIN_SHA,
} from '../../packages/shared/src/campus/index.js';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const WAIKE_MAIN_ROOT = resolveWaikeOpsCanonicalMainRoot(REPO_ROOT);
const WAIKE_FALLBACK_ROOT = resolveWaikeOpsFallbackRoot(REPO_ROOT);
const COORD_INBOX = resolve(
  REPO_ROOT,
  '../../../v1-completion-coordination-20261103/inbox',
);
const FALLBACK_REPORT_DIR = join(REPO_ROOT, '.local/coordination-reports');

const FALLBACK_ONLY_IDS = [
  'CYBER_SOC',
  'DIGITAL_CONFIDENCE',
  'IT_SUPPORT_HARDWARE',
  'NETWORKING_INFRA',
  'SEVEN_GC_APPRENTICESHIP',
];

describe('canonical WAIKE pathway crosswalk inventory', () => {
  it('maps 18 catalog IDs with honest main-tree vs isolate fallback split', () => {
    assert.ok(WAIKE_MAIN_ROOT, 'waike-research-ops main root must resolve');
    assert.ok(WAIKE_FALLBACK_ROOT, 'waike-ops-isolate fallback must resolve');
    const fallbackPin = inspectWaikeOpsFallback(REPO_ROOT);
    assert.equal(fallbackPin.matches, true);
    assert.equal(fallbackPin.head, WAIKE_OPS_FALLBACK_PIN_SHA);
    assert.equal(fallbackPin.head, '0c348cfba22ff7624ae8a6e474321c2ecf9475bd');
    assert.equal(resolveWaikeOpsRootForCourse(REPO_ROOT, 'HARDWARE_ENGINEERING'), WAIKE_MAIN_ROOT);
    assert.equal(resolveWaikeOpsRootForCourse(REPO_ROOT, 'CYBER_SOC'), WAIKE_FALLBACK_ROOT);
    assert.notEqual(resolveWaikeOpsRoot(REPO_ROOT), WAIKE_FALLBACK_ROOT, 'default host pointer must be canonical main');

    const crosswalk = loadCrosswalkFromRepo(REPO_ROOT);
    assert.equal(crosswalk.rows.length, 18);
    assert.equal(crosswalk.counts.catalog_track_ids, 18);

    const map = assertCrosswalkMatchesDisk({ repoRoot: REPO_ROOT, crosswalk });
    assert.equal(map.length, 18);

    const supplementalOnDisk = crosswalk.non_catalog_digital_rc_courses || [];
    assert.deepEqual(
      new Set(supplementalOnDisk),
      new Set(['COMPUTER_NETWORKING', 'CYBERSECURITY', 'GENERAL_IT']),
    );

    const onMain = map.filter((row) => row.canonical_main_tree_dir);
    assert.equal(onMain.length, 13, '13 catalog pathways on waike-research-ops main tree');

    const fallbackServed = map.filter((row) => row.content_source_tree === 'waike-ops-isolate-20261101');
    assert.equal(fallbackServed.length, 5, 'five catalog pathways only on isolate fallback tree');
    assert.deepEqual(
      new Set(fallbackServed.map((row) => row.catalog_track_id)),
      new Set(FALLBACK_ONLY_IDS),
    );

    const ready = map.filter((row) => row.instructional_content_ready);
    assert.equal(ready.length, 18, 'all 18 have lesson+assignment files via main or approved fallback');

    for (const row of fallbackServed) {
      assert.equal(row.canonical_main_tree_dir, false, `${row.catalog_track_id} must not claim main-tree dir`);
      assert.ok(row.lesson_count >= 10, `${row.catalog_track_id} lesson weeks`);
      assert.ok(row.assignment_count >= 10, `${row.catalog_track_id} assignments`);
    }

    const cyber = map.find((row) => row.catalog_track_id === 'CYBER_SOC');
    assert.equal(cyber.digital_rc_course_id, 'CYBER_SOC');
    assert.equal(cyber.content_source_tree, 'waike-ops-isolate-20261101');
    assert.equal(cyber.content_source_sha, WAIKE_OPS_FALLBACK_PIN_SHA);
    assert.equal(
      readWorktreeHeadSha(WAIKE_MAIN_ROOT),
      'dd1c5ae0a917ce3fc45e7def2439cc6981bf0ab7',
    );
    assert.equal(
      map.some((row) => row.catalog_track_id === 'CYBERSECURITY'),
      false,
      'CYBERSECURITY is supplemental only, not a 19th catalog row',
    );

    const conflictResolution =
      '13/18 catalog course dirs on waike-research-ops main (dd1c5ae); 16/21 digital_rc dirs on main '
      + 'including 3 supplemental (GENERAL_IT, COMPUTER_NETWORKING, CYBERSECURITY); 5 catalog ids only on '
      + 'waike-ops-isolate-20261101 (0c348cf) per-course fallback; prior 16-vs-5 split conflated supplemental dirs.';
    const summary = 'catalog_on_main=13 catalog_on_fallback=5 supplemental_on_main=3 servable=18';
    const report = formatCanonicalPathwayReport(map, { conflictResolution, summary });
    const headSha = process.env.MLV_HEAD_SHA || 'b8a93de66e172f031afb093cf078721378f8f8e0';
    let reportPath = join(COORD_INBOX, `MLV-PATHWAY-MAP-${headSha}.txt`);
    try {
      writeFileSync(reportPath, report);
    } catch {
      mkdirSync(FALLBACK_REPORT_DIR, { recursive: true });
      reportPath = join(FALLBACK_REPORT_DIR, `MLV-PATHWAY-MAP-${headSha}.txt`);
      writeFileSync(reportPath, report);
    }
    const reportHash = createHash('sha256').update(report).digest('hex');
    assert.equal(reportHash.length, 64);

    const enrollmentReady = map.filter((row) => row.enrollment_host_allows);
    assert.equal(enrollmentReady.length, 18);
    const campusReady = map.filter((row) => row.campus_console_allows);
    assert.equal(campusReady.length, 18);
  });

  it('marks campus console unavailable when curriculum is absent on both trees', () => {
    const crosswalk = loadCrosswalkFromRepo(REPO_ROOT);
    const map = buildCanonicalPathwayMap({
      repoRoot: REPO_ROOT,
      waikeOpsRoot: '/tmp/mlv-nonexistent-waike-main',
      waikeOpsFallbackRoot: '/tmp/mlv-nonexistent-waike-fallback',
      crosswalk,
    });
    for (const row of map) {
      assert.equal(row.instructional_content_ready, false);
      assert.equal(row.campus_console_allows, false);
      assert.equal(row.enrollment_host_allows, false);
    }
  });

  it('exposes per-row map for programmatic checks', () => {
    const crosswalk = loadCrosswalkFromRepo(REPO_ROOT);
    const map = buildCanonicalPathwayMap({
      repoRoot: REPO_ROOT,
      crosswalk,
    });
    assert.equal(new Set(map.map((row) => row.catalog_track_id)).size, 18);
    for (const row of map) {
      assert.match(row.catalog_track_id, /^[A-Z0-9_]+$/);
      assert.equal(typeof row.lesson_count, 'number');
      assert.equal(typeof row.assignment_count, 'number');
      assert.equal(typeof row.canonical_main_tree_dir, 'boolean');
    }
  });
});
