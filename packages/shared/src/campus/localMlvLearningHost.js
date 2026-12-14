/**
 * MLV-01 local hosted learning session: authenticated learner, integrated visitor
 * shell navigation, WAIKE assignment drafts persisted on disk. Not deployed, not
 * consumer-summary, not gradebook, not full_18 acceptance.
 */

import { createHash, randomBytes } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import {
  FileAccountStore,
  LOCAL_MLV_ACCOUNT_SCHEMA,
  LOCAL_MLV_ACCOUNT_SESSION_SCHEMA,
  MLV_ACCOUNT_ASSERTION_BLOCKER,
  SERVER_LEARNER_ID_RE,
  forgedActorReason,
  hashAccountSecret,
  newAccountCredentials,
  serverLearnerIdForAccount,
} from './localMlvAccountBinding.js';
import {
  IDENTITY_VERIFICATION_UNAVAILABLE,
  resolveConfiguredAccessTokenVerifier,
} from './mlvProviderAccessToken.js';
import { fileURLToPath } from 'node:url';
import { CAMPUS_MY_WAIKE } from './campusVisitorJourney.js';
import { HOME_THRESHOLD } from './homeVisitorJourney.js';
import {
  WAIKE_CONSUMER_SUMMARY_ENDPOINT,
  WAIKE_SOURCE_TIP,
} from './waikeLearnerSession.js';
import {
  createIntegratedVisitorShell,
  navigateIntegratedPlace,
  resumeIntegratedWaikeLearnerSession,
  saveIntegratedVisitorShell,
  saveIntegratedWaikeLearnerSession,
  startIntegratedVisitorShell,
  startIntegratedWaikeLearnerSession,
  transitionIntegratedRealm,
} from './integratedVisitorShell.js';

export const LOCAL_MLV_LEARNING_HOST_ID = 'mlv.local.learning_host';
export const LOCAL_MLV_LEARNING_STORE_SCHEMA = 'mlv.local.learning_host_store/v1';
export const LOCAL_MLV_ASSIGNMENT_PROGRESS_SCHEMA = 'mlv.waike.assignment_progress/v1';
export const LOCAL_MLV_TRACK_ENROLLMENT_SCHEMA = 'mlv.waike.track_enrollment/v1';
export const LOCAL_MLV_GRADEBOOK_ROW_SCHEMA = 'mlv.waike.gradebook_row/v1';
export const LOCAL_MLV_TRACK_GRADEBOOK_CATALOG_TRACK_ID = 'HARDWARE_ENGINEERING';
/** Catalog tracks with campus panel + local host gradebook wiring (not instructional completeness). */
export const LOCAL_MLV_CAMPUS_WIRED_TRACK_IDS = Object.freeze([
  'HARDWARE_ENGINEERING',
  'SOFTWARE_BUILDER',
]);
export const LOCAL_MLV_LEARNING_IDENTITY_MODE = 'development-only';
export const LOCAL_MLV_SERVER_ACCOUNT_IDENTITY_MODE = 'server-account';
export const LOCAL_MLV_LEARNING_DEFAULT_PORT = 3929;
const OFFICE_PROJECT_ID_RE = /^prj_[a-f0-9]{24}$/;
export const WAIKE_OPS_FALLBACK_PIN_SHA = '0c348cfba22ff7624ae8a6e474321c2ecf9475bd';
export const WAIKE_FALLBACK_ONLY_CATALOG_IDS = Object.freeze([
  'CYBER_SOC',
  'DIGITAL_CONFIDENCE',
  'IT_SUPPORT_HARDWARE',
  'NETWORKING_INFRA',
  'SEVEN_GC_APPRENTICESHIP',
]);
export { MLV_ACCOUNT_ASSERTION_BLOCKER };

export function isLocalMlvCampusWiredTrack(catalogTrackId) {
  return LOCAL_MLV_CAMPUS_WIRED_TRACK_IDS.includes(catalogTrackId);
}

/** Crosswalk rows with unambiguous catalog_track_id → digital_rc_course_id mapping. */
export function catalogLoaderTrackIdsFromCrosswalk(crosswalk) {
  const rows = crosswalk?.rows || [];
  return rows
    .filter((row) => (
      row?.catalog_track_id
      && row.catalog_track_id === row.digital_rc_course_id
      && row.digital_rc_present !== false
    ))
    .map((row) => row.catalog_track_id);
}

export function isLocalMlvCatalogLoaderTrack(catalogTrackId, crosswalk) {
  if (!catalogTrackId) return false;
  return catalogLoaderTrackIdsFromCrosswalk(crosswalk).includes(catalogTrackId);
}

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_REPO_ROOT = resolve(MODULE_DIR, '../../../..');

function boundary(extra) {
  return {
    host_id: LOCAL_MLV_LEARNING_HOST_ID,
    live_endpoint_called: false,
    consumer_summary_endpoint: null,
    gradebook_written: false,
    full_18_accepted: false,
    deployed: false,
    HUMAN: false,
    RC2: false,
    V1: false,
    ...extra,
  };
}

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function generateAssessmentId() {
  return `asmt_${randomBytes(12).toString('hex')}`;
}

function generateAssessmentRevisionId() {
  return `rev_${randomBytes(12).toString('hex')}`;
}

function generateSubmissionRevisionId() {
  return `subrev_${randomBytes(12).toString('hex')}`;
}

function submissionRevisionHistory(progress) {
  const history = [];
  if (progress?.prior_submission) {
    history.push({
      revision_id: progress.prior_submission.revision_id ?? null,
      text: progress.prior_submission.text,
      submitted_at: progress.prior_submission.submitted_at,
      role: 'prior',
    });
  }
  if (progress?.submission) {
    history.push({
      revision_id: progress.submission.revision_id ?? null,
      text: progress.submission.text,
      submitted_at: progress.submission.submitted_at,
      role: 'current',
    });
  }
  return history;
}

function assessmentMatchesLatestSubmission(progress) {
  if (!progress?.instructor_assessment || !progress?.submission) return false;
  const bound = progress.instructor_assessment.submission_revision_id;
  const latest = progress.submission.revision_id;
  if (typeof bound !== 'string' || typeof latest !== 'string') return false;
  return bound === latest;
}

function learnerVisibleAssessment(progress) {
  if (!assessmentMatchesLatestSubmission(progress)) return null;
  return instructorAssessmentForResponse(progress.instructor_assessment);
}

function clientSuppliedAssessmentAuditFields(input = {}) {
  if (!input || typeof input !== 'object') return [];
  const forbidden = [
    'assessment_id',
    'revision_id',
    'correction_history',
    'latest_revision_id',
    'corrected_at',
    'correction_timestamp',
    'timestamp',
  ];
  return forbidden.filter((field) => {
    if (!Object.prototype.hasOwnProperty.call(input, field)) return false;
    const value = input[field];
    return value !== undefined && value !== null;
  });
}

function instructorAssessmentForResponse(assessment, { includeHistory = false } = {}) {
  if (!assessment) return null;
  const history = Array.isArray(assessment.correction_history) ? assessment.correction_history : [];
  const { correction_history: _history, ...rest } = assessment;
  if (includeHistory) {
    return {
      ...rest,
      correction_history: history,
      correction_history_exists: history.length > 0,
    };
  }
  return {
    ...rest,
    correction_history_exists: history.length > 0,
  };
}

export function resolveAuthorizedAssessmentCorrectors(options = {}) {
  if (Array.isArray(options.authorizedAssessmentCorrectors)) {
    return options.authorizedAssessmentCorrectors.filter((id) => typeof id === 'string' && id.length > 0);
  }
  const raw = process.env.MLV_AUTHORIZED_ASSESSMENT_CORRECTORS;
  if (!raw || typeof raw !== 'string') return [];
  return raw.split(',').map((item) => item.trim()).filter(Boolean);
}

export function resolveRepoRoot(input) {
  if (input?.repoRoot) return resolve(input.repoRoot);
  if (process.env.MLV_REPO_ROOT) return resolve(process.env.MLV_REPO_ROOT);
  return DEFAULT_REPO_ROOT;
}

const WAIKE_OPS_MAIN_CANDIDATES = (repoRoot) => [
  ...(process.env.MLV_WAIKE_CANONICAL_ROOT ? [resolve(process.env.MLV_WAIKE_CANONICAL_ROOT)] : []),
  join(repoRoot, '../../waike-research-ops'),
  join(repoRoot, '../../../repos/waike-research-ops'),
  join(repoRoot, '../../../waike-research-ops'),
];

const WAIKE_OPS_FALLBACK_CANDIDATES = (repoRoot) => [
  ...(process.env.MLV_WAIKE_FALLBACK_ROOT ? [resolve(process.env.MLV_WAIKE_FALLBACK_ROOT)] : []),
  join(repoRoot, '../../_open_lab_worktrees/waike-ops-isolate-20261101'),
  join(repoRoot, '../waike-ops-isolate-20261101'),
];

function firstWaikeOpsRootWithDigitalRc(candidates) {
  for (const candidate of candidates) {
    const base = join(candidate, 'curriculum/digital_rc');
    if (existsSync(base)) return resolve(candidate);
  }
  return null;
}

export function waikeCourseDirectoryPresent(waikeOpsRoot, courseId) {
  if (!waikeOpsRoot || !courseId) return false;
  return existsSync(join(waikeOpsRoot, 'curriculum/digital_rc', courseId));
}

export function resolveWaikeOpsCanonicalMainRoot(repoRoot) {
  if (!repoRoot) return null;
  return firstWaikeOpsRootWithDigitalRc(WAIKE_OPS_MAIN_CANDIDATES(repoRoot));
}

function readLooseOrPackedRef(gitDir, ref) {
  const loose = join(gitDir, ref);
  if (existsSync(loose)) {
    const sha = readFileSync(loose, 'utf8').trim();
    if (/^[0-9a-f]{40}$/.test(sha)) return sha;
  }
  const packedPath = join(gitDir, 'packed-refs');
  if (!existsSync(packedPath)) return null;
  for (const line of readFileSync(packedPath, 'utf8').split('\n')) {
    if (!line || line.startsWith('#') || line.startsWith('^')) continue;
    const [sha, name] = line.trim().split(' ');
    if (name === ref && /^[0-9a-f]{40}$/.test(sha)) return sha;
  }
  return null;
}

export function readWorktreeHeadSha(repoPath) {
  if (!repoPath) return null;
  try {
    const gitPath = join(repoPath, '.git');
    if (!existsSync(gitPath)) return null;
    let gitDir = gitPath;
    try {
      const raw = readFileSync(gitPath, 'utf8');
      if (raw.startsWith('gitdir:')) gitDir = resolve(repoPath, raw.slice('gitdir:'.length).trim());
    } catch {
      gitDir = gitPath;
    }
    const head = readFileSync(join(gitDir, 'HEAD'), 'utf8').trim();
    if (!head.startsWith('ref:')) return /^[0-9a-f]{40}$/.test(head) ? head : null;
    const ref = head.slice(5).trim();
    const direct = readLooseOrPackedRef(gitDir, ref);
    if (direct) return direct;
    const commonFile = join(gitDir, 'commondir');
    if (!existsSync(commonFile)) return null;
    const common = resolve(gitDir, readFileSync(commonFile, 'utf8').trim());
    return readLooseOrPackedRef(common, ref);
  } catch {
    return null;
  }
}

export function inspectWaikeOpsFallback(repoRoot) {
  const root = repoRoot ? firstWaikeOpsRootWithDigitalRc(WAIKE_OPS_FALLBACK_CANDIDATES(repoRoot)) : null;
  const head = root ? readWorktreeHeadSha(root) : null;
  return {
    root,
    head,
    pin: WAIKE_OPS_FALLBACK_PIN_SHA,
    matches: Boolean(root && head === WAIKE_OPS_FALLBACK_PIN_SHA),
  };
}

export function resolveWaikeOpsFallbackRoot(repoRoot) {
  if (!repoRoot) return null;
  const inspected = inspectWaikeOpsFallback(repoRoot);
  return inspected.matches ? inspected.root : null;
}

/** Default host pointer: canonical waike-research-ops main tree (not the isolate worktree). */
export function resolveWaikeOpsRoot(repoRoot, override) {
  if (override) return resolve(override);
  if (process.env.MLV_WAIKE_OPS_ROOT) return resolve(process.env.MLV_WAIKE_OPS_ROOT);
  const main = resolveWaikeOpsCanonicalMainRoot(repoRoot);
  if (main) return main;
  return resolveWaikeOpsFallbackRoot(repoRoot);
}

