import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  LOCAL_MLV_TRACK_GRADEBOOK_CATALOG_TRACK_ID,
  isLocalMlvCampusWiredTrack,
  isLocalMlvCatalogLoaderTrack,
} from './localMlvLearningHost.js';

function hasLessonWeek(waikeOpsRoot, courseId) {
  const weeksDir = join(waikeOpsRoot, 'curriculum/digital_rc', courseId, 'weeks');
  if (!existsSync(weeksDir)) return false;
  return readdirSync(weeksDir).some((name) => existsSync(join(weeksDir, name, 'lesson.md')));
}

function hasAssignments(waikeOpsRoot, courseId) {
  const dir = join(waikeOpsRoot, 'curriculum/digital_rc', courseId, 'assignments');
  if (!existsSync(dir)) return false;
  return readdirSync(dir).some((name) => name.endsWith('.md'));
}

/**
 * Compact inventory for the 18 catalog pathways (read-only).
 */
export function buildWaikePathwayInventory({ repoRoot, waikeOpsRoot, crosswalk }) {
  const rows = crosswalk?.rows || [];
  return rows.map((row) => {
    const courseId = row.digital_rc_course_id || row.catalog_track_id;
    const source = `waike-research-ops/curriculum/digital_rc/${courseId}`;
    const lessonExists = waikeOpsRoot ? hasLessonWeek(waikeOpsRoot, courseId) : null;
    const assignmentExists = waikeOpsRoot ? hasAssignments(waikeOpsRoot, courseId) : null;
    const wired = isLocalMlvCampusWiredTrack(courseId);
    const catalogLoader = isLocalMlvCatalogLoaderTrack(courseId, crosswalk);
    const apiCoverage = wired
      ? (courseId === LOCAL_MLV_TRACK_GRADEBOOK_CATALOG_TRACK_ID
        ? 'local_mlv_learning_host_HE_w01_a01'
        : 'local_mlv_learning_host_track_w01_a01')
      : (catalogLoader
        ? 'local_mlv_learning_host_catalog_loader'
        : 'not_wired_local_host');
    const campusUi = wired
      ? (courseId === LOCAL_MLV_TRACK_GRADEBOOK_CATALOG_TRACK_ID
        ? 'WaikeLearningPanel_HE_track'
        : 'WaikeLearningPanel_parametric_track')
      : 'shared_panel_next_tracks';
    const missing = [];
    if (!lessonExists) missing.push('lesson_files');
    if (!assignmentExists) missing.push('assignment_files');
    if (apiCoverage === 'not_wired_local_host') missing.push('local_host_enrollment');
    if (!wired) missing.push('campus_panel_track_binding');
    if (!catalogLoader) missing.push('catalog_loader_track_binding');
    missing.push('completion_rules_not_defined');
    return {
      catalog_track_id: row.catalog_track_id,
      source,
      lesson_files: lessonExists,
      assignment_files: assignmentExists,
      catalog_mapping: courseId,
      api_coverage: apiCoverage,
      campus_ui_coverage: campusUi,
      completion_rules_missing: missing,
      repo_root: repoRoot,
    };
  });
}

export function loadCrosswalkFromRepo(repoRoot) {
  const path = join(repoRoot, 'data/fidelity/WAIKE_PATHWAY_CROSSWALK.json');
  return JSON.parse(readFileSync(path, 'utf8'));
}
