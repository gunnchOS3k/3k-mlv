import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  LOCAL_MLV_TRACK_GRADEBOOK_CATALOG_TRACK_ID,
  catalogLoaderTrackIdsFromCrosswalk,
  isLocalMlvCampusWiredTrack,
  isLocalMlvCatalogLoaderTrack,
  loadPathwayCrosswalk,
} from './localMlvLearningHost.js';

function countLessonWeeks(waikeOpsRoot, courseId) {
  const weeksDir = join(waikeOpsRoot, 'curriculum/digital_rc', courseId, 'weeks');
  if (!existsSync(weeksDir)) return 0;
  return readdirSync(weeksDir).filter((name) => existsSync(join(weeksDir, name, 'lesson.md'))).length;
}

function countAssignments(waikeOpsRoot, courseId) {
  const dir = join(waikeOpsRoot, 'curriculum/digital_rc', courseId, 'assignments');
  if (!existsSync(dir)) return 0;
  return readdirSync(dir).filter((name) => name.endsWith('.md')).length;
}

function courseDirPresent(waikeOpsRoot, courseId) {
  return Boolean(waikeOpsRoot && existsSync(join(waikeOpsRoot, 'curriculum/digital_rc', courseId)));
}

/**
 * Machine-checked row for each canonical catalog ID (18 rows, no 19th).
 */
export function buildCanonicalPathwayMap({ repoRoot, waikeOpsRoot, crosswalk }) {
  const supplemental = new Set(crosswalk?.non_catalog_digital_rc_courses || []);
  const catalogLoaderIds = new Set(catalogLoaderTrackIdsFromCrosswalk(crosswalk));
  const rows = crosswalk?.rows || [];
  if (rows.length !== 18) {
    throw new Error(`crosswalk_row_count_mismatch: expected 18 catalog rows, got ${rows.length}`);
  }
  const waikeTip = (() => {
    try {
      const headPath = join(waikeOpsRoot || '', '.git/HEAD');
      if (!waikeOpsRoot || !existsSync(headPath)) return crosswalk?.waike_published_tip || null;
      const head = readFileSync(headPath, 'utf8').trim();
      if (head.startsWith('ref:')) {
        const ref = head.slice(5).trim();
        const refPath = join(waikeOpsRoot, '.git', ref);
        if (existsSync(refPath)) return createHash('sha256').update(readFileSync(refPath)).digest('hex').slice(0, 7);
      }
      return head.slice(0, 7);
    } catch {
      return crosswalk?.waike_published_tip || null;
    }
  })();

  return rows.map((row) => {
    const catalogTrackId = row.catalog_track_id;
    const courseId = row.digital_rc_course_id || catalogTrackId;
    const dirPresent = courseDirPresent(waikeOpsRoot, courseId);
    const lessonCount = waikeOpsRoot ? countLessonWeeks(waikeOpsRoot, courseId) : null;
    const assignmentCount = waikeOpsRoot ? countAssignments(waikeOpsRoot, courseId) : null;
    const enrollmentAvailable = catalogLoaderIds.has(catalogTrackId);
    const campusConsoleOpen = enrollmentAvailable;
    const supplementalOnly = supplemental.has(courseId) && !rows.some((r) => r.catalog_track_id === courseId && r.catalog_track_id === courseId);
    const aliasNote = supplemental.has(catalogTrackId) ? null : (
      supplemental.has('CYBERSECURITY') && catalogTrackId === 'CYBER_SOC' ? 'CYBERSECURITY supplemental (not catalog)' : null
    );
    const missingCurriculum = [];
    if (!dirPresent) missingCurriculum.push('digital_rc_course_directory');
    if (lessonCount === 0) missingCurriculum.push('lesson_files');
    if (assignmentCount === 0) missingCurriculum.push('assignment_files');
    return {
      catalog_track_id: catalogTrackId,
      digital_rc_course_id: courseId,
      course_directory_present: dirPresent,
      supplemental_digital_rc_alias: supplemental.has(courseId) && courseId !== catalogTrackId ? courseId : null,
      lesson_count: lessonCount,
      assignment_count: assignmentCount,
      crosswalk_digital_rc_present_flag: row.digital_rc_present === true,
      enrollment_host_allows: enrollmentAvailable,
      campus_console_allows: campusConsoleOpen,
      instructional_content_ready: dirPresent && (lessonCount ?? 0) > 0 && (assignmentCount ?? 0) > 0,
      missing_curriculum: missingCurriculum,
      waike_ops_source_tip: waikeTip,
      supplemental_only_note: aliasNote,
    };
  });
}