/** Per-course curriculum root: main tree when the course dir exists, else the five pinned isolate ids. */
export function resolveWaikeOpsRootForCourse(repoRoot, courseId, override) {
  if (override) return resolve(override);
  if (process.env.MLV_WAIKE_OPS_ROOT) return resolve(process.env.MLV_WAIKE_OPS_ROOT);
  const main = resolveWaikeOpsCanonicalMainRoot(repoRoot);
  if (main && waikeCourseDirectoryPresent(main, courseId)) return main;
  if (!WAIKE_FALLBACK_ONLY_CATALOG_IDS.includes(courseId)) return main || null;
  const fallback = resolveWaikeOpsFallbackRoot(repoRoot);
  if (fallback && waikeCourseDirectoryPresent(fallback, courseId)) return fallback;
  return main || null;
}

export function loadPathwayCrosswalk(repoRoot) {
  const path = join(repoRoot, 'data/fidelity/WAIKE_PATHWAY_CROSSWALK.json');
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function listWaikeAssignments(waikeOpsRoot, digitalRcCourseId) {
  if (!waikeOpsRoot || !digitalRcCourseId) {
    return boundary({ ok: false, reason: 'waike_source_unconfigured' });
  }
  const assignmentsDir = join(waikeOpsRoot, 'curriculum/digital_rc', digitalRcCourseId, 'assignments');
  if (!existsSync(assignmentsDir)) {
    return boundary({
      ok: true,
      reason: null,
      digital_rc_course_id: digitalRcCourseId,
      assignment_ids: [],
      assignment_count: 0,
      waike_source_tip: WAIKE_SOURCE_TIP,
      empty_assignment_catalog: true,
    });
  }
  const assignmentIds = readdirSync(assignmentsDir)
    .filter((name) => name.endsWith('.md'))
    .map((name) => name.replace(/\.md$/, ''))
    .sort();
  return boundary({
    ok: true,
    reason: null,
    digital_rc_course_id: digitalRcCourseId,
    assignment_ids: assignmentIds,
    assignment_count: assignmentIds.length,
    waike_source_tip: WAIKE_SOURCE_TIP,
    empty_assignment_catalog: assignmentIds.length === 0,
  });
}

export function listWaikeLessons(waikeOpsRoot, digitalRcCourseId) {
  if (!waikeOpsRoot || !digitalRcCourseId) {
    return boundary({ ok: false, reason: 'waike_source_unconfigured' });
  }
  const weeksDir = join(waikeOpsRoot, 'curriculum/digital_rc', digitalRcCourseId, 'weeks');
  if (!existsSync(weeksDir)) {
    return boundary({
      ok: true,
      reason: null,
      digital_rc_course_id: digitalRcCourseId,
      lesson_ids: [],
      lesson_count: 0,
      waike_source_tip: WAIKE_SOURCE_TIP,
      empty_lesson_catalog: true,
    });
  }
  const lessonIds = readdirSync(weeksDir)
    .filter((name) => existsSync(join(weeksDir, name, 'lesson.md')))
    .sort();
  return boundary({
    ok: true,
    reason: null,
    digital_rc_course_id: digitalRcCourseId,
    lesson_ids: lessonIds,
    lesson_count: lessonIds.length,
    waike_source_tip: WAIKE_SOURCE_TIP,
    empty_lesson_catalog: lessonIds.length === 0,
  });
}

function readAssignmentMarkdown(waikeOpsRoot, digitalRcCourseId, assignmentId) {
  const path = join(
    waikeOpsRoot,
    'curriculum/digital_rc',
    digitalRcCourseId,
    'assignments',
    `${assignmentId}.md`,
  );
  if (!existsSync(path)) return null;
  return readFileSync(path, 'utf8');
}

function readLessonMarkdown(waikeOpsRoot, digitalRcCourseId, lessonId) {
  const path = join(
    waikeOpsRoot,
    'curriculum/digital_rc',
    digitalRcCourseId,
    'weeks',
    lessonId,
    'lesson.md',
  );
  if (!existsSync(path)) return null;
  return readFileSync(path, 'utf8');
}

function learnerStorePath(storeDir, learnerId) {
  return join(storeDir, `${learnerId}.json`);
}

export function listSubmittedTrackAssignmentProgress(record, digitalRcCourseId, catalogTrackId) {
  if (!record?.assignment_progress || !digitalRcCourseId) return [];
  return Object.values(record.assignment_progress)
    .filter(
      (progress) => progress
        && progress.digital_rc_course_id === digitalRcCourseId
        && (!catalogTrackId || progress.catalog_track_id === catalogTrackId)
        && progress.phase === 'submitted'
        && progress.submission,
    )
    .sort((left, right) => String(left.assignment_id).localeCompare(String(right.assignment_id)));
}

export function deriveGradebookRow({ learnerId, assignmentId, progress }) {
  if (!progress) return null;
  const row = {
    schema: LOCAL_MLV_GRADEBOOK_ROW_SCHEMA,
    learner_id: learnerId,
    assignment_id: assignmentId,
    catalog_track_id: progress.catalog_track_id ?? null,
    digital_rc_course_id: progress.digital_rc_course_id ?? null,
    submission_linked: Boolean(progress.submission),
    submission_submitted_at: progress.submission?.submitted_at ?? null,
    assessed: false,
    unassessed: true,
    instructor_assessment: null,
    assessment_score: null,
    grades: null,
    progress_pct: null,
    lesson_completed: null,
  };
  if (!progress.instructor_assessment || !assessmentMatchesLatestSubmission(progress)) return row;
  return {
    ...row,
    assessed: true,
    unassessed: false,
    instructor_assessment: instructorAssessmentForResponse(progress.instructor_assessment),
    assessment_score: progress.instructor_assessment.score,
    submission_revision_id: progress.submission?.revision_id ?? null,
  };
}

export class FileLearningSessionStore {
  constructor(storeDir) {
    this.storeDir = resolve(storeDir);
    mkdirSync(this.storeDir, { recursive: true });
  }

  read(learnerId) {
    const path = learnerStorePath(this.storeDir, learnerId);
    if (!existsSync(path)) return null;
    return JSON.parse(readFileSync(path, 'utf8'));
  }

  write(record) {
    const path = learnerStorePath(this.storeDir, record.learner_id);
    writeFileSync(path, `${JSON.stringify(record, null, 2)}\n`, 'utf8');
    return record;
  }
}

export class LocalMlvLearningHost {
  constructor(options = {}) {
    this.repoRoot = resolveRepoRoot(options);
    this.store = options.store || new FileLearningSessionStore(
      options.storeDir || join(this.repoRoot, '.local/mlv-learning-sessions'),
    );
    this.waikeOpsRootOverride = options.waikeOpsRoot ? resolve(options.waikeOpsRoot) : null;
    this.waikeOpsRoot = resolveWaikeOpsRoot(this.repoRoot, this.waikeOpsRootOverride);
    this.localSecret = options.localSecret || process.env.MLV_LOCAL_LEARNING_SECRET || 'local-dev-only';
    this.identityMode = options.identityMode || process.env.MLV_LEARNING_IDENTITY_MODE || LOCAL_MLV_LEARNING_IDENTITY_MODE;
    this.productionSessionTtlMs = options.productionSessionTtlMs ?? (8 * 60 * 60 * 1000);
    this.crosswalk = options.crosswalk || loadPathwayCrosswalk(this.repoRoot);
    this.authorizedAssessmentCorrectors = resolveAuthorizedAssessmentCorrectors(options);
    this.accounts = options.accountStore || new FileAccountStore(this.store.storeDir);
    this.tokens = new Map();
    this.accessTokenVerifier = options.accessTokenVerifier === undefined
      ? resolveConfiguredAccessTokenVerifier()
      : (options.accessTokenVerifier || resolveConfiguredAccessTokenVerifier({}));
    this.providerIndexPath = join(this.store.storeDir, 'provider-subjects.json');
    this.providerDenylistPath = join(this.store.storeDir, 'provider-token-denylist.json');
  }

  digitalRcCourseIdForRecord(record) {
    return record.track_enrollment?.digital_rc_course_id
      || record.shell?.campus?.learner_session?.digital_rc_course_id
      || null;
  }

  assignmentProgressFor(record, assignmentId) {
    const digitalRcCourseId = this.digitalRcCourseIdForRecord(record);
    if (digitalRcCourseId && assignmentId) {
      return record.assignment_progress[`${digitalRcCourseId}:${assignmentId}`] ?? null;
    }
    if (assignmentId) {
      return Object.values(record.assignment_progress).find(
        (item) => item?.assignment_id === assignmentId,
      ) ?? null;
    }
    return null;
  }

  instructorMayCorrectAssessment(actorId, existingAssessment) {
    if (!existingAssessment) return false;
    if (actorId === existingAssessment.instructor_id) return true;
    return this.authorizedAssessmentCorrectors.includes(actorId);
  }

  instructorMayViewLearnerTrackGradebook(actorId, targetRecord) {
    if (!targetRecord || actorId === targetRecord.learner_id) return false;
    for (const progress of Object.values(targetRecord.assignment_progress || {})) {
      if (!progress) continue;
      if (progress.instructor_feedback?.instructor_id === actorId) return true;
      if (
        progress.instructor_assessment
        && this.instructorMayCorrectAssessment(actorId, progress.instructor_assessment)
      ) {
        return true;
      }
    }
    return false;
  }

  catalogTrackIdForRecord(record) {
    return record.track_enrollment?.catalog_track_id
      || record.shell?.campus?.learner_session?.catalog_track_id
      || null;
  }

  /**
   * Enrollment is valid only while the crosswalk still maps the enrolled catalog
   * track to the stored course and, for server accounts, while the account is
   * still enrolled in that track. Campus room shortcuts do not grant enrollment.
   */
  currentTrackEnrollment(record, session, isSelf) {
    const catalogTrackId = this.catalogTrackIdForRecord(record);
    const digitalRcCourseId = this.digitalRcCourseIdForRecord(record);
    if (!catalogTrackId || !digitalRcCourseId) return { ok: false, reason: 'track_not_enrolled' };
    const row = (this.crosswalk?.rows || []).find((item) => item?.catalog_track_id === catalogTrackId);
    if (
      !row
      || !isLocalMlvCatalogLoaderTrack(catalogTrackId, this.crosswalk)
      || row.digital_rc_course_id !== digitalRcCourseId
    ) {
      return { ok: false, reason: 'track_enrollment_stale' };
    }
    if (session?.productionOwnership) {
      const serverTrack = isSelf
        ? session.enrolledCatalogTrackId
        : this.serverEnrollmentForLearner(record.learner_id);
      if (serverTrack !== catalogTrackId) return { ok: false, reason: 'track_enrollment_stale' };
    }
    return { ok: true, catalogTrackId, digitalRcCourseId };
  }

  serverEnrollmentForLearner(learnerId) {
    const dir = this.accounts?.dir;
    if (!learnerId || !dir || !existsSync(dir)) return null;
    for (const name of readdirSync(dir)) {
      if (!name.endsWith('.json')) continue;
      let account;
      try {
        account = JSON.parse(readFileSync(join(dir, name), 'utf8'));
      } catch {
        continue;
      }
      if (
        account?.schema === LOCAL_MLV_ACCOUNT_SCHEMA
        && account.role === 'learner'
        && account.learner_id === learnerId
        && !account.revoked_at
      ) return account.enrolled_catalog_track_id || null;
    }
    return null;
  }

  waikeRootForCourse(digitalRcCourseId) {
    return resolveWaikeOpsRootForCourse(
      this.repoRoot,
      digitalRcCourseId,
      this.waikeOpsRootOverride,
    );
  }

  issueToken(session) {
    const token = randomBytes(24).toString('hex');
    this.tokens.set(token, session);
    return token;
  }

  sessionForToken(token) {
    if (!token) return null;
    const session = this.tokens.get(token);
    if (!session || typeof session === 'string') return null;
    return session;
  }

  dropSessionsForLearner(learnerId) {
    for (const [token, session] of this.tokens.entries()) {
      const id = typeof session === 'string' ? session : session?.learnerId;
      if (id === learnerId) this.tokens.delete(token);
    }
  }

  loadOrCreateLearnerRecord(learnerId, campusSlug, now) {
    let record = this.store.read(learnerId);
    if (!record) {
      const created = createIntegratedVisitorShell({ ownerId: learnerId, campusSlug, now });
      if (!created.ok) return boundary({ ok: false, reason: created.reason || 'shell_create_failed' });
      const started = startIntegratedVisitorShell(created.session, { actorId: learnerId, now });
      if (!started.ok) return boundary({ ok: false, reason: started.reason || 'shell_start_failed' });
      record = {
        schema: LOCAL_MLV_LEARNING_STORE_SCHEMA,
        learner_id: learnerId,
        campus_slug: campusSlug,
        shell: started.session,
        assignment_progress: {},
        track_enrollment: null,
        waike_ops_root: this.waikeOpsRoot,
        waike_source_tip: WAIKE_SOURCE_TIP,
        token_hash: null,
        updated_at: now,
      };
      return { ok: true, record, created: true };
    }
    if (record.schema !== LOCAL_MLV_LEARNING_STORE_SCHEMA) {
      return boundary({ ok: false, reason: 'store_schema_mismatch' });
    }
    return { ok: true, record, created: false };
  }

  finishSignIn(record, session, now) {
    this.dropSessionsForLearner(record.learner_id);
    const token = this.issueToken(session);
    record.token_hash = hashToken(token);
    record.updated_at = now;
    this.store.write(record);
    return boundary({
      ok: true,
      reason: null,
      learner_id: record.learner_id,
      account_id: session.accountId,
      role: session.role,
      token,
      identity_mode: session.identityMode,
      production_ownership: session.productionOwnership === true,
      ownership_proof: session.productionOwnership ? 'server_account_session' : 'local_dev_secret_not_production',
      enrolled_catalog_track_id: session.enrolledCatalogTrackId,
      realm: record.shell?.active_realms?.[record.learner_id] || 'home',
      place: record.shell?.home?.places?.[record.learner_id] || HOME_THRESHOLD,
      waike_ops_root: record.waike_ops_root,
      waike_source_tip: WAIKE_SOURCE_TIP,
      consumer_summary_endpoint: null,
      assertion_blocker: session.productionOwnership ? null : MLV_ACCOUNT_ASSERTION_BLOCKER,
    });
  }

  provisionServerAccount({
    role,
    enrolledCatalogTrackId = null,
    authorizedLearnerIds = [],
    campusSlug = 'gary',
    learnerId,
    instructorId,
    now = new Date().toISOString(),
  } = {}) {
    if (learnerId || instructorId) {
      return boundary({
        ok: false,
        reason: 'typed_learner_id_not_ownership_proof',
        production_ownership: false,
        assertion_blocker: MLV_ACCOUNT_ASSERTION_BLOCKER,
      });
    }
    if (role !== 'learner' && role !== 'instructor') {
      return boundary({ ok: false, reason: 'account_role_required' });
    }
    if (role === 'learner' && !enrolledCatalogTrackId) {
      return boundary({ ok: false, reason: 'server_enrollment_required' });
    }
    const roster = Array.isArray(authorizedLearnerIds) ? authorizedLearnerIds : [];
    if (role === 'instructor' && roster.some((id) => !SERVER_LEARNER_ID_RE.test(id))) {
      return boundary({ ok: false, reason: 'roster_requires_server_learner_id' });
    }
    const { accountId, accountSecret } = newAccountCredentials();
    const boundLearnerId = serverLearnerIdForAccount(accountId);
    const account = {
      schema: LOCAL_MLV_ACCOUNT_SCHEMA,
      account_id: accountId,
      secret_hash: hashAccountSecret(accountSecret),
      role,
      learner_id: boundLearnerId,
      campus_slug: campusSlug,
      enrolled_catalog_track_id: role === 'learner' ? enrolledCatalogTrackId : (enrolledCatalogTrackId || null),
      authorized_learner_ids: role === 'instructor' ? [...roster] : [],
      revoked_at: null,
      created_at: now,
      updated_at: now,
    };
    this.accounts.write(account);
    return boundary({
      ok: true,
      reason: null,
      account_id: accountId,
      account_secret: accountSecret,
      learner_id: boundLearnerId,
      role,
      enrolled_catalog_track_id: account.enrolled_catalog_track_id,
      authorized_learner_ids: account.authorized_learner_ids,
      production_ownership: false,
      ownership_proof: 'server_account_record_secret_returned_once',
    });
  }

  signIn(input = {}) {
    if (Object.prototype.hasOwnProperty.call(input, 'accessToken')) {
      return this.signInVerifiedProvider(input);
    }
    if (input.accountId || input.accountSecret) return this.signInServerAccount(input);
    return this.signInDevelopmentLearner(input);
  }

  readJsonStore(path, schema) {
    if (!existsSync(path)) return { schema, empty: true };
    let parsed;
    try {
      parsed = JSON.parse(readFileSync(path, 'utf8'));
    } catch {
      return { schema, corrupt: true };
    }
    if (!parsed || parsed.schema !== schema) return { schema, corrupt: true };
    return parsed;
  }

  providerSubjectIndex() {
    const schema = 'mlv.server.provider_subject_index/v1';
    const parsed = this.readJsonStore(this.providerIndexPath, schema);
    if (parsed.corrupt) return { ok: false, reason: 'store_schema_mismatch' };
    const subjects = parsed.empty ? {} : parsed.subjects;
    if (!subjects || typeof subjects !== 'object' || Array.isArray(subjects)) {
      return { ok: false, reason: 'store_schema_mismatch' };
    }
    return { ok: true, schema, subjects };
  }

  writeProviderSubjectIndex(subjects) {
    writeFileSync(this.providerIndexPath, `${JSON.stringify({
      schema: 'mlv.server.provider_subject_index/v1',
      subjects,
    }, null, 2)}\n`, 'utf8');
  }

  providerDenylist() {
    const schema = 'mlv.server.provider_token_denylist/v1';
    const parsed = this.readJsonStore(this.providerDenylistPath, schema);
    if (parsed.corrupt) return { ok: false, reason: 'store_schema_mismatch' };
    const tokenHashes = parsed.empty ? [] : parsed.token_hashes;
    if (!Array.isArray(tokenHashes) || tokenHashes.some((item) => typeof item !== 'string')) {
      return { ok: false, reason: 'store_schema_mismatch' };
    }
    return { ok: true, tokenHashes };
  }

  rememberRevokedProviderToken(tokenHash) {
    const denylist = this.providerDenylist();
    if (!denylist.ok) return denylist;
    if (!denylist.tokenHashes.includes(tokenHash)) {
      denylist.tokenHashes.push(tokenHash);
      writeFileSync(this.providerDenylistPath, `${JSON.stringify({
        schema: 'mlv.server.provider_token_denylist/v1',
        token_hashes: denylist.tokenHashes,
      }, null, 2)}\n`, 'utf8');
    }
    return { ok: true };
  }

  accountForProviderSubject(subject) {
    const index = this.providerSubjectIndex();
    if (!index.ok) return index;
    const accountId = index.subjects[subject];
    if (!accountId) return { ok: true, account: null, index };
    const account = this.accounts.read(accountId);
    if (!account || account.schema !== LOCAL_MLV_ACCOUNT_SCHEMA || account.provider_subject !== subject) {
      return { ok: false, reason: 'store_schema_mismatch' };
    }
    return { ok: true, account, index };
  }

  createProviderLearnerBinding(subject, campusSlug, now, index) {
    const { accountId } = newAccountCredentials();
    const account = {
      schema: LOCAL_MLV_ACCOUNT_SCHEMA,
      account_id: accountId,
      secret_hash: null,
      role: 'learner',
      learner_id: serverLearnerIdForAccount(accountId),
      campus_slug: campusSlug,
      enrolled_catalog_track_id: null,
      authorized_learner_ids: [],
      provider_subject: subject,
      provider_tokens_revoked_before: null,
      revoked_at: null,
      created_at: now,
      updated_at: now,
    };
    this.accounts.write(account);
    const subjects = { ...index.subjects, [subject]: accountId };
    this.writeProviderSubjectIndex(subjects);
    return account;
  }

  signInVerifiedProvider({
    accessToken,
    learnerId,
    instructorId,
    campusSlug = 'gary',
    now = new Date().toISOString(),
  }) {
    if (this.identityMode !== LOCAL_MLV_SERVER_ACCOUNT_IDENTITY_MODE) {
      return boundary({
        ok: false,
        reason: 'development_fallback_not_ownership_proof',
        production_ownership: false,
        identity_mode: this.identityMode,
        assertion_blocker: MLV_ACCOUNT_ASSERTION_BLOCKER,
      });
    }
    const verifier = this.accessTokenVerifier;
    if (!verifier || verifier.available !== true || typeof verifier.verify !== 'function') {
      return boundary({
        ok: false,
        reason: IDENTITY_VERIFICATION_UNAVAILABLE,
        production_ownership: false,
        identity_mode: this.identityMode,
        assertion_blocker: MLV_ACCOUNT_ASSERTION_BLOCKER,
        missing_verifier: Array.isArray(verifier?.missing) ? verifier.missing : [
          'VITE_SUPABASE_URL or SUPABASE_URL',
          'SUPABASE_JWT_SECRET or SUPABASE_JWT_PUBLIC_KEY',
        ],
      });
    }
    const nowMs = Date.parse(now);
    let verified;
    try {
      verified = verifier.verify(accessToken, Number.isFinite(nowMs) ? nowMs : Date.now());
    } catch {
      verified = { ok: false, reason: 'bad_signature' };
    }
    if (!verified?.ok) {
      return boundary({
        ok: false,
        reason: verified?.reason || 'bad_signature',
        production_ownership: false,
        identity_assertion: 'rejected',
      });
    }
    if (
      (typeof learnerId === 'string' && learnerId.startsWith('local-dev-'))
      || (typeof instructorId === 'string' && instructorId.startsWith('local-dev-'))
    ) {
      return boundary({
        ok: false,
        reason: 'development_fallback_not_ownership_proof',
        production_ownership: false,
      });
    }
    const tokenHash = hashToken(accessToken);
    const denylist = this.providerDenylist();
    if (!denylist.ok) return boundary({ ok: false, reason: denylist.reason, production_ownership: false });
    if (denylist.tokenHashes.includes(tokenHash)) {
      return boundary({ ok: false, reason: 'session_revoked', production_ownership: false });
    }
    const found = this.accountForProviderSubject(verified.subject);
    if (!found.ok) return boundary({ ok: false, reason: found.reason, production_ownership: false });
    let account = found.account;
    let bindingCreated = false;
    if (!account) {
      if (learnerId || instructorId) {
        return boundary({
          ok: false,
          reason: instructorId ? 'forged_instructor_id' : 'forged_learner_id',
          production_ownership: false,
        });
      }
      account = this.createProviderLearnerBinding(verified.subject, campusSlug, now, found.index);
      bindingCreated = true;
    }
    if (account.revoked_at) {
      return boundary({ ok: false, reason: 'session_revoked', production_ownership: false });
    }
    if (account.provider_tokens_revoked_before) {
      const cutoff = Date.parse(account.provider_tokens_revoked_before);
      if (Number.isFinite(cutoff) && verified.issuedAtMs <= cutoff) {
        return boundary({ ok: false, reason: 'session_revoked', production_ownership: false });
      }
    }
    if ((learnerId && learnerId !== account.learner_id) || (instructorId && instructorId !== account.learner_id)) {
      return boundary({
        ok: false,
        reason: instructorId && instructorId !== account.learner_id ? 'forged_instructor_id' : 'forged_learner_id',
        production_ownership: false,
      });
    }
    const loaded = this.loadOrCreateLearnerRecord(account.learner_id, campusSlug || account.campus_slug || 'gary', now);
    if (!loaded.ok) return loaded;
    const ttlEnd = Date.parse(now);
    const hostExpiry = (Number.isFinite(ttlEnd) ? ttlEnd : Date.now()) + this.productionSessionTtlMs;
    const session = {
      schema: LOCAL_MLV_ACCOUNT_SESSION_SCHEMA,
      accountId: account.account_id,
      learnerId: account.learner_id,
      role: account.role === 'instructor' ? 'instructor' : 'learner',
      productionOwnership: true,
      identityMode: LOCAL_MLV_SERVER_ACCOUNT_IDENTITY_MODE,
      identityAssertion: 'verified_provider_subject',
      providerSubject: verified.subject,
      providerTokenHash: tokenHash,
      providerIssuedAt: verified.issuedAt,
      authorizedLearnerIds: account.role === 'instructor' ? [...(account.authorized_learner_ids || [])] : [],
      enrolledCatalogTrackId: account.enrolled_catalog_track_id || null,
      expiresAt: new Date(Math.min(hostExpiry, verified.expiresAtMs)).toISOString(),
    };
    const signed = this.finishSignIn(loaded.record, session, now);
    return {
      ...signed,
      account_id: account.account_id,
      provider_subject: verified.subject,
      binding_created: bindingCreated,
      role: session.role,
      assertion_blocker: null,
      ownership_proof: 'verified_provider_subject',
      production_ownership: true,
    };
  }

  signInDevelopmentLearner({ learnerId, localSecret, campusSlug = 'gary', now = new Date().toISOString() }) {
    if (this.identityMode === LOCAL_MLV_SERVER_ACCOUNT_IDENTITY_MODE) {
      const prefix = typeof learnerId === 'string' && learnerId.startsWith('local-dev-');
      return boundary({
        ok: false,
        reason: prefix ? 'development_fallback_not_ownership_proof' : 'typed_learner_id_not_ownership_proof',
        production_ownership: false,
        identity_mode: this.identityMode,
        assertion_blocker: MLV_ACCOUNT_ASSERTION_BLOCKER,
      });
    }
    if (!learnerId) return boundary({ ok: false, reason: 'learner_required', production_ownership: false });
    if (localSecret !== this.localSecret) {
      return boundary({ ok: false, reason: 'invalid_local_secret', production_ownership: false });
    }
    const loaded = this.loadOrCreateLearnerRecord(learnerId, campusSlug, now);
    if (!loaded.ok) return loaded;
    const session = {
      schema: LOCAL_MLV_ACCOUNT_SESSION_SCHEMA,
      accountId: null,
      learnerId,
      role: 'development',
      productionOwnership: false,
      identityMode: LOCAL_MLV_LEARNING_IDENTITY_MODE,
      authorizedLearnerIds: [],
      enrolledCatalogTrackId: null,
      expiresAt: null,
    };
    return this.finishSignIn(loaded.record, session, now);
  }

  signInServerAccount({
    accountId,
    accountSecret,
    learnerId,
    instructorId,
    campusSlug = 'gary',
    now = new Date().toISOString(),
    sessionTtlMs,
  }) {
    const account = accountId ? this.accounts.read(accountId) : null;
    if (!account || account.schema !== LOCAL_MLV_ACCOUNT_SCHEMA) {
      return boundary({ ok: false, reason: 'invalid_account', production_ownership: false });
    }
    if (!accountSecret || hashAccountSecret(accountSecret) !== account.secret_hash) {
      return boundary({ ok: false, reason: 'invalid_account_secret', production_ownership: false });
    }
    if (account.revoked_at) {
      return boundary({ ok: false, reason: 'session_revoked', production_ownership: false });
    }
    if ((learnerId && learnerId !== account.learner_id) || (instructorId && instructorId !== account.learner_id)) {
      return boundary({
        ok: false,
        reason: instructorId && instructorId !== account.learner_id ? 'forged_instructor_id' : 'forged_learner_id',
        production_ownership: false,
      });
    }
    if (typeof learnerId === 'string' && learnerId.startsWith('local-dev-')) {
      return boundary({ ok: false, reason: 'development_fallback_not_ownership_proof', production_ownership: false });
    }
    const loaded = this.loadOrCreateLearnerRecord(account.learner_id, campusSlug || account.campus_slug || 'gary', now);
    if (!loaded.ok) return loaded;
    const ttl = Number.isFinite(sessionTtlMs) ? sessionTtlMs : this.productionSessionTtlMs;
    const session = {
      schema: LOCAL_MLV_ACCOUNT_SESSION_SCHEMA,
      accountId: account.account_id,
      learnerId: account.learner_id,
      role: account.role,
      productionOwnership: true,
      identityMode: LOCAL_MLV_SERVER_ACCOUNT_IDENTITY_MODE,
      authorizedLearnerIds: [...(account.authorized_learner_ids || [])],
      enrolledCatalogTrackId: account.enrolled_catalog_track_id || null,
      expiresAt: new Date(Date.now() + ttl).toISOString(),
    };
    const signed = this.finishSignIn(loaded.record, session, now);
    return {
      ...signed,
      assertion_blocker: MLV_ACCOUNT_ASSERTION_BLOCKER,
    };
  }

  requireLearner(token) {
    const session = this.sessionForToken(token);
    if (!session) return boundary({ ok: false, reason: 'auth_required', production_ownership: false });
    if (session.expiresAt && Date.parse(session.expiresAt) <= Date.now()) {
      this.tokens.delete(token);
      return boundary({ ok: false, reason: 'session_expired', production_ownership: false });
    }
    if (session.accountId) {
      const account = this.accounts.read(session.accountId);
      if (!account || account.revoked_at) {
        this.tokens.delete(token);
        return boundary({ ok: false, reason: 'session_revoked', production_ownership: false });
      }
      if (session.providerIssuedAt && account.provider_tokens_revoked_before) {
        const issued = Date.parse(session.providerIssuedAt);
        const cutoff = Date.parse(account.provider_tokens_revoked_before);
        if (Number.isFinite(issued) && Number.isFinite(cutoff) && issued <= cutoff) {
          this.tokens.delete(token);
          return boundary({ ok: false, reason: 'session_revoked', production_ownership: false });
        }
      }
      if (session.providerTokenHash) {
        const denylist = this.providerDenylist();
        if (!denylist.ok || denylist.tokenHashes.includes(session.providerTokenHash)) {
          this.tokens.delete(token);
          return boundary({
            ok: false,
            reason: denylist.ok ? 'session_revoked' : denylist.reason,
            production_ownership: false,
          });
        }
      }
      session.role = account.role === 'instructor' ? 'instructor' : account.role;
      session.authorizedLearnerIds = [...(account.authorized_learner_ids || [])];
      session.enrolledCatalogTrackId = account.enrolled_catalog_track_id || null;
      session.learnerId = account.learner_id;
    }
    const learnerId = session.learnerId;
    const record = this.store.read(learnerId);
    if (!record || record.schema !== LOCAL_MLV_LEARNING_STORE_SCHEMA) {
      return boundary({ ok: false, reason: 'session_not_found', production_ownership: false });
    }
    if (record.token_hash && hashToken(token) !== record.token_hash) {
      return boundary({ ok: false, reason: 'auth_required', production_ownership: false });
    }
    return {
      ok: true,
      learnerId,
      record,
      session,
    };
  }

  denyForgedClaims(token, claims) {
    const auth = this.requireLearner(token);
    if (!auth.ok) return auth;
    const reason = forgedActorReason(auth.learnerId, claims);
    if (!reason) return null;
    return boundary({
      ok: false,
      reason,
      production_ownership: Boolean(auth.session?.productionOwnership),
    });
  }

  beginActor(token, claims) {
    const auth = this.requireLearner(token);
    if (!auth.ok) return auth;
    const reason = forgedActorReason(auth.learnerId, claims);
    if (reason) {
      return boundary({
        ok: false,
        reason,
        production_ownership: Boolean(auth.session?.productionOwnership),
      });
    }
    return auth;
  }

  productionInstructorGate(auth, targetLearnerId) {
    if (!auth.session?.productionOwnership) return null;
    if (auth.session.role !== 'instructor') {
      return boundary({ ok: false, reason: 'instructor_role_required', production_ownership: true });
    }
    const allowed = auth.session.authorizedLearnerIds || [];
    if (!targetLearnerId || !allowed.includes(targetLearnerId)) {
      return boundary({ ok: false, reason: 'instructor_roster_denied', production_ownership: true });
    }
    return null;
  }

  signOut(token, { now = new Date().toISOString() } = {}) {
    const session = this.sessionForToken(token);
    if (!session) {
      return boundary({ ok: true, reason: 'already_signed_out', signed_out: true, production_ownership: false });
    }
    if (session.providerTokenHash || session.providerIssuedAt) {
      const remembered = session.providerTokenHash
        ? this.rememberRevokedProviderToken(session.providerTokenHash)
        : { ok: true };
      if (!remembered.ok) {
        return boundary({ ok: false, reason: remembered.reason, production_ownership: false });
      }
      if (session.accountId) {
        const account = this.accounts.read(session.accountId);
        if (account && account.schema === LOCAL_MLV_ACCOUNT_SCHEMA) {
          const issued = session.providerIssuedAt ? Date.parse(session.providerIssuedAt) : NaN;
          const requested = Date.parse(now);
          const cutoffMs = Math.max(
            Number.isFinite(requested) ? requested : Date.now(),
            Number.isFinite(issued) ? issued : 0,
          );
          account.provider_tokens_revoked_before = new Date(cutoffMs).toISOString();
          account.updated_at = now;
          this.accounts.write(account);
        }
      }
    }
    this.tokens.delete(token);
    const record = this.store.read(session.learnerId);
    if (record && record.token_hash === hashToken(token)) {
      record.token_hash = null;
      record.updated_at = now;
      this.store.write(record);
    }
    return boundary({ ok: true, reason: null, signed_out: true, learner_id: session.learnerId, production_ownership: false });
  }

  expireSession(token) {
    const session = this.sessionForToken(token);
    if (!session) return boundary({ ok: false, reason: 'auth_required' });
    session.expiresAt = '1970-01-01T00:00:00.000Z';
    return boundary({ ok: true, reason: null, expired: true });
  }

  revokeAccount(accountId, { now = new Date().toISOString() } = {}) {
    const account = this.accounts.read(accountId);
    if (!account) return boundary({ ok: false, reason: 'invalid_account' });
    account.revoked_at = now;
    account.updated_at = now;
    this.accounts.write(account);
    const record = this.store.read(account.learner_id);
    if (record) {
      record.token_hash = null;
      record.updated_at = now;
      this.store.write(record);
    }
    return boundary({ ok: true, reason: null, revoked: true, account_id: accountId, learner_id: account.learner_id });
  }

  persist(record, now = new Date().toISOString()) {
    record.updated_at = now;
    this.store.write(record);
    return record;
  }

  walkOwnerToMyWaike(record, { now = new Date().toISOString() } = {}) {
    let shell = record.shell;
    const learnerId = record.learner_id;
    if (shell.active_realms?.[learnerId] !== 'campus') {
      const toCampus = transitionIntegratedRealm(shell, { actorId: learnerId, toRealm: 'campus', now });
      if (!toCampus.ok) return boundary({ ...toCampus, session: undefined });
      shell = toCampus.session;
    }
    const mine = navigateIntegratedPlace(shell, { actorId: learnerId, placeId: CAMPUS_MY_WAIKE, now });
    if (!mine.ok) return boundary({ ...mine, session: undefined });
    record.shell = mine.session;
    this.persist(record, now);
    return boundary({
      ok: true,
      reason: null,
      learner_id: learnerId,
      realm: 'campus',
      place: CAMPUS_MY_WAIKE,
    });
  }

  startLearnerTrack(token, { catalogTrackId = LOCAL_MLV_TRACK_GRADEBOOK_CATALOG_TRACK_ID, now = new Date().toISOString() }) {
    const auth = this.beginActor(token, arguments[1]);
    if (!auth.ok) return auth;
    if (auth.session?.productionOwnership) {
      const serverTrack = auth.session.enrolledCatalogTrackId;
      if (!serverTrack) {
        return boundary({ ok: false, reason: 'pathway_not_enrolled', production_ownership: true });
      }
      if (catalogTrackId && catalogTrackId !== serverTrack) {
        return boundary({
          ok: false,
          reason: 'pathway_switch_denied',
          catalog_track_id: serverTrack,
          requested_catalog_track_id: catalogTrackId,
          production_ownership: true,
        });
      }
      catalogTrackId = serverTrack;
    }
    const enrolledTrackId = auth.record.track_enrollment?.catalog_track_id ?? null;
    if (enrolledTrackId && enrolledTrackId !== catalogTrackId) {
      return boundary({
        ok: false,
        reason: 'enrollment_track_mismatch',
        catalog_track_id: enrolledTrackId,
        requested_catalog_track_id: catalogTrackId,
      });
    }
    if (!isLocalMlvCatalogLoaderTrack(catalogTrackId, this.crosswalk)) {
      return boundary({
        ok: false,
        reason: 'catalog_track_not_loader_ready',
        catalog_track_id: catalogTrackId,
        wired_campus_track_ids: [...LOCAL_MLV_CAMPUS_WIRED_TRACK_IDS],
        catalog_loader_track_ids: catalogLoaderTrackIdsFromCrosswalk(this.crosswalk),
      });
    }
    const currentPlace = auth.record.shell?.campus?.places?.[auth.record.learner_id];
    if (currentPlace !== CAMPUS_MY_WAIKE) {
      const walked = this.walkOwnerToMyWaike(auth.record, { now });
      if (!walked.ok) return walked;
    }
    const started = startIntegratedWaikeLearnerSession(auth.record.shell, {
      actorId: auth.record.learner_id,
      catalogTrackId,
      crosswalk: this.crosswalk,
      now,
    });
    if (!started.ok) {
      const existingSession = auth.record.shell?.campus?.learner_session;
      const existingEnrollment = auth.record.track_enrollment;
      if (
        started.reason === 'learner_session_open'
        && existingSession
        && existingEnrollment?.catalog_track_id === catalogTrackId
      ) {
        return boundary({
          ok: true,
          reason: null,
          learner_id: auth.record.learner_id,
          catalog_track_id: catalogTrackId,
          track_enrollment: existingEnrollment,
          learner_session: existingSession,
          grades: null,
          progress_pct: null,
          live_endpoint_called: false,
        });
      }
      return boundary({ ...started, session: undefined });
    }
    auth.record.shell = started.session;
    const enrollment = {
      schema: LOCAL_MLV_TRACK_ENROLLMENT_SCHEMA,
      catalog_track_id: catalogTrackId,
      digital_rc_course_id: started.learner_session.digital_rc_course_id,
      learner_id: auth.record.learner_id,
      enrolled_at: now,
      waike_source_tip: WAIKE_SOURCE_TIP,
      grades: null,
      progress_pct: null,
    };
    auth.record.track_enrollment = enrollment;
    auth.record.waike_ops_root = this.waikeRootForCourse(started.learner_session.digital_rc_course_id);
    this.persist(auth.record, now);
    return boundary({
      ok: true,
      reason: null,
      learner_id: auth.record.learner_id,
      catalog_track_id: catalogTrackId,
      track_enrollment: enrollment,
      learner_session: started.learner_session,
      grades: null,
      progress_pct: null,
      live_endpoint_called: false,
    });
  }

  startAssignment(token, { assignmentId, now = new Date().toISOString() }) {
    const auth = this.beginActor(token, arguments[1]);
    if (!auth.ok) return auth;
    const learnerSession = auth.record.shell?.campus?.learner_session;
    if (!learnerSession || !['started', 'saved', 'resumed'].includes(learnerSession.phase)) {
      return boundary({ ok: false, reason: 'learner_session_not_open' });
    }
    const catalogTrackId = learnerSession.catalog_track_id;
    const digitalRcCourseId = learnerSession.digital_rc_course_id;
    const courseRoot = this.waikeRootForCourse(digitalRcCourseId);
    const catalog = listWaikeAssignments(courseRoot, digitalRcCourseId);
    if (!catalog.ok) return catalog;
    if (catalog.empty_assignment_catalog) {
      return boundary({
        ok: true,
        reason: 'empty_assignment_catalog',
        learner_id: auth.record.learner_id,
        catalog_track_id: catalogTrackId,
        digital_rc_course_id: digitalRcCourseId,
        assignment_ids: [],
        assignment_progress: null,
        waike_source_tip: WAIKE_SOURCE_TIP,
      });
    }
    if (!catalog.assignment_ids.includes(assignmentId)) {
      return boundary({ ok: false, reason: 'unknown_assignment', assignment_id: assignmentId });
    }
    const prompt = readAssignmentMarkdown(
      courseRoot,
      digitalRcCourseId,
      assignmentId,
    );
    if (!prompt) return boundary({ ok: false, reason: 'assignment_source_missing', assignment_id: assignmentId });
    const key = `${digitalRcCourseId}:${assignmentId}`;
    const existing = auth.record.assignment_progress[key];
    if (existing) {
      return boundary({
        ok: true,
        reason: null,
        learner_id: auth.record.learner_id,
        assignment_progress: existing,
        grades: null,
        progress_pct: null,
      });
    }
    const progress = {
      schema: LOCAL_MLV_ASSIGNMENT_PROGRESS_SCHEMA,
      assignment_id: assignmentId,
      catalog_track_id: catalogTrackId,
      digital_rc_course_id: digitalRcCourseId,
      phase: 'started',
      draft: '',
      prompt_excerpt: prompt.split('\n').slice(0, 3).join('\n'),
      waike_source_tip: WAIKE_SOURCE_TIP,
      grades: null,
      progress_pct: null,
      started_at: now,
      saved_at: null,
      submission: null,
      instructor_feedback: null,
      instructor_assessment: null,
    };
    auth.record.assignment_progress[key] = progress;
    this.persist(auth.record, now);
    return boundary({
      ok: true,
      reason: null,
      learner_id: auth.record.learner_id,
      assignment_progress: progress,
      grades: null,
      progress_pct: null,
    });
  }

  saveAssignmentDraft(token, { assignmentId, draft, now = new Date().toISOString() }) {
    const auth = this.beginActor(token, arguments[1]);
    if (!auth.ok) return auth;
    const learnerSession = auth.record.shell?.campus?.learner_session;
    if (!learnerSession) return boundary({ ok: false, reason: 'learner_session_not_open' });
    const key = `${learnerSession.digital_rc_course_id}:${assignmentId}`;
    const existing = auth.record.assignment_progress[key];
    if (!existing) return boundary({ ok: false, reason: 'assignment_not_started', assignment_id: assignmentId });
    if (typeof draft !== 'string') return boundary({ ok: false, reason: 'draft_required' });
    if (existing.phase === 'submitted' && existing.revision_request?.status !== 'open') {
      return boundary({
        ok: false,
        reason: 'revision_return_required',
        assignment_id: assignmentId,
        submission: existing.submission ?? null,
        grades: null,
        progress_pct: null,
        lesson_completed: null,
        full_18_accepted: false,
      });
    }
    const revising = existing.revision_request?.status === 'open';
    existing.draft = draft;
    if (revising) {
      existing.revision_request.draft_saved_at = now;
    } else {
      existing.phase = 'saved';
      existing.saved_at = now;
    }
    auth.record.assignment_progress[key] = existing;

    const savedLearner = saveIntegratedWaikeLearnerSession(auth.record.shell, {
      actorId: auth.record.learner_id,
      now,
    });
    if (!savedLearner.ok) return boundary({ ...savedLearner, session: undefined });
    auth.record.shell = savedLearner.session;
    const savedShell = saveIntegratedVisitorShell(auth.record.shell, { now });
    if (!savedShell.ok) return boundary({ ...savedShell, session: undefined });
    auth.record.shell = savedShell.session;
    this.persist(auth.record, now);
    return boundary({
      ok: true,
      reason: null,
      learner_id: auth.record.learner_id,
      assignment_progress: existing,
      learner_session_phase: auth.record.shell?.campus?.learner_session?.phase ?? null,
      grades: null,
      progress_pct: null,
      lesson_completed: null,
    });
  }

  readTrackEnrollment(token, { requesterId }) {
    const auth = this.beginActor(token, arguments[1]);
    if (!auth.ok) return auth;
    if (requesterId && requesterId !== auth.record.learner_id) {
      return boundary({ ok: false, reason: 'owner_required', learner_id: auth.record.learner_id });
    }
    return boundary({
      ok: true,
      reason: null,
      learner_id: auth.record.learner_id,
      track_enrollment: auth.record.track_enrollment ?? null,
      grades: null,
      progress_pct: null,
    });
  }

  listTrackCatalog(token) {
    const auth = this.beginActor(token, arguments[1]);
    if (!auth.ok) return auth;
    const enrollment = auth.record.track_enrollment;
    const learnerSession = auth.record.shell?.campus?.learner_session;
    const digitalRcCourseId = enrollment?.digital_rc_course_id
      || learnerSession?.digital_rc_course_id;
    if (!digitalRcCourseId) {
      return boundary({ ok: false, reason: 'track_not_enrolled' });
    }
    const waikeOpsRoot = this.waikeRootForCourse(digitalRcCourseId);
    const lessons = listWaikeLessons(waikeOpsRoot, digitalRcCourseId);
    if (!lessons.ok) return lessons;
    const assignments = listWaikeAssignments(waikeOpsRoot, digitalRcCourseId);
    if (!assignments.ok) return assignments;
    return boundary({
      ok: true,
      reason: null,
      learner_id: auth.record.learner_id,
      catalog_track_id: enrollment?.catalog_track_id || learnerSession?.catalog_track_id || null,
      digital_rc_course_id: digitalRcCourseId,
      lesson_ids: lessons.lesson_ids,
      assignment_ids: assignments.assignment_ids,
      lesson_count: lessons.lesson_count,
      assignment_count: assignments.assignment_count,
      empty_lesson_catalog: lessons.empty_lesson_catalog,
      empty_assignment_catalog: assignments.empty_assignment_catalog,
      waike_source_tip: WAIKE_SOURCE_TIP,
      grades: null,
      progress_pct: null,
    });
  }

  readLessonBody(token, { lessonId }) {
    const auth = this.beginActor(token, arguments[1]);
    if (!auth.ok) return auth;
    const enrollment = auth.record.track_enrollment;
    const learnerSession = auth.record.shell?.campus?.learner_session;
    const digitalRcCourseId = enrollment?.digital_rc_course_id
      || learnerSession?.digital_rc_course_id;
    if (!digitalRcCourseId) {
      return boundary({ ok: false, reason: 'track_not_enrolled' });
    }
    if (!lessonId) {
      return boundary({ ok: false, reason: 'lesson_required' });
    }
    const waikeOpsRoot = this.waikeRootForCourse(digitalRcCourseId);
    const catalog = listWaikeLessons(waikeOpsRoot, digitalRcCourseId);
    if (!catalog.ok) return catalog;
    if (!catalog.lesson_ids.includes(lessonId)) {
      return boundary({ ok: false, reason: 'unknown_lesson', lesson_id: lessonId });
    }
    const lessonBody = readLessonMarkdown(waikeOpsRoot, digitalRcCourseId, lessonId);
    if (!lessonBody) {
      return boundary({ ok: false, reason: 'lesson_source_missing', lesson_id: lessonId });
    }
    return boundary({
      ok: true,
      reason: null,
      learner_id: auth.record.learner_id,
      lesson_id: lessonId,
      catalog_track_id: enrollment?.catalog_track_id || learnerSession?.catalog_track_id || null,
      digital_rc_course_id: digitalRcCourseId,
      lesson_body: lessonBody,
      waike_source_tip: WAIKE_SOURCE_TIP,
      grades: null,
      progress_pct: null,
      lesson_completed: null,
    });
  }

  readAssignmentBody(token, { assignmentId }) {
    const auth = this.beginActor(token, arguments[1]);
    if (!auth.ok) return auth;
    const enrollment = auth.record.track_enrollment;
    const learnerSession = auth.record.shell?.campus?.learner_session;
    const digitalRcCourseId = enrollment?.digital_rc_course_id
      || learnerSession?.digital_rc_course_id;
    if (!digitalRcCourseId) {
      return boundary({ ok: false, reason: 'track_not_enrolled' });
    }
    if (!assignmentId) {
      return boundary({ ok: false, reason: 'assignment_required' });
    }
    const waikeOpsRoot = this.waikeRootForCourse(digitalRcCourseId);
    const catalog = listWaikeAssignments(waikeOpsRoot, digitalRcCourseId);
    if (!catalog.ok) return catalog;
    if (!catalog.assignment_ids.includes(assignmentId)) {
      return boundary({ ok: false, reason: 'unknown_assignment', assignment_id: assignmentId });
    }
    const assignmentBody = readAssignmentMarkdown(waikeOpsRoot, digitalRcCourseId, assignmentId);
    if (!assignmentBody) {
      return boundary({ ok: false, reason: 'assignment_source_missing', assignment_id: assignmentId });
    }
    return boundary({
      ok: true,
      reason: null,
      learner_id: auth.record.learner_id,
      assignment_id: assignmentId,
      catalog_track_id: enrollment?.catalog_track_id || learnerSession?.catalog_track_id || null,
      digital_rc_course_id: digitalRcCourseId,
      assignment_body: assignmentBody,
      waike_source_tip: WAIKE_SOURCE_TIP,
      grades: null,
      progress_pct: null,
      lesson_completed: null,
    });
  }

  submitAssignment(token, { assignmentId, draft, now = new Date().toISOString() }) {
    const auth = this.beginActor(token, arguments[1]);
    if (!auth.ok) return auth;
    const learnerSession = auth.record.shell?.campus?.learner_session;
    if (!learnerSession) return boundary({ ok: false, reason: 'learner_session_not_open' });
    const key = `${learnerSession.digital_rc_course_id}:${assignmentId}`;
    const existing = auth.record.assignment_progress[key];
    if (!existing) return boundary({ ok: false, reason: 'assignment_not_started', assignment_id: assignmentId });
    const revisionOpen = existing.revision_request?.status === 'open';
    if (existing.phase === 'submitted' && !revisionOpen) {
      return boundary({
        ok: false,
        reason: 'revision_return_required',
        assignment_id: assignmentId,
        grades: null,
        progress_pct: null,
        lesson_completed: null,
        full_18_accepted: false,
      });
    }
    const text = (typeof draft === 'string' && draft.length > 0) ? draft : existing.draft;
    if (typeof text !== 'string' || text.length === 0) {
      return boundary({ ok: false, reason: 'draft_required' });
    }
    if (revisionOpen && text === existing.submission?.text) {
      return boundary({
        ok: false,
        reason: 'revision_draft_required',
        assignment_id: assignmentId,
        grades: null,
        progress_pct: null,
        lesson_completed: null,
        full_18_accepted: false,
      });
    }
    if (revisionOpen) {
      existing.prior_submission = existing.submission;
      existing.revision_request = {
        ...existing.revision_request,
        status: 'resubmitted',
        resubmitted_at: now,
      };
    }
    existing.draft = text;
    const submissionRevisionId = generateSubmissionRevisionId();
    existing.submission = revisionOpen
      ? {
        text,
        submitted_at: now,
        revision_id: submissionRevisionId,
        revises_submitted_at: existing.prior_submission?.submitted_at ?? null,
      }
      : { text, submitted_at: now, revision_id: submissionRevisionId };
    existing.phase = 'submitted';
    existing.saved_at = existing.saved_at || now;
    auth.record.assignment_progress[key] = existing;
    this.persist(auth.record, now);
    return boundary({
      ok: true,
      reason: null,
      learner_id: auth.record.learner_id,
      assignment_progress: existing,
      grades: null,
      progress_pct: null,
      lesson_completed: null,
      instructor_feedback: existing.instructor_feedback,
      instructor_assessment: existing.instructor_assessment,
      assessment_score: existing.instructor_assessment?.score ?? null,
    });
  }

  writeInstructorFeedback(token, {
    targetLearnerId,
    assignmentId,
    feedback,
    now = new Date().toISOString(),
  }) {
    const auth = this.beginActor(token, arguments[1]);
    if (!auth.ok) return auth;
    const instructorId = auth.record.learner_id;
    if (!targetLearnerId || instructorId === targetLearnerId) {
      return boundary({ ok: false, reason: 'instructor_actor_required' });
    }
    const feedbackGate = this.productionInstructorGate(auth, targetLearnerId);
    if (feedbackGate) return feedbackGate;
    if (typeof feedback !== 'string' || feedback.length === 0) {
      return boundary({ ok: false, reason: 'feedback_required' });
    }
    const targetRecord = this.store.read(targetLearnerId);
    if (!targetRecord || targetRecord.schema !== LOCAL_MLV_LEARNING_STORE_SCHEMA) {
      return boundary({ ok: false, reason: 'target_learner_not_found' });
    }
    const digitalRcCourseId = targetRecord.track_enrollment?.digital_rc_course_id
      || targetRecord.shell?.campus?.learner_session?.digital_rc_course_id;
    if (!digitalRcCourseId) {
      return boundary({ ok: false, reason: 'target_not_enrolled' });
    }
    const key = `${digitalRcCourseId}:${assignmentId}`;
    const existing = targetRecord.assignment_progress[key];
    if (!existing) {
      return boundary({ ok: false, reason: 'assignment_not_started', assignment_id: assignmentId });
    }
    existing.instructor_feedback = {
      text: feedback,
      instructor_id: instructorId,
      written_at: now,
    };
    targetRecord.assignment_progress[key] = existing;
    this.persist(targetRecord, now);
    return boundary({
      ok: true,
      reason: null,
      learner_id: targetLearnerId,
      instructor_id: instructorId,
      assignment_id: assignmentId,
      instructor_feedback: existing.instructor_feedback,
      grades: null,
      progress_pct: null,
    });
  }

  writeInstructorAssessment(token, input = {}) {
    const forbiddenCreateFields = clientSuppliedAssessmentAuditFields(input);
    if (forbiddenCreateFields.length > 0) {
      return boundary({
        ok: false,
        reason: 'assessment_client_metadata_forbidden',
        forbidden_fields: forbiddenCreateFields,
      });
    }
    const {
      targetLearnerId,
      assignmentId,
      score,
      note,
      submission_revision_id: submissionRevisionId,
      now = new Date().toISOString(),
    } = input;
    const auth = this.beginActor(token, arguments[1]);
    if (!auth.ok) return auth;
    const instructorId = auth.record.learner_id;
    if (!targetLearnerId || instructorId === targetLearnerId) {
      return boundary({ ok: false, reason: 'instructor_actor_required' });
    }
    const assessmentGate = this.productionInstructorGate(auth, targetLearnerId);
    if (assessmentGate) return assessmentGate;
    if (typeof score !== 'number' || !Number.isFinite(score)) {
      return boundary({ ok: false, reason: 'score_required' });
    }
    if (typeof note !== 'string' || note.length === 0) {
      return boundary({ ok: false, reason: 'assessment_note_required' });
    }
    const targetRecord = this.store.read(targetLearnerId);
    if (!targetRecord || targetRecord.schema !== LOCAL_MLV_LEARNING_STORE_SCHEMA) {
      return boundary({ ok: false, reason: 'target_learner_not_found' });
    }
    const digitalRcCourseId = targetRecord.track_enrollment?.digital_rc_course_id
      || targetRecord.shell?.campus?.learner_session?.digital_rc_course_id;
    if (!digitalRcCourseId) {
      return boundary({ ok: false, reason: 'target_not_enrolled' });
    }
    const key = `${digitalRcCourseId}:${assignmentId}`;
    const existing = targetRecord.assignment_progress[key];
    if (!existing) {
      return boundary({ ok: false, reason: 'assignment_not_started', assignment_id: assignmentId });
    }
    if (existing.phase !== 'submitted' || !existing.submission) {
      return boundary({ ok: false, reason: 'submission_required', assignment_id: assignmentId });
    }
    if (existing.revision_request?.status === 'open') {
      return boundary({
        ok: false,
        reason: 'revision_open',
        assignment_id: assignmentId,
        grades: null,
        progress_pct: null,
        lesson_completed: null,
        full_18_accepted: false,
      });
    }
    if (typeof submissionRevisionId !== 'string' || submissionRevisionId.length === 0) {
      return boundary({ ok: false, reason: 'submission_revision_required', assignment_id: assignmentId });
    }
    if (submissionRevisionId !== existing.submission.revision_id) {
      return boundary({
        ok: false,
        reason: 'submission_revision_stale',
        assignment_id: assignmentId,
        expected_revision_id: existing.submission.revision_id,
        grades: null,
        progress_pct: null,
        lesson_completed: null,
        full_18_accepted: false,
      });
    }
    if (existing.instructor_assessment) {
      return boundary({ ok: false, reason: 'assessment_already_recorded', assignment_id: assignmentId });
    }
    existing.instructor_assessment = {
      score,
      note,
      instructor_id: instructorId,
      assessed_at: now,
      corrected_at: null,
      corrected_by: null,
      assessment_id: generateAssessmentId(),
      submission_revision_id: submissionRevisionId,
      latest_revision_id: null,
      correction_history: [],
    };
    targetRecord.assignment_progress[key] = existing;
    this.persist(targetRecord, now);
    return boundary({
      ok: true,
      reason: null,
      learner_id: targetLearnerId,
      instructor_id: instructorId,
      assignment_id: assignmentId,
      instructor_assessment: instructorAssessmentForResponse(existing.instructor_assessment),
      assessment_score: score,
      grades: null,
      progress_pct: null,
      lesson_completed: null,
    });
  }

  returnAssignmentForRevision(token, {
    targetLearnerId,
    assignmentId,
    note,
    now = new Date().toISOString(),
  }) {
    const auth = this.beginActor(token, arguments[1]);
    if (!auth.ok) return auth;
    const instructorId = auth.record.learner_id;
    if (!targetLearnerId || instructorId === targetLearnerId) {
      return boundary({
        ok: false,
        reason: 'instructor_actor_required',
        grades: null,
        progress_pct: null,
        lesson_completed: null,
        full_18_accepted: false,
      });
    }
    const returnGate = this.productionInstructorGate(auth, targetLearnerId);
    if (returnGate) return returnGate;
    if (typeof note !== 'string' || note.length === 0) {
      return boundary({
        ok: false,
        reason: 'revision_note_required',
        grades: null,
        progress_pct: null,
        lesson_completed: null,
        full_18_accepted: false,
      });
    }
    const targetRecord = this.store.read(targetLearnerId);
    if (!targetRecord || targetRecord.schema !== LOCAL_MLV_LEARNING_STORE_SCHEMA) {
      return boundary({
        ok: false,
        reason: 'target_learner_not_found',
        grades: null,
        progress_pct: null,
        lesson_completed: null,
        full_18_accepted: false,
      });
    }
    const digitalRcCourseId = targetRecord.track_enrollment?.digital_rc_course_id
      || targetRecord.shell?.campus?.learner_session?.digital_rc_course_id;
    if (!digitalRcCourseId) {
      return boundary({
        ok: false,
        reason: 'target_not_enrolled',
        grades: null,
        progress_pct: null,
        lesson_completed: null,
        full_18_accepted: false,
      });
    }
    const key = `${digitalRcCourseId}:${assignmentId}`;
    const existing = targetRecord.assignment_progress[key];
    if (!existing || existing.phase !== 'submitted' || !existing.submission) {
      return boundary({
        ok: false,
        reason: 'submission_required',
        assignment_id: assignmentId,
        grades: null,
        progress_pct: null,
        lesson_completed: null,
        full_18_accepted: false,
      });
    }
    if (existing.instructor_feedback?.instructor_id !== instructorId) {
      return boundary({
        ok: false,
        reason: 'instructor_return_denied',
        assignment_id: assignmentId,
        grades: null,
        progress_pct: null,
        lesson_completed: null,
        full_18_accepted: false,
      });
    }
    if (existing.instructor_assessment) {
      return boundary({
        ok: false,
        reason: 'assessment_already_recorded',
        assignment_id: assignmentId,
        grades: null,
        progress_pct: null,
        lesson_completed: null,
        full_18_accepted: false,
      });
    }
    if (existing.revision_request?.status === 'open') {
      return boundary({
        ok: false,
        reason: 'revision_already_open',
        assignment_id: assignmentId,
        grades: null,
        progress_pct: null,
        lesson_completed: null,
        full_18_accepted: false,
      });
    }
    existing.revision_request = {
      status: 'open',
      text: note,
      instructor_id: instructorId,
      returned_at: now,
      draft_saved_at: null,
      resubmitted_at: null,
    };
    targetRecord.assignment_progress[key] = existing;
    this.persist(targetRecord, now);
    return boundary({
      ok: true,
      reason: null,
      learner_id: targetLearnerId,
      instructor_id: instructorId,
      assignment_id: assignmentId,
      catalog_track_id: existing.catalog_track_id ?? null,
      revision_request: existing.revision_request,
      submission: existing.submission,
      assessment_score: null,
      instructor_assessment: null,
      grades: null,
      progress_pct: null,
      lesson_completed: null,
      full_18_accepted: false,
      gradebook_written: false,
    });
  }

  readAssignmentProgress(token, { assignmentId, requesterId }) {
    const auth = this.beginActor(token, arguments[1]);
    if (!auth.ok) return auth;
    if (requesterId && requesterId !== auth.record.learner_id) {
      return boundary({ ok: false, reason: 'owner_required', learner_id: auth.record.learner_id });
    }
    const progress = this.assignmentProgressFor(auth.record, assignmentId);
    return boundary({
      ok: true,
      reason: null,
      learner_id: auth.record.learner_id,
      assignment_progress: progress,
      instructor_feedback: progress?.instructor_feedback ?? null,
      instructor_assessment: progress?.instructor_assessment ?? null,
      assessment_score: progress?.instructor_assessment?.score ?? null,
      grades: null,
      progress_pct: null,
      live_endpoint_called: false,
      consumer_summary_endpoint: null,
    });
  }

  readLearnerAssignmentReview(token, { assignmentId, requesterId }) {
    const auth = this.beginActor(token, arguments[1]);
    if (!auth.ok) return auth;
    if (requesterId && requesterId !== auth.record.learner_id) {
      return boundary({ ok: false, reason: 'owner_required', learner_id: auth.record.learner_id });
    }
    if (!this.digitalRcCourseIdForRecord(auth.record)) {
      return boundary({ ok: false, reason: 'track_not_enrolled' });
    }
    if (!assignmentId) {
      return boundary({ ok: false, reason: 'assignment_required' });
    }
    const progress = this.assignmentProgressFor(auth.record, assignmentId);
    if (!progress) {
      return boundary({ ok: false, reason: 'assignment_not_started', assignment_id: assignmentId });
    }
    if (progress.phase !== 'submitted' || !progress.submission) {
      return boundary({ ok: false, reason: 'submission_required', assignment_id: assignmentId });
    }
    const gradebookRow = deriveGradebookRow({
      learnerId: auth.record.learner_id,
      assignmentId,
      progress,
    });
    const visibleAssessment = learnerVisibleAssessment(progress);
    return boundary({
      ok: true,
      reason: null,
      learner_id: auth.record.learner_id,
      assignment_id: assignmentId,
      submission: progress.submission,
      prior_submission: progress.prior_submission ?? null,
      revision_request: progress.revision_request ?? null,
      revision_history: submissionRevisionHistory(progress),
      instructor_feedback: progress.instructor_feedback ?? null,
      instructor_assessment: visibleAssessment,
      assessment_score: visibleAssessment?.score ?? null,
      assessment_matches_latest_submission: assessmentMatchesLatestSubmission(progress),
      gradebook_row: gradebookRow,
      grades: null,
      progress_pct: null,
      lesson_completed: null,
      gradebook_written: false,
    });
  }

  readInstructorAssessmentView(token, { targetLearnerId, assignmentId }) {
    const auth = this.beginActor(token, arguments[1]);
    if (!auth.ok) return auth;
    const actorId = auth.record.learner_id;
    if (!targetLearnerId || actorId === targetLearnerId) {
      return boundary({ ok: false, reason: 'instructor_actor_required' });
    }
    const reviewGate = this.productionInstructorGate(auth, targetLearnerId);
    if (reviewGate) return reviewGate;
    const targetRecord = this.store.read(targetLearnerId);
    if (!targetRecord || targetRecord.schema !== LOCAL_MLV_LEARNING_STORE_SCHEMA) {
      return boundary({ ok: false, reason: 'target_learner_not_found' });
    }
    const progress = this.assignmentProgressFor(targetRecord, assignmentId);
    if (!progress) {
      return boundary({ ok: false, reason: 'assignment_not_started', assignment_id: assignmentId });
    }
    if (!progress.instructor_assessment) {
      return boundary({ ok: false, reason: 'assessment_not_recorded', assignment_id: assignmentId });
    }
    if (!this.instructorMayCorrectAssessment(actorId, progress.instructor_assessment)) {
      return boundary({ ok: false, reason: 'instructor_assessment_view_denied' });
    }
    return boundary({
      ok: true,
      reason: null,
      learner_id: targetLearnerId,
      instructor_id: actorId,
      assignment_id: assignmentId,
      submission: progress.submission ?? null,
      instructor_assessment: instructorAssessmentForResponse(progress.instructor_assessment),
      assessment_score: progress.instructor_assessment.score,
      grades: null,
      progress_pct: null,
    });
  }

  readInstructorAssessmentCorrectionAudit(token, { targetLearnerId, assignmentId }) {
    const auth = this.beginActor(token, arguments[1]);
    if (!auth.ok) return auth;
    const actorId = auth.record.learner_id;
    if (!targetLearnerId || actorId === targetLearnerId) {
      return boundary({ ok: false, reason: 'instructor_actor_required' });
    }
    const reviewGate = this.productionInstructorGate(auth, targetLearnerId);
    if (reviewGate) return reviewGate;
    const targetRecord = this.store.read(targetLearnerId);
    if (!targetRecord || targetRecord.schema !== LOCAL_MLV_LEARNING_STORE_SCHEMA) {
      return boundary({ ok: false, reason: 'target_learner_not_found' });
    }
    const progress = this.assignmentProgressFor(targetRecord, assignmentId);
    if (!progress) {
      return boundary({ ok: false, reason: 'assignment_not_started', assignment_id: assignmentId });
    }
    const assessment = progress.instructor_assessment;
    if (!assessment) {
      return boundary({ ok: false, reason: 'assessment_not_recorded', assignment_id: assignmentId });
    }
    if (!this.instructorMayCorrectAssessment(actorId, assessment)) {
      return boundary({ ok: false, reason: 'instructor_assessment_audit_denied' });
    }
    const history = Array.isArray(assessment.correction_history) ? assessment.correction_history : [];
    return boundary({
      ok: true,
      reason: null,
      learner_id: targetLearnerId,
      instructor_id: assessment.instructor_id,
      assignment_id: assignmentId,
      assessment_id: assessment.assessment_id ?? null,
      instructor_assessment: instructorAssessmentForResponse(assessment, { includeHistory: true }),
      correction_history: history,
      correction_history_exists: history.length > 0,
      latest_revision_id: assessment.latest_revision_id ?? null,
      grades: null,
      progress_pct: null,
    });
  }

  correctInstructorAssessment(token, input = {}) {
    const forbiddenFields = clientSuppliedAssessmentAuditFields(input);
    if (forbiddenFields.length > 0) {
      const priorRecord = input?.targetLearnerId
        ? this.store.read(input.targetLearnerId)
        : null;
      const priorProgress = priorRecord && input?.assignmentId
        ? this.assignmentProgressFor(priorRecord, input.assignmentId)
        : null;
      const priorAssessment = priorProgress?.instructor_assessment;
      const replayRevision = typeof input.revision_id === 'string'
        && priorAssessment?.correction_history?.some((entry) => entry.revision_id === input.revision_id);
      if (replayRevision) {
        return boundary({
          ok: false,
          reason: 'assessment_revision_replay',
          learner_id: input.targetLearnerId,
          assignment_id: input.assignmentId,
          assessment_score: priorAssessment?.score ?? null,
          instructor_assessment: instructorAssessmentForResponse(priorAssessment),
          grades: null,
          progress_pct: null,
          gradebook_written: false,
        });
      }
      return boundary({
        ok: false,
        reason: 'assessment_client_metadata_forbidden',
        forbidden_fields: forbiddenFields,
        grades: null,
        progress_pct: null,
        gradebook_written: false,
      });
    }
    const {
      targetLearnerId,
      assignmentId,
      score,
      note,
      previousScore,
      previousNote,
    } = input;
    const auth = this.beginActor(token, arguments[1]);
    if (!auth.ok) return auth;
    const actorId = auth.record.learner_id;
    if (!targetLearnerId || actorId === targetLearnerId) {
      return boundary({ ok: false, reason: 'instructor_actor_required' });
    }
    const correctGate = this.productionInstructorGate(auth, targetLearnerId);
    if (correctGate) return correctGate;
    if (typeof score !== 'number' || !Number.isFinite(score)) {
      return boundary({ ok: false, reason: 'score_required' });
    }
    if (typeof note !== 'string' || note.length === 0) {
      return boundary({ ok: false, reason: 'assessment_note_required' });
    }
    const targetRecord = this.store.read(targetLearnerId);
    if (!targetRecord || targetRecord.schema !== LOCAL_MLV_LEARNING_STORE_SCHEMA) {
      return boundary({ ok: false, reason: 'target_learner_not_found' });
    }
    const progress = this.assignmentProgressFor(targetRecord, assignmentId);
    if (!progress) {
      return boundary({ ok: false, reason: 'assignment_not_started', assignment_id: assignmentId });
    }
    if (progress.phase !== 'submitted' || !progress.submission) {
      return boundary({ ok: false, reason: 'submission_required', assignment_id: assignmentId });
    }
    const prior = progress.instructor_assessment;
    if (!prior) {
      return boundary({ ok: false, reason: 'assessment_not_recorded', assignment_id: assignmentId });
    }
    if (!this.instructorMayCorrectAssessment(actorId, prior)) {
      return boundary({ ok: false, reason: 'instructor_correction_denied' });
    }
    if (typeof previousScore !== 'number' || !Number.isFinite(previousScore)) {
      return boundary({ ok: false, reason: 'previous_score_required' });
    }
    if (typeof previousNote !== 'string') {
      return boundary({ ok: false, reason: 'previous_note_required' });
    }
    if (previousScore !== prior.score || previousNote !== prior.note) {
      return boundary({
        ok: false,
        reason: 'assessment_correction_conflict',
        learner_id: targetLearnerId,
        assignment_id: assignmentId,
        assessment_score: prior.score,
        instructor_assessment: instructorAssessmentForResponse(prior),
        grades: null,
        progress_pct: null,
        gradebook_written: false,
      });
    }
    const assessmentId = prior.assessment_id || generateAssessmentId();
    const revisionId = generateAssessmentRevisionId();
    const correctedAt = new Date().toISOString();
    const history = Array.isArray(prior.correction_history) ? [...prior.correction_history] : [];
    history.push({
      actor_id: actorId,
      corrected_at: correctedAt,
      assessment_id: assessmentId,
      revision_id: revisionId,
      previous: { score: prior.score, note: prior.note },
      new: { score, note },
    });
    progress.instructor_assessment = {
      ...prior,
      score,
      note,
      assessment_id: assessmentId,
      latest_revision_id: revisionId,
      correction_history: history,
      corrected_at: correctedAt,
      corrected_by: actorId,
    };
    targetRecord.assignment_progress[
      `${progress.digital_rc_course_id}:${assignmentId}`
    ] = progress;
    this.persist(targetRecord, correctedAt);
    return boundary({
      ok: true,
      reason: null,
      learner_id: targetLearnerId,
      instructor_id: prior.instructor_id,
      corrected_by: actorId,
      assignment_id: assignmentId,
      assessment_id: assessmentId,
      revision_id: revisionId,
      correction_history_exists: history.length > 0,
      instructor_assessment: instructorAssessmentForResponse(progress.instructor_assessment),
      assessment_score: score,
      submission: progress.submission,
      grades: null,
      progress_pct: null,
      gradebook_written: false,
    });
  }

  readGradebookRow(token, { assignmentId, requesterId }) {
    const auth = this.beginActor(token, arguments[1]);
    if (!auth.ok) return auth;
    if (requesterId && requesterId !== auth.record.learner_id) {
      return boundary({ ok: false, reason: 'owner_required', learner_id: auth.record.learner_id });
    }
    if (!this.digitalRcCourseIdForRecord(auth.record)) {
      return boundary({ ok: false, reason: 'track_not_enrolled' });
    }
    if (!assignmentId) {
      return boundary({ ok: false, reason: 'assignment_required' });
    }
    const progress = this.assignmentProgressFor(auth.record, assignmentId);
    const gradebookRow = deriveGradebookRow({
      learnerId: auth.record.learner_id,
      assignmentId,
      progress,
    });
    return boundary({
      ok: true,
      reason: null,
      learner_id: auth.record.learner_id,
      assignment_id: assignmentId,
      gradebook_row: gradebookRow,
      grades: null,
      progress_pct: null,
      lesson_completed: null,
      gradebook_written: false,
    });
  }

  readTrackGradebook(token, { requesterId, targetLearnerId }) {
    const auth = this.beginActor(token, arguments[1]);
    if (!auth.ok) return auth;
    const actorId = auth.record.learner_id;
    if (requesterId && requesterId !== actorId) {
      return boundary({ ok: false, reason: 'owner_required', learner_id: actorId });
    }
    const resolvedTargetId = targetLearnerId || actorId;
    let targetRecord;
    if (resolvedTargetId === actorId) {
      targetRecord = auth.record;
    } else {
      targetRecord = this.store.read(resolvedTargetId);
      if (!targetRecord || targetRecord.schema !== LOCAL_MLV_LEARNING_STORE_SCHEMA) {
        return boundary({ ok: false, reason: 'target_learner_not_found' });
      }
      if (auth.session?.productionOwnership) {
        const rosterGate = this.productionInstructorGate(auth, resolvedTargetId);
        if (rosterGate) return rosterGate;
      } else if (!this.instructorMayViewLearnerTrackGradebook(actorId, targetRecord)) {
        return boundary({ ok: false, reason: 'instructor_assessment_view_denied' });
      }
    }
    const enrollment = this.currentTrackEnrollment(targetRecord, auth.session, resolvedTargetId === actorId);
    if (!enrollment.ok) return boundary({ ok: false, reason: enrollment.reason });
    const { catalogTrackId: enrolledCatalogTrackId, digitalRcCourseId } = enrollment;
    const submitted = listSubmittedTrackAssignmentProgress(
      targetRecord,
      digitalRcCourseId,
      enrolledCatalogTrackId,
    );
    const gradebookRows = submitted.map((progress) => {
      const visibleAssessment = learnerVisibleAssessment(progress);
      return {
        assignment_id: progress.assignment_id,
        submission: progress.submission,
        prior_submission: progress.prior_submission ?? null,
        revision_request: progress.revision_request ?? null,
        revision_history: submissionRevisionHistory(progress),
        instructor_assessment: visibleAssessment,
        assessment_score: visibleAssessment?.score ?? null,
        gradebook_row: deriveGradebookRow({
          learnerId: targetRecord.learner_id,
          assignmentId: progress.assignment_id,
          progress,
        }),
      };
    });
    return boundary({
      ok: true,
      reason: null,
      learner_id: targetRecord.learner_id,
      catalog_track_id: enrolledCatalogTrackId,
      digital_rc_course_id: digitalRcCourseId,
      gradebook_rows: gradebookRows,
      grades: null,
      progress_pct: null,
      lesson_completed: null,
      gradebook_written: false,
    });
  }

  privateProjectsOf(record) {
    if (!record || !Array.isArray(record.private_projects)) return [];
    return record.private_projects.filter((project) => (
      project
      && typeof project.id === 'string'
      && typeof project.owner_learner_id === 'string'
      && project.owner_learner_id === record.learner_id
    ));
  }

  officeProjectSummary(project) {
    const sharedWith = Array.isArray(project.shared_with)
      ? project.shared_with.filter((id) => typeof id === 'string')
      : [];
    const visibility = project.visibility === 'shared' ? 'shared' : 'private';
    return {
      id: project.id,
      owner_learner_id: project.owner_learner_id,
      title: project.title,
      visibility,
      shared_with: sharedWith,
      created_at: project.created_at,
      updated_at: project.updated_at,
      default_private: visibility === 'private' && sharedWith.length === 0,
    };
  }

  learnerRecords() {
    const records = [];
    for (const name of readdirSync(this.store.storeDir)) {
      if (!name.endsWith('.json')) continue;
      if (name === 'provider-subjects.json' || name === 'provider-token-denylist.json') continue;
      const record = this.store.read(name.slice(0, -'.json'.length));
      if (record?.schema === LOCAL_MLV_LEARNING_STORE_SCHEMA && typeof record.learner_id === 'string') {
        records.push(record);
      }
    }
    return records;
  }

  knownOfficeRecipient(learnerId) {
    if (typeof learnerId !== 'string' || learnerId.length === 0 || learnerId.length > 80) return false;
    const record = this.store.read(learnerId);
    if (record?.schema === LOCAL_MLV_LEARNING_STORE_SCHEMA && record.learner_id === learnerId) return true;
    const dir = this.accounts?.dir;
    if (!dir || !existsSync(dir)) return false;
    for (const name of readdirSync(dir)) {
      if (!name.endsWith('.json')) continue;
      let account;
      try {
        account = JSON.parse(readFileSync(join(dir, name), 'utf8'));
      } catch {
        continue;
      }
      if (
        account?.schema === LOCAL_MLV_ACCOUNT_SCHEMA
        && account.learner_id === learnerId
        && !account.revoked_at
      ) return true;
    }
    return false;
  }

  locateOfficeProject(actorId, projectId) {
    const own = this.store.read(actorId);
    const owned = this.privateProjectsOf(own).find((project) => project.id === projectId);
    if (owned) return { project: owned, record: own, access: 'owner' };
    for (const record of this.learnerRecords()) {
      if (record.learner_id === actorId) continue;
      const shared = this.privateProjectsOf(record).find((project) => (
        project.id === projectId
        && project.visibility === 'shared'
        && Array.isArray(project.shared_with)
        && project.shared_with.includes(actorId)
      ));
      if (shared) return { project: shared, record, access: 'shared' };
    }
    return null;
  }

  officeHomeDenied(auth, claims) {
    const homeOwnerId = typeof claims?.homeOwnerId === 'string' ? claims.homeOwnerId : '';
    if (!homeOwnerId || homeOwnerId === auth.learnerId) return null;
    return boundary({
      ok: false,
      reason: 'private_project_denied',
      production_ownership: Boolean(auth.session?.productionOwnership),
      learner_id: auth.learnerId,
      project: null,
      projects: [],
    });
  }

  createPrivateProject(token, input = {}) {
    const auth = this.beginActor(token, input);
    if (!auth.ok) return auth;
    const denied = this.officeHomeDenied(auth, input);
    if (denied) return denied;
    const ownership = Boolean(auth.session?.productionOwnership);
    const title = typeof input.title === 'string' ? input.title.trim() : '';
    const note = typeof input.body === 'string' ? input.body.trim() : '';
    if (!title || title.length > 120) {
      return boundary({
        ok: false,
        reason: title ? 'project_title_too_long' : 'project_title_required',
        production_ownership: ownership,
      });
    }
    if (!note || note.length > 4000) {
      return boundary({
        ok: false,
        reason: note ? 'project_body_too_long' : 'project_body_required',
        production_ownership: ownership,
      });
    }
    if (!Array.isArray(auth.record.private_projects)) auth.record.private_projects = [];
    let projectId = '';
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candidate = `prj_${randomBytes(12).toString('hex')}`;
      if (!auth.record.private_projects.some((project) => project.id === candidate)) {
        projectId = candidate;
        break;
      }
    }
    if (!projectId) {
      return boundary({ ok: false, reason: 'project_id_unavailable', production_ownership: ownership });
    }
    const now = input.now || new Date().toISOString();
    const project = {
      id: projectId,
      owner_learner_id: auth.learnerId,
      title,
      body: note,
      visibility: 'private',
      shared_with: [],
      created_at: now,
      updated_at: now,
    };
    auth.record.private_projects.push(project);
    this.persist(auth.record, now);
    return boundary({
      ok: true,
      reason: null,
      learner_id: auth.learnerId,
      production_ownership: ownership,
      project: { ...this.officeProjectSummary(project), body: project.body },
    });
  }

  listPrivateProjects(token, claims = {}) {
    const auth = this.beginActor(token, claims);
    if (!auth.ok) return auth;
    const denied = this.officeHomeDenied(auth, claims);
    if (denied) return denied;
    const own = this.privateProjectsOf(auth.record).map((project) => this.officeProjectSummary(project));
    const shared = [];
    for (const record of this.learnerRecords()) {
      if (record.learner_id === auth.learnerId) continue;
      for (const project of this.privateProjectsOf(record)) {
        if (
          project.visibility === 'shared'
          && Array.isArray(project.shared_with)
          && project.shared_with.includes(auth.learnerId)
        ) {
          shared.push(this.officeProjectSummary(project));
        }
      }
    }
    return boundary({
      ok: true,
      reason: null,
      learner_id: auth.learnerId,
      production_ownership: Boolean(auth.session?.productionOwnership),
      projects: [...own, ...shared],
    });
  }

  readPrivateProject(token, input = {}) {
    const auth = this.beginActor(token, input);
    if (!auth.ok) return auth;
    const denied = this.officeHomeDenied(auth, input);
    if (denied) return denied;
    const ownership = Boolean(auth.session?.productionOwnership);
    const projectId = input.projectId;
    if (typeof projectId !== 'string' || !OFFICE_PROJECT_ID_RE.test(projectId)) {
      return boundary({
        ok: false,
        reason: 'project_id_required',
        production_ownership: ownership,
        project: null,
      });
    }
    const found = this.locateOfficeProject(auth.learnerId, projectId);
    if (!found) {
      return boundary({
        ok: false,
        reason: 'private_project_denied',
        production_ownership: ownership,
        project: null,
      });
    }
    return boundary({
      ok: true,
      reason: null,
      learner_id: auth.learnerId,
      production_ownership: ownership,
      access: found.access,
      project: { ...this.officeProjectSummary(found.project), body: found.project.body },
    });
  }

  sharePrivateProject(token, input = {}) {
    const auth = this.beginActor(token, input);
    if (!auth.ok) return auth;
    const denied = this.officeHomeDenied(auth, input);
    if (denied) return denied;
    const ownership = Boolean(auth.session?.productionOwnership);
    const projectId = input.projectId;
    const recipient = typeof input.recipientLearnerId === 'string' ? input.recipientLearnerId.trim() : '';
    if (typeof projectId !== 'string' || !OFFICE_PROJECT_ID_RE.test(projectId)) {
      return boundary({ ok: false, reason: 'project_id_required', production_ownership: ownership, project: null });
    }
    if (!recipient || recipient === auth.learnerId) {
      return boundary({ ok: false, reason: 'recipient_required', production_ownership: ownership, project: null });
    }
    if (!this.knownOfficeRecipient(recipient)) {
      return boundary({ ok: false, reason: 'recipient_not_authorized', production_ownership: ownership, project: null });
    }
    const project = this.privateProjectsOf(auth.record).find((item) => item.id === projectId);
    if (!project || project.owner_learner_id !== auth.learnerId) {
      return boundary({ ok: false, reason: 'private_project_denied', production_ownership: ownership, project: null });
    }
    if (!project.shared_with.includes(recipient)) project.shared_with.push(recipient);
    project.visibility = 'shared';
    const now = input.now || new Date().toISOString();
    project.updated_at = now;
    this.persist(auth.record, now);
    return boundary({
      ok: true,
      reason: null,
      learner_id: auth.learnerId,
      production_ownership: ownership,
      shared_with: project.shared_with.slice(),
      project: { ...this.officeProjectSummary(project), body: project.body },
    });
  }

  reloadAfterRestart(token, { now = new Date().toISOString() }) {
    const auth = this.beginActor(token, arguments[1]);
    if (!auth.ok) return auth;
    const serialized = auth.record.shell?.campus?.learner_session_serialized;
    if (serialized) {
      const currentPlace = auth.record.shell?.campus?.places?.[auth.record.learner_id];
      if (currentPlace !== CAMPUS_MY_WAIKE) {
        const walked = this.walkOwnerToMyWaike(auth.record, { now });
        if (!walked.ok) return walked;
      }
      const resumed = resumeIntegratedWaikeLearnerSession(auth.record.shell, serialized, {
        actorId: auth.record.learner_id,
        now,
      });
      if (resumed.ok) auth.record.shell = resumed.session;
    }
    this.persist(auth.record, now);
    return boundary({
      ok: true,
      reason: null,
      learner_id: auth.record.learner_id,
      track_enrollment: auth.record.track_enrollment ?? null,
      assignment_progress: auth.record.assignment_progress,
      learner_session: auth.record.shell?.campus?.learner_session ?? null,
      shell_saved: auth.record.shell?.saved === true,
      realm: auth.record.shell?.active_realms?.[auth.record.learner_id] || null,
      place: auth.record.shell?.campus?.places?.[auth.record.learner_id] || null,
    });
  }
}

