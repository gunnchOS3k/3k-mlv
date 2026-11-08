import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  LOCAL_MLV_TRACK_GRADEBOOK_CATALOG_TRACK_ID,
  catalogLoaderTrackIdsFromCrosswalk,
  isLocalMlvCampusWiredTrack,
  isLocalMlvCatalogLoaderTrack,
  loadPathwayCrosswalk,
  resolveWaikeOpsCanonicalMainRoot,
  resolveWaikeOpsFallbackRoot,
  resolveWaikeOpsRootForCourse,
  waikeCourseDirectoryPresent,
} from './localMlvLearningHost.js';

const FALLBACK_FIVE_CATALOG_IDS = new Set([
  'CYBER_SOC',
  'DIGITAL_CONFIDENCE',
  'IT_SUPPORT_HARDWARE',
  'NETWORKING_INFRA',
  'SEVEN_GC_APPRENTICESHIP',
]);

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

function waikeGitTipFromRoot(waikeOpsRoot) {
  try {
    const headPath = join(waikeOpsRoot || '', '.git/HEAD');
    if (!waikeOpsRoot || !existsSync(headPath)) return null;
    const head = readFileSync(headPath, 'utf8').trim();
    if (head.startsWith('ref:')) {
      const ref = head.slice(5).trim();
      const refPath = join(waikeOpsRoot, '.git', ref);
      if (existsSync(refPath)) {
        return readFileSync(refPath, 'utf8').trim().slice(0, 7);
      }
    }
    return head.slice(0, 7);
  } catch {
    return null;
  }
}

function contentSourceTreeLabel(contentRoot, mainRoot, fallbackRoot) {
  if (!contentRoot) return null;
  if (mainRoot && contentRoot === mainRoot) return 'waike-research-ops';
  if (fallbackRoot && contentRoot === fallbackRoot) return 'waike-ops-isolate-20261101';
  if (contentRoot.includes('waike-ops-isolate')) return 'waike-ops-isolate-20261101';
  if (contentRoot.includes('waike-research-ops')) return 'waike-research-ops';
  return contentRoot;
}

/**
 * Machine-checked row for each canonical catalog ID (18 rows, no 19th).
 */
export function buildCanonicalPathwayMap({ repoRoot, waikeOpsRoot, waikeOpsFallbackRoot, crosswalk }) {
  const supplemental = new Set(crosswalk?.non_catalog_digital_rc_courses || []);
  const catalogLoaderIds = new Set(catalogLoaderTrackIdsFromCrosswalk(crosswalk));
  const rows = crosswalk?.rows || [];
  if (rows.length !== 18) {
    throw new Error(`crosswalk_row_count_mismatch: expected 18 catalog rows, got ${rows.length}`);
  }
  const mainRoot = waikeOpsRoot ?? (repoRoot ? resolveWaikeOpsCanonicalMainRoot(repoRoot) : null);
  const fallbackRoot = waikeOpsFallbackRoot ?? (repoRoot ? resolveWaikeOpsFallbackRoot(repoRoot) : null);

  return rows.map((row) => {
    const catalogTrackId = row.catalog_track_id;
    const courseId = row.digital_rc_course_id || catalogTrackId;
    const mainDirPresent = waikeCourseDirectoryPresent(mainRoot, courseId);
    const fallbackDirPresent = waikeCourseDirectoryPresent(fallbackRoot, courseId);
    const contentRoot = mainDirPresent
      ? mainRoot
      : (fallbackDirPresent ? fallbackRoot : null);
    const lessonCount = contentRoot ? countLessonWeeks(contentRoot, courseId) : 0;
    const assignmentCount = contentRoot ? countAssignments(contentRoot, courseId) : 0;
    const instructionalReady = lessonCount > 0 && assignmentCount > 0;
    const contentSourceTree = contentSourceTreeLabel(contentRoot, mainRoot, fallbackRoot);
    const crosswalkLoader = catalogLoaderIds.has(catalogTrackId);
    const enrollmentAvailable = crosswalkLoader && instructionalReady;
    const campusConsoleOpen = enrollmentAvailable;
    const aliasNote = supplemental.has(catalogTrackId) ? null : (
      supplemental.has('CYBERSECURITY') && catalogTrackId === 'CYBER_SOC' ? 'CYBERSECURITY supplemental (not catalog)' : null
    );
    const missingCurriculum = [];
    if (!mainDirPresent && !fallbackDirPresent) missingCurriculum.push('digital_rc_course_directory');
    if (lessonCount === 0) missingCurriculum.push('lesson_files');
    if (assignmentCount === 0) missingCurriculum.push('assignment_files');
    return {
      catalog_track_id: catalogTrackId,
      digital_rc_course_id: courseId,
      course_directory_present: mainDirPresent,
      canonical_main_tree_dir: mainDirPresent,
      fallback_tree_dir: fallbackDirPresent,
      supplemental_digital_rc_alias: supplemental.has(courseId) && courseId !== catalogTrackId ? courseId : null,
      lesson_count: lessonCount,
      assignment_count: assignmentCount,
      content_source_tree: contentSourceTree,
      content_source_sha: waikeGitTipFromRoot(contentRoot),
      crosswalk_digital_rc_present_flag: row.digital_rc_present === true,
      enrollment_host_allows: enrollmentAvailable,
      campus_console_allows: campusConsoleOpen,
      instructional_content_ready: instructionalReady,
      missing_curriculum: missingCurriculum,
      waike_ops_source_tip: waikeGitTipFromRoot(mainRoot),
      waike_fallback_source_tip: waikeGitTipFromRoot(fallbackRoot),
      supplemental_only_note: aliasNote,
      approved_fallback_only: !mainDirPresent && fallbackDirPresent && FALLBACK_FIVE_CATALOG_IDS.has(catalogTrackId),
    };
  });
}