/** Throws when crosswalk claims on-disk packages that the resolved waike-ops root lacks. */
export function assertCrosswalkMatchesDisk({ waikeOpsRoot, crosswalk }) {
  const map = buildCanonicalPathwayMap({ repoRoot: null, waikeOpsRoot, crosswalk });
  const conflicts = map.filter((row) => (
    row.crosswalk_digital_rc_present_flag && !row.course_directory_present
  ));
  if (conflicts.length > 0) {
    const ids = conflicts.map((row) => row.catalog_track_id).join(', ');
    throw new Error(`crosswalk_disk_conflict: crosswalk marks digital_rc_present but directory missing for: ${ids}`);
  }
  const falseReady = map.filter((row) => (
    row.crosswalk_digital_rc_present_flag && !row.instructional_content_ready
  ));
  if (falseReady.length > 0) {
    const ids = falseReady.map((row) => row.catalog_track_id).join(', ');
    throw new Error(`crosswalk_curriculum_honesty_conflict: flagged present without lesson+assignment files: ${ids}`);
  }
  return map;
}

function hasLessonWeek(waikeOpsRoot, courseId) {
  return countLessonWeeks(waikeOpsRoot, courseId) > 0;
}

function hasAssignments(waikeOpsRoot, courseId) {
  return countAssignments(waikeOpsRoot, courseId) > 0;
}

/**
 * Compact inventory for the 18 catalog pathways (read-only).
 */
export function buildWaikePathwayInventory({ repoRoot, waikeOpsRoot, crosswalk }) {
  const rows = crosswalk?.rows || [];
  const catalogLoaderIds = catalogLoaderTrackIdsFromCrosswalk(crosswalk);
  return rows.map((row) => {
    const courseId = row.digital_rc_course_id || row.catalog_track_id;
    const source = `waike-research-ops/curriculum/digital_rc/${courseId}`;
    const lessonExists = waikeOpsRoot ? hasLessonWeek(waikeOpsRoot, courseId) : null;
    const assignmentExists = waikeOpsRoot ? hasAssignments(waikeOpsRoot, courseId) : null;
    const wired = isLocalMlvCampusWiredTrack(courseId);
    const catalogLoader = isLocalMlvCatalogLoaderTrack(courseId, crosswalk);
    const apiCoverage = catalogLoader
      ? 'local_mlv_learning_host_catalog_loader'
      : 'not_wired_local_host';
    const campusUi = catalogLoaderIds.includes(row.catalog_track_id)
      ? 'WaikeLearningPanel_catalog_discovery'
      : 'unavailable_catalog_id';
    const missing = [];
    if (!lessonExists) missing.push('lesson_files');
    if (!assignmentExists) missing.push('assignment_files');
    if (!catalogLoader) missing.push('local_host_enrollment');
    if (!lessonExists || !assignmentExists) missing.push('instructional_content');
    missing.push('completion_rules_not_defined');
    return {
      catalog_track_id: row.catalog_track_id,
      source,
      lesson_files: lessonExists,
      assignment_files: assignmentExists,
      catalog_mapping: courseId,
      api_coverage: apiCoverage,
      campus_ui_coverage: campusUi,
      gradebook_he_primary: courseId === LOCAL_MLV_TRACK_GRADEBOOK_CATALOG_TRACK_ID,
      he_wired_legacy: wired,
      completion_rules_missing: missing,
      repo_root: repoRoot,
    };
  });
}

export function loadCrosswalkFromRepo(repoRoot) {
  return loadPathwayCrosswalk(repoRoot);
}

export function formatCanonicalPathwayReport(map, { conflictResolution } = {}) {
  const lines = [
    'MLV canonical pathway map (machine-checked, 18 catalog IDs)',
    conflictResolution ? `conflict_resolution: ${conflictResolution}` : '',
    '',
    'catalog_track_id | dir | lessons | assignments | enrollment | campus | ready',
    ...map.map((row) => [
      row.catalog_track_id,
      row.course_directory_present ? 'yes' : 'no',
      row.lesson_count ?? '—',
      row.assignment_count ?? '—',
      row.enrollment_host_allows ? 'yes' : 'no',
      row.campus_console_allows ? 'yes' : 'no',
      row.instructional_content_ready ? 'yes' : `no (${row.missing_curriculum.join(',')})`,
    ].join(' | ')),
    '',
    'HUMAN=false RC2=false V1=false full_18_accepted=false',
  ].filter(Boolean);
  return lines.join('\n');
}