export function createLocalMlvLearningHost(options) {
  return new LocalMlvLearningHost(options);
}

export function localLearningHealth(host) {
  const waikeOpsRoot = host.waikeOpsRoot;
  const crosswalkTip = host.crosswalk?.waike_published_tip;
  return boundary({
    ok: true,
    host_id: LOCAL_MLV_LEARNING_HOST_ID,
    waike_ops_root: waikeOpsRoot,
    waike_source_tip: WAIKE_SOURCE_TIP,
    crosswalk_tip: crosswalkTip ?? null,
    waike_ops_configured: Boolean(waikeOpsRoot),
    consumer_summary_endpoint: WAIKE_CONSUMER_SUMMARY_ENDPOINT,
    identity_mode: host.identityMode || LOCAL_MLV_LEARNING_IDENTITY_MODE,
    identity_verifier_available: host.accessTokenVerifier?.available === true,
    identity_verification_reason: host.accessTokenVerifier?.available === true ? null : IDENTITY_VERIFICATION_UNAVAILABLE,
    provider_revocation: 'presented_access_token_hash_and_account_issued_at_cutoff',
    production_assertion_blocker: host.accessTokenVerifier?.available === true ? null : MLV_ACCOUNT_ASSERTION_BLOCKER,
    fallback_pin_sha: WAIKE_OPS_FALLBACK_PIN_SHA,
    wired_campus_track_ids: [...LOCAL_MLV_CAMPUS_WIRED_TRACK_IDS],
    catalog_loader_track_ids: catalogLoaderTrackIdsFromCrosswalk(host.crosswalk),
    live_endpoint_called: false,
  });
}
