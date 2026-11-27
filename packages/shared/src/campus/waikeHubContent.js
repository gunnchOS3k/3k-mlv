/**
 * MLV-01 read-only curriculum seam. Hub owns identity, current section access,
 * enrollment and assessments; this adapter owns none of those records.
 * Only the explicitly configured, approved course sources are read. Course/package
 * mapping is server configuration verified against Hub metadata, never a title.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { listWaikeAssignments, listWaikeLessons } from './localMlvLearningHost.js';

import { isApprovedWaikeCurriculumPin, WAIKE_DCO_CURRICULUM_PIN, WAIKE_DCO_RESTORE_CURRICULUM_PIN } from './waikeSourceBinding.js';

export { WAIKE_LEGACY_CURRICULUM_PIN as WAIKE_HUB_CONTENT_COMMIT } from './waikeSourceBinding.js';
const SOURCE_LIMIT = 1024 * 1024;
const expectedBytes = new Map();
const digitalWorkOrders = new Map([
  [WAIKE_DCO_CURRICULUM_PIN, { week: 'w07', workOrder: 'DCO-3707', assignment: 'a07', lab: 'lab_dco_attachment_fit' }],
  [WAIKE_DCO_RESTORE_CURRICULUM_PIN, { week: 'w08', workOrder: 'DCO-3808', assignment: 'a08', lab: 'lab_dco_backup_321' }],
]);

const own = (value, key) => Object.prototype.hasOwnProperty.call(value ?? {}, key);
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

class ContentFailure extends Error {
  constructor(status, reason, extra = {}) {
    super(reason); this.status = status; this.reason = reason; this.extra = extra;
  }
}
const fail = (status, reason, extra) => { throw new ContentFailure(status, reason, extra); };
const contained = (root, target) => {
  const part = relative(root, target);
  return part === '' || (!isAbsolute(part) && part !== '..' && !part.startsWith('..' + sep));
};

function git(root, ...args) {
  try {
    return execFileSync('git', ['-C', root, ...args], {
      timeout: 10000, maxBuffer: SOURCE_LIMIT,
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch { fail(503, 'curriculum_source_unavailable'); }
}

function selectedRoot(options) {
  if (!isApprovedWaikeCurriculumPin(options.curriculumCommit)) fail(503, 'curriculum_commit_unapproved');
  let root;
  try { root = realpathSync(options.curriculumRoot); } catch { fail(503, 'curriculum_source_unavailable'); }
  if (realpathSync(git(root, 'rev-parse', '--show-toplevel').toString().trim()) !== root
    || git(root, 'rev-parse', 'HEAD').toString().trim() !== options.curriculumCommit) {
    fail(503, 'curriculum_source_mismatch');
  }
  return root;
}

function sourceReader(root, commit, courseId) {
  if (typeof courseId !== 'string' || !/^[A-Z][A-Z0-9_]{0,63}$/.test(courseId)) fail(503, 'course_binding_invalid');
  const prefix = 'curriculum/digital_rc/' + courseId;
  let courseRoot;
  try { courseRoot = realpathSync(resolve(root, prefix)); } catch { fail(503, 'course_source_missing'); }
  if (!contained(root, courseRoot)) fail(503, 'curriculum_source_outside_root');
  return (path) => {
    let target, bytes;
    try {
      target = realpathSync(resolve(root, path));
      if (!contained(courseRoot, target) || !statSync(target).isFile()) fail(503, 'curriculum_source_outside_root');
      if (statSync(target).size > SOURCE_LIMIT) fail(503, 'curriculum_source_oversized');
      bytes = readFileSync(target);
    } catch (error) {
      if (error instanceof ContentFailure) throw error;
      fail(503, 'curriculum_source_unavailable');
    }
    const cacheKey = root + ':' + commit + ':' + path;
    let expected = expectedBytes.get(cacheKey);
    if (!expected) {
      expected = git(root, 'show', commit + ':' + path);
      if (expectedBytes.size > 256) expectedBytes.clear();
      expectedBytes.set(cacheKey, expected);
    }
    if (!bytes.equals(expected)) fail(503, 'curriculum_source_changed');
    return { path, sha256: sha256(bytes), markdown: bytes.toString('utf8') };
  };
}

function parseJson(value) {
  try { return JSON.parse(value.markdown); } catch { fail(503, 'curriculum_metadata_invalid'); }
}
function title(markdown) {
  return markdown.split(/\r?\n/).find((line) => /^#\s+\S/.test(line))?.replace(/^#\s+/, '') ?? '';
}
function sourceCatalog(root, commit, binding) {
  const digitalWorkOrder = digitalWorkOrders.get(commit);
  if (digitalWorkOrder && (binding.courseId !== 'DIGITAL_CONFIDENCE' || binding.catalogTrackId !== 'DIGITAL_CONFIDENCE')) fail(503, 'course_binding_invalid');
  const read = sourceReader(root, commit, binding.courseId);
  const prefix = 'curriculum/digital_rc/' + binding.courseId;
  const course = parseJson(read(prefix + '/course.json'));
  const policy = parseJson(read(prefix + '/ai_use_policy.json'));
  if (course.schema !== 'waike.course_package.v1' || course.course_id !== binding.courseId
    || !Array.isArray(course.track_ids) || !course.track_ids.includes(binding.catalogTrackId)
    || !isDeepStrictEqual(course.ai_use_policy, policy) || !Array.isArray(policy.no_ai_weeks)
    || !Array.isArray(course.weeks) || !Array.isArray(course.assignments) || !Array.isArray(course.labs)) {
    fail(503, 'course_binding_invalid');
  }
  const lessons = listWaikeLessons(root, binding.courseId);
  const assignments = listWaikeAssignments(root, binding.courseId);
  const weekIds = course.weeks.map((week) => 'w' + String(week.week).padStart(2, '0'));
  const assignmentIds = course.assignments.map((name) => typeof name === 'string' && /^a\d{2}\.md$/.test(name) ? name.slice(0, -3) : null);
  if (!lessons.ok || !assignments.ok || weekIds.some((id) => !/^w\d{2}$/.test(id))
    || assignmentIds.includes(null) || new Set(weekIds).size !== weekIds.length
    || !isDeepStrictEqual([...weekIds].sort(), lessons.lesson_ids)
    || !isDeepStrictEqual([...assignmentIds].sort(), assignments.assignment_ids)) {
    fail(503, 'curriculum_catalog_mismatch');
  }
  const lessonRows = [], assignmentRows = [], labRows = [];
  for (let index = 0; index < course.weeks.length; index++) {
    const week = course.weeks[index], id = weekIds[index], assignmentId = assignmentIds[index];
    if (!Number.isInteger(week.week) || week.week < 1 || !assignmentId
      || typeof week.lab_id !== 'string' || !/^lab_[a-z0-9_]+$/.test(week.lab_id) || !course.labs.includes(week.lab_id)) {
      fail(503, 'curriculum_metadata_invalid');
    }
    // An explicitly provisioned Digital Confidence cohort publishes exactly its own work order.
    if (digitalWorkOrder && id !== digitalWorkOrder.week) continue;
    const lesson = read(prefix + '/weeks/' + id + '/lesson.md');
    const assignment = read(prefix + '/assignments/' + assignmentId + '.md');
    const lab = read(prefix + '/labs/' + week.lab_id + '/README.md');
    const workOrderPattern = digitalWorkOrder ? /\bDCO-[0-9A-F]{4}\b/g : /\bISH-[0-9A-F]{4}\b/g;
    const workOrders = [...new Set(assignment.markdown.match(workOrderPattern) ?? [])];
    const canonicalAssignment = workOrders.length === 1 ? workOrders[0] : null;
    if (digitalWorkOrder && (canonicalAssignment !== digitalWorkOrder.workOrder
      || assignmentId !== digitalWorkOrder.assignment || week.lab_id !== digitalWorkOrder.lab
      || week.lesson?.lesson_id !== `DIGITAL_CONFIDENCE-${digitalWorkOrder.week}`)) {
      fail(503, 'curriculum_metadata_invalid');
    }
    const common = { package_id: binding.packageId, source_commit: commit, week: week.week, no_ai_required: policy.no_ai_weeks.includes(week.week),
      assignment_id: canonicalAssignment, assignment_path: assignment.path, lab_id: week.lab_id };
    lessonRows.push({ ...common, id, lesson_id: week.lesson?.lesson_id ?? null, title: title(lesson.markdown),
      path: lesson.path, sha256: lesson.sha256 });
    assignmentRows.push({ ...common, id: assignmentId, title: title(assignment.markdown),
      path: assignment.path, sha256: assignment.sha256 });
    labRows.push({ ...common, id: week.lab_id, title: title(lab.markdown), path: lab.path, sha256: lab.sha256 });
  }
  if (digitalWorkOrder && lessonRows.length !== 1) fail(503, 'curriculum_metadata_invalid');
  return { read, course, policy, lessons: lessonRows, assignments: assignmentRows, labs: labRows };
}

export function createWaikeHubContent(options) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  let hubUrl;
  try {
    const parsed = new URL(options.hubUrl);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash) throw new Error();
    hubUrl = parsed.href.replace(/\/$/, '');
  } catch { hubUrl = null; }
  const bindings = new Map(Object.entries(options.sectionBindings ?? {}).map(([id, value]) => [id, { ...value }]));

  async function hubGet(path, authorization) {
    if (!hubUrl || typeof fetchImpl !== 'function') fail(503, 'hub_unconfigured');
    let response;
    try {
      response = await fetchImpl(hubUrl + path, {
        method: 'GET', headers: { Authorization: authorization, Accept: 'application/json' },
        redirect: 'error', signal: AbortSignal.timeout(10000),
      });
    } catch { fail(503, 'hub_unavailable'); }
    if (!response.ok) {
      if (response.status === 401) fail(401, 'hub_authentication_required');
      if (response.status === 403 || response.status === 404) fail(403, 'hub_section_forbidden');
      fail(503, 'hub_unavailable');
    }
    try { return await response.json(); } catch { fail(503, 'hub_response_invalid'); }
  }

  return {
    async handle({ authorization, sectionId, kind = 'catalog', id } = {}) {
      try {
        if (typeof authorization !== 'string' || !/^Bearer [A-Za-z0-9._~+/-]+=*$/.test(authorization)) fail(401, 'hub_authentication_required');
        const [actor, sections] = await Promise.all([
          hubGet('/api/v1/auth/me', authorization), hubGet('/api/v1/sections', authorization),
        ]);
        if (!actor || typeof actor.user_id !== 'string' || typeof actor.site_id !== 'string'
          || !Array.isArray(actor.roles) || !Array.isArray(sections)) fail(503, 'hub_response_invalid');
        if (typeof sectionId !== 'string' || !bindings.has(sectionId)) fail(403, 'section_binding_required');
        const listed = sections.find((section) => section?.section_id === sectionId && section.site_id === actor.site_id);
        if (!listed) fail(403, 'hub_section_forbidden');
        const section = await hubGet('/api/v1/sections/' + encodeURIComponent(sectionId), authorization);
        const binding = bindings.get(sectionId);
        // A new cohort can select a reviewed source without repinning the server's default cohort.
        const source = own(binding, 'curriculumCommit') || own(binding, 'curriculumRoot') ? binding : options;
        const { curriculumCommit, curriculumRoot } = source;
        const staff = (actor.roles.includes('instructor') && Array.isArray(section.instructors) && section.instructors.includes(actor.user_id))
          || (actor.roles.includes('grader') && Array.isArray(section.graders) && section.graders.includes(actor.user_id));
        if (section.section_id !== sectionId || section.site_id !== actor.site_id
          || !(actor.roles.includes('learner') || actor.roles.includes('site_admin') || staff)) fail(403, 'hub_section_forbidden');
        if (!(section.published === true || section.published === 1)
          || section.package_id !== binding.packageId || section.package?.package_id !== binding.packageId
          || section.package?.module_id !== binding.catalogTrackId || section.package?.source_commit !== curriculumCommit) {
          fail(409, 'section_source_binding_mismatch');
        }
        if (!['catalog', 'lesson', 'lab'].includes(kind)) fail(400, 'invalid_content_kind');
        if (kind !== 'catalog' && (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(id))) fail(400, 'invalid_content_id');
        const sourceOptions = { curriculumCommit, curriculumRoot };
        const root = selectedRoot(sourceOptions);
        const catalog = sourceCatalog(root, curriculumCommit, binding);
        const common = {
          ok: true, kind, section_id: sectionId, package_id: binding.packageId,
          catalog_track_id: binding.catalogTrackId, digital_rc_course_id: binding.courseId,
          source_commit: curriculumCommit, waike_source_tip: curriculumCommit,
          hub_actor: { user_id: actor.user_id, site_id: actor.site_id, roles: actor.roles },
          hub_endpoint_called: true, live_endpoint_called: false, public_live_service_accepted: false,
          consumer_summary_endpoint: null, content_only: true,
          grades: null, progress_pct: null, lesson_completed: null, full_18_accepted: false,
          HUMAN: false, RC2: false, V1: false,
        };
        const requiresProvisionedAssignment = digitalWorkOrders.has(curriculumCommit);
        const verifyAssignment = async (entry) => {
          const fallback = { assignment_id: entry.assignment_id, section_id: sectionId };
          if (!entry.assignment_id) fail(409, 'open_authoritative_assignment', fallback);
          const detail = await hubGet('/api/v1/assignments/' + encodeURIComponent(entry.assignment_id)
            + '?section_id=' + encodeURIComponent(sectionId), authorization);
          if (detail.assignment_id !== entry.assignment_id || detail.module_id !== binding.catalogTrackId
            || detail.source_commit !== curriculumCommit || detail.source_path !== entry.assignment_path
            || detail.week !== entry.week || detail.no_ai_required !== entry.no_ai_required
            || (requiresProvisionedAssignment && detail.current_version !== 1)) {
            fail(409, 'open_authoritative_assignment', fallback);
          }
        };
        if (kind === 'catalog') {
          if (requiresProvisionedAssignment) {
            await verifyAssignment(catalog.assignments[0]);
            selectedRoot(sourceOptions);
          }
          return { status: 200, body: { ...common,
            lesson_ids: catalog.lessons.map((row) => row.id), assignment_ids: catalog.assignments.map((row) => row.id),
            lab_ids: catalog.labs.map((row) => row.id), lessons: catalog.lessons,
            assignments: catalog.assignments, labs: catalog.labs } };
        }
        const entry = (kind === 'lesson' ? catalog.lessons : catalog.labs).find((row) => row.id === id);
        if (!entry) fail(404, 'unknown_content_id');
        const assessmentPolicyChecked = requiresProvisionedAssignment || entry.no_ai_required;
        if (assessmentPolicyChecked) await verifyAssignment(entry);
        // Recheck the exact root after asynchronous canonical assignment authorization.
        selectedRoot(sourceOptions);
        const content = catalog.read(entry.path);
        return { status: 200, body: { ...common, ...entry, source_path: content.path, markdown: content.markdown,
          sha256: content.sha256, assessment_policy_checked: assessmentPolicyChecked } };
      } catch (error) {
        if (error instanceof ContentFailure) return { status: error.status, body: {
          ok: false, reason: error.reason, ...error.extra, grades: null, progress_pct: null, lesson_completed: null,
        } };
        return { status: 503, body: { ok: false, reason: 'content_unavailable', grades: null, progress_pct: null, lesson_completed: null } };
      }
    },
  };
}

