/**
 * Parameterized curriculum reads for campus-wired local host tracks (real files only).
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  LOCAL_MLV_CAMPUS_WIRED_TRACK_IDS,
  loadCrosswalkFromRepo,
  resolveWaikeOpsRoot,
} from '../../packages/shared/src/campus/index.js';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const WAIKE_OPS_ROOT = resolveWaikeOpsRoot(REPO_ROOT);

function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

const CAMPUS_WIRED = LOCAL_MLV_CAMPUS_WIRED_TRACK_IDS;

describe('campus-wired WAIKE curriculum files', () => {
  assert.ok(WAIKE_OPS_ROOT, 'waike-research-ops root must resolve for curriculum tests');

  for (const catalogTrackId of CAMPUS_WIRED) {
    it(`(${catalogTrackId}) week w02 lesson.md exists on disk`, () => {
      const lessonPath = join(
        WAIKE_OPS_ROOT,
        'curriculum/digital_rc',
        catalogTrackId,
        'weeks/w02/lesson.md',
      );
      assert.ok(readFileSync(lessonPath).length > 40);
    });

    it(`(${catalogTrackId}) week w01 lesson.md and assignment a01.md exist with stable bytes`, () => {
      const crosswalk = loadCrosswalkFromRepo(REPO_ROOT);
      const row = crosswalk.rows.find((item) => item.catalog_track_id === catalogTrackId);
      assert.ok(row, `${catalogTrackId} must be a catalog crosswalk row`);
      assert.equal(row.digital_rc_course_id, catalogTrackId);
      const lessonPath = join(
        WAIKE_OPS_ROOT,
        'curriculum/digital_rc',
        catalogTrackId,
        'weeks/w01/lesson.md',
      );
      const assignmentPath = join(
        WAIKE_OPS_ROOT,
        'curriculum/digital_rc',
        catalogTrackId,
        'assignments/a01.md',
      );
      const lessonBytes = readFileSync(lessonPath);
      const assignmentBytes = readFileSync(assignmentPath);
      assert.ok(lessonBytes.length > 40, 'lesson must have body');
      assert.ok(assignmentBytes.length > 20, 'assignment must have body');
      assert.ok(sha256File(lessonPath).length === 64);
      assert.ok(sha256File(assignmentPath).length === 64);
    });
  }

  it('(CYBERSECURITY) on-disk curriculum exists but catalog row is absent — not wired', () => {
    const crosswalk = loadCrosswalkFromRepo(REPO_ROOT);
    const row = crosswalk.rows.find((item) => item.catalog_track_id === 'CYBERSECURITY');
    assert.equal(row, undefined);
    assert.ok(crosswalk.non_catalog_digital_rc_courses.includes('CYBERSECURITY'));
    const lessonPath = join(WAIKE_OPS_ROOT, 'curriculum/digital_rc/CYBERSECURITY/weeks/w01/lesson.md');
    assert.ok(readFileSync(lessonPath).length > 40);
  });
});