/** Throws when crosswalk claims on-disk packages that neither main nor fallback trees can serve. */
export function assertCrosswalkMatchesDisk({ repoRoot, waikeOpsRoot, waikeOpsFallbackRoot, crosswalk }) {
  const map = buildCanonicalPathwayMap({ repoRoot, waikeOpsRoot, waikeOpsFallbackRoot, crosswalk });
  const falseReady = map.filter((row) => (
    row.crosswalk_digital_rc_present_flag && !row.instructional_content_ready
  ));
  if (falseReady.length > 0) {
    const ids = falseReady.map((row) => row.catalog_track_id).join(', ');
    throw new Error(`crosswalk_curriculum_honesty_conflict: flagged present without lesson+assignment files: ${ids}`);
  }
  const fallbackOnlyWithoutFallback = map.filter((row) => (
    row.crosswalk_digital_rc_present_flag
    && !row.canonical_main_tree_dir
    && !row.fallback_tree_dir
  ));
  if (fallbackOnlyWithoutFallback.length > 0) {
    const ids = fallbackOnlyWithoutFallback.map((row) => row.catalog_track_id).join(', ');
    throw new Error(`crosswalk_disk_conflict: crosswalk marks digital_rc_present but no course dir on main or fallback: ${ids}`);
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
  const mapById = new Map(
    buildCanonicalPathwayMap({ repoRoot, waikeOpsRoot, crosswalk }).map((row) => [row.catalog_track_id, row]),
  );
  return rows.map((row) => {
    const courseId = row.digital_rc_course_id || row.catalog_track_id;
    const checked = mapById.get(row.catalog_track_id);
    const contentRoot = repoRoot ? resolveWaikeOpsRootForCourse(repoRoot, courseId) : waikeOpsRoot;
    const sourceTree = checked?.content_source_tree || 'waike-research-ops';
    const source = `${sourceTree}/curriculum/digital_rc/${courseId}`;
    const lessonExists = contentRoot ? hasLessonWeek(contentRoot, courseId) : null;
    const assignmentExists = contentRoot ? hasAssignments(contentRoot, courseId) : null;
    const wired = isLocalMlvCampusWiredTrack(courseId);
    const catalogLoader = isLocalMlvCatalogLoaderTrack(courseId, crosswalk);
    const apiCoverage = catalogLoader && lessonExists && assignmentExists
      ? 'local_mlv_learning_host_catalog_loader'
      : 'not_wired_local_host';
    const campusUi = (
      catalogLoaderIds.includes(row.catalog_track_id) && lessonExists && assignmentExists
    )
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
      content_source_tree: sourceTree,
      content_source_sha: checked?.content_source_sha ?? null,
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

export function formatCanonicalPathwayReport(map, { conflictResolution, summary } = {}) {
  const lines = [
    'MLV canonical pathway map (machine-checked, 18 catalog IDs)',
    conflictResolution ? `conflict_resolution: ${conflictResolution}` : '',
    summary ? `coverage_summary: ${summary}` : '',
    '',
    'catalog_track_id | main_dir | content_tree | lessons | assignments | campus | ready',
    ...map.map((row) => [
      row.catalog_track_id,
      row.canonical_main_tree_dir ? 'yes' : 'no',
      row.content_source_tree ?? '—',
      row.lesson_count ?? '—',
      row.assignment_count ?? '—',
      row.campus_console_allows ? 'yes' : 'no',
      row.instructional_content_ready ? 'yes' : `no (${row.missing_curriculum.join(',')})`,
    ].join(' | ')),
    '',
    'HUMAN=false RC2=false V1=false full_18_accepted=false',
  ].filter(Boolean);
  return lines.join('\n');
}
