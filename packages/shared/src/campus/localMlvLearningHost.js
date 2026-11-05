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
export const LOCAL_MLV_LEARNING_DEFAULT_PORT = 3929;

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

export function resolveRepoRoot(input) {
  if (input?.repoRoot) return resolve(input.repoRoot);
  if (process.env.MLV_REPO_ROOT) return resolve(process.env.MLV_REPO_ROOT);
  return DEFAULT_REPO_ROOT;
}

export function resolveWaikeOpsRoot(repoRoot, override) {
  if (override) return resolve(override);
  if (process.env.MLV_WAIKE_OPS_ROOT) return resolve(process.env.MLV_WAIKE_OPS_ROOT);
  const candidates = [
    join(repoRoot, '../../waike-research-ops'),
    join(repoRoot, '../../../repos/waike-research-ops'),
    join(repoRoot, '../../../waike-research-ops'),
  ];
  for (const candidate of candidates) {
    if (existsSync(join(candidate, 'curriculum/digital_rc'))) return resolve(candidate);
  }
  return null;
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

function learnerStorePath(storeDir, learnerId) {
  return join(storeDir, `${learnerId}.json`);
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
    this.waikeOpsRoot = resolveWaikeOpsRoot(this.repoRoot, options.waikeOpsRoot);
    this.localSecret = options.localSecret || process.env.MLV_LOCAL_LEARNING_SECRET || 'local-dev-only';
    this.crosswalk = options.crosswalk || loadPathwayCrosswalk(this.repoRoot);
    this.tokens = new Map();
  }

  issueToken(learnerId) {
    const token = randomBytes(24).toString('hex');
    this.tokens.set(token, learnerId);
    return token;
  }

  learnerForToken(token) {
    if (!token) return null;
    return this.tokens.get(token) || null;
  }

  restoreTokenFromStore(learnerId, tokenHash) {
    for (const [token, id] of this.tokens.entries()) {
      if (id === learnerId && hashToken(token) === tokenHash) return token;
    }
    return null;
  }

  signIn({ learnerId, localSecret, campusSlug = 'gary', now = new Date().toISOString() }) {
    if (!learnerId) return boundary({ ok: false, reason: 'learner_required' });
    if (localSecret !== this.localSecret) {
      return boundary({ ok: false, reason: 'invalid_local_secret' });
    }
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
        waike_ops_root: this.waikeOpsRoot,
        waike_source_tip: WAIKE_SOURCE_TIP,
        token_hash: null,
        updated_at: now,
      };
    } else if (record.schema !== LOCAL_MLV_LEARNING_STORE_SCHEMA) {
      return boundary({ ok: false, reason: 'store_schema_mismatch' });
    }
    const token = this.issueToken(learnerId);
    record.token_hash = hashToken(token);
    record.updated_at = now;
    this.store.write(record);
    return boundary({
      ok: true,
      reason: null,
      learner_id: learnerId,
      token,
      realm: record.shell?.active_realms?.[learnerId] || 'home',
      place: record.shell?.home?.places?.[learnerId] || HOME_THRESHOLD,
      waike_ops_root: record.waike_ops_root,
      waike_source_tip: WAIKE_SOURCE_TIP,
      consumer_summary_endpoint: null,
    });
  }

  requireLearner(token) {
    const learnerId = this.learnerForToken(token);
    if (!learnerId) return boundary({ ok: false, reason: 'auth_required' });
    const record = this.store.read(learnerId);
    if (!record || record.schema !== LOCAL_MLV_LEARNING_STORE_SCHEMA) {
      return boundary({ ok: false, reason: 'session_not_found' });
    }
    if (record.token_hash && hashToken(token) !== record.token_hash) {
      return boundary({ ok: false, reason: 'auth_required' });
    }
    return { ok: true, learnerId, record };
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

  startLearnerTrack(token, { catalogTrackId, now = new Date().toISOString() }) {
    const auth = this.requireLearner(token);
    if (!auth.ok) return auth;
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
    if (!started.ok) return boundary({ ...started, session: undefined });
    auth.record.shell = started.session;
    this.persist(auth.record, now);
    return boundary({
      ok: true,
      reason: null,
      learner_id: auth.record.learner_id,
      catalog_track_id: catalogTrackId,
      learner_session: started.learner_session,
      grades: null,
      progress_pct: null,
      live_endpoint_called: false,
    });
  }

  startAssignment(token, { assignmentId, now = new Date().toISOString() }) {
    const auth = this.requireLearner(token);
    if (!auth.ok) return auth;
    const learnerSession = auth.record.shell?.campus?.learner_session;
    if (!learnerSession || !['started', 'saved', 'resumed'].includes(learnerSession.phase)) {
      return boundary({ ok: false, reason: 'learner_session_not_open' });
    }
    const catalogTrackId = learnerSession.catalog_track_id;
    const digitalRcCourseId = learnerSession.digital_rc_course_id;
    const catalog = listWaikeAssignments(auth.record.waike_ops_root || this.waikeOpsRoot, digitalRcCourseId);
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
      auth.record.waike_ops_root || this.waikeOpsRoot,
      digitalRcCourseId,
      assignmentId,
    );
    if (!prompt) return boundary({ ok: false, reason: 'assignment_source_missing', assignment_id: assignmentId });
    const key = `${digitalRcCourseId}:${assignmentId}`;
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
    const auth = this.requireLearner(token);
    if (!auth.ok) return auth;
    const learnerSession = auth.record.shell?.campus?.learner_session;
    if (!learnerSession) return boundary({ ok: false, reason: 'learner_session_not_open' });
    const key = `${learnerSession.digital_rc_course_id}:${assignmentId}`;
    const existing = auth.record.assignment_progress[key];
    if (!existing) return boundary({ ok: false, reason: 'assignment_not_started', assignment_id: assignmentId });
    if (typeof draft !== 'string') return boundary({ ok: false, reason: 'draft_required' });
    existing.draft = draft;
    existing.phase = 'saved';
    existing.saved_at = now;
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
    });
  }

  readAssignmentProgress(token, { assignmentId, requesterId }) {
    const auth = this.requireLearner(token);
    if (!auth.ok) return auth;
    if (requesterId && requesterId !== auth.record.learner_id) {
      return boundary({ ok: false, reason: 'owner_required', learner_id: auth.record.learner_id });
    }
    const learnerSession = auth.record.shell?.campus?.learner_session;
    const digitalRcCourseId = learnerSession?.digital_rc_course_id;
    let progress = null;
    if (digitalRcCourseId && assignmentId) {
      progress = auth.record.assignment_progress[`${digitalRcCourseId}:${assignmentId}`] ?? null;
    } else if (assignmentId) {
      progress = Object.values(auth.record.assignment_progress).find(
        (item) => item?.assignment_id === assignmentId,
      ) ?? null;
    }
    return boundary({
      ok: true,
      reason: null,
      learner_id: auth.record.learner_id,
      assignment_progress: progress,
      grades: null,
      progress_pct: null,
      live_endpoint_called: false,
      consumer_summary_endpoint: null,
    });
  }

  reloadAfterRestart(token, { now = new Date().toISOString() }) {
    const auth = this.requireLearner(token);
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
    live_endpoint_called: false,
  });
}
