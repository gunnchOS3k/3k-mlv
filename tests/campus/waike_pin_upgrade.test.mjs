import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { createInterface } from 'node:readline';
import { it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { startLocalMlvLearningServer } from '../../packages/shared/src/campus/localMlvLearningServer.js';
import { createWaikeHubContent } from '../../packages/shared/src/campus/waikeHubContent.js';
import {
  WAIKE_DCO_CURRICULUM_PIN, WAIKE_DCO_RESTORE_CURRICULUM_PIN, WAIKE_DISPLAY_LINK_CURRICULUM_PIN, WAIKE_IMAGING_CURRICULUM_PIN,
  WAIKE_PARTITION_CURRICULUM_PIN, WAIKE_UPS_CURRICULUM_PIN,
  waikeSourceBinding,
} from '../../packages/shared/src/campus/waikeSourceBinding.js';
import { preferredWaikeSection } from '../../apps/mlv-web/src/world/handoffRoutes.mjs';

const bridgeScript = fileURLToPath(new URL('./fixtures/waike_pin_upgrade_bridge.py', import.meta.url));
const python = process.env.WAIKE_UPGRADE_TEST_PYTHON;
const priorPin = {
  platform: process.env.WAIKE_UPGRADE_TEST_PRIOR_PLATFORM,
  curriculum: process.env.WAIKE_UPGRADE_TEST_PRIOR_CURRICULUM,
  revision: WAIKE_UPS_CURRICULUM_PIN,
};
const nextPin = {
  platform: process.env.WAIKE_UPGRADE_TEST_NEXT_PLATFORM,
  curriculum: process.env.WAIKE_UPGRADE_TEST_NEXT_CURRICULUM,
  revision: WAIKE_IMAGING_CURRICULUM_PIN,
};
const track = 'IT_SUPPORT_HARDWARE';
const prefix = 'curriculum/digital_rc/' + track;
const week7 = 'ISH-4707';
const week8 = 'ISH-4808';

async function openHub(pin, mode, db) {
  const service = join(pin.platform, 'services/hub');
  const child = spawn(python, ['-B', bridgeScript, mode, db], {
    stdio: ['pipe', 'pipe', 'inherit'],
    env: { PATH: process.env.PATH, TMPDIR: process.env.TMPDIR, WAIKE_ENV: 'test',
      WAIKE_HUB_DB: db + '.import.sqlite', WAIKE_ROOT: pin.curriculum,
      PYTHONPATH: [service, join(service, 'tests'), join(pin.curriculum, 'src')].join(delimiter),
      ...(pin.dco ? { WAIKE_DCO_TEST_SOURCE_ROOT: pin.dco } : {}),
      ...(pin.restore ? { WAIKE_DCO_RESTORE_TEST_SOURCE_ROOT: pin.restore } : {}),
      ...(pin.educator ? { WAIKE_DCO_TEST_EDUCATOR_ROOT: pin.educator } : {}),
      WAIKE_REFURB_TEST_SOURCE_ROOT: pin.curriculum, WAIKE_REFURB_TEST_SOURCE_COMMIT: pin.revision },
  });
  const exited = once(child, 'exit');
  const lines = createInterface({ input: child.stdout });
  const pending = new Map();
  let serial = 0;
  let start;
  const ready = new Promise((resolve) => { start = resolve; });
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.stdin.end(JSON.stringify({ kind: 'stop' }) + '\n');
    }
    const [code] = await exited;
    lines.close();
    assert.equal(code, 0);
  };
  lines.on('line', (line) => {
    const msg = JSON.parse(line);
    if (msg.id === 0) { start(msg); return; }
    const callback = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) callback.reject(Error(msg.error));
    else callback.resolve(msg.result);
  });
  const send = (message) => new Promise((resolve, reject) => {
    const id = ++serial;
    pending.set(id, { resolve, reject });
    child.stdin.write(JSON.stringify({ ...message, id }) + '\n');
  });
  const data = await Promise.race([ready, exited.then(([code]) => {
    throw Error('Hub fixture exited before it was ready: ' + code);
  })]);
  return { ...data, send, stop,
    call(path, headers, method = 'GET', body) {
      return send({ kind: 'request', path, headers, method, body });
    },
  };
}

function attachCampus(host, hub, pin) {
  host.waikeHubContent = createWaikeHubContent({
    hubUrl: 'http://127.0.0.1',
    curriculumRoot: pin.curriculum,
    curriculumCommit: pin.revision,
    sectionBindings: {
      [hub.section]: { packageId: 'combined-test-package', catalogTrackId: track, courseId: track },
      ...(hub.dco_section ? { [hub.dco_section]: {
        packageId: hub.dco_package, catalogTrackId: 'DIGITAL_CONFIDENCE', courseId: 'DIGITAL_CONFIDENCE',
        curriculumCommit: WAIKE_DCO_CURRICULUM_PIN, curriculumRoot: pin.dco,
      } } : {}),
      ...(hub.dco_restore_section ? { [hub.dco_restore_section]: {
        packageId: hub.dco_restore_package, catalogTrackId: 'DIGITAL_CONFIDENCE', courseId: 'DIGITAL_CONFIDENCE',
        curriculumCommit: WAIKE_DCO_RESTORE_CURRICULUM_PIN, curriculumRoot: pin.restore,
      } } : {}),
    },
    async fetchImpl(url, { headers }) {
      const parsed = new URL(url);
      const result = await hub.call(parsed.pathname + parsed.search, headers);
      return new Response(JSON.stringify(result.body), { status: result.status });
    },
  });
}

const configured = [python, priorPin.platform, priorPin.curriculum, nextPin.platform, nextPin.curriculum].every(Boolean);

it('upgrades and rolls back an existing Campus cohort while Week 8 uses a separately provisioned database',
  { skip: !configured, timeout: 30000 }, async () => {
    waikeSourceBinding(priorPin.platform, priorPin.revision);
    waikeSourceBinding(nextPin.platform, nextPin.revision);
    waikeSourceBinding(nextPin.platform, priorPin.revision);
    assert.throws(() => waikeSourceBinding(priorPin.platform, nextPin.revision), /pin mismatch/);
    assert.throws(() => waikeSourceBinding(nextPin.platform), /pin mismatch/);

    const scratch = mkdtempSync(join(tmpdir(), 'mlv-waike-compat-'));
    const retainedDb = join(scratch, 'week7.sqlite');
    const host = {};
    const { server, baseUrl } = await startLocalMlvLearningServer(host, { port: 0 });
    let hub;
    try {
      const campus = async (sectionId, headers, kind, id = '') => {
        const query = new URLSearchParams({ section_id: sectionId, kind, id });
        const response = await fetch(baseUrl + '/api/v1/mlv/waike/content?' + query, { headers });
        return { status: response.status, body: await response.json() };
      };
      const switchHub = async (pin, mode, db) => {
        if (hub) await hub.stop();
        hub = await openHub(pin, mode, db);
        attachCampus(host, hub, pin);
      };
      await switchHub(priorPin, 'bootstrap', retainedDb);
      const section = hub.section;
      const learner = hub.headers['combined-test-learner'];
      const teacher = hub.headers['combined-test-teacher'];
      const peer = hub.headers['combined-test-peer'];
      const unassigned = hub.headers['combined-test-unassigned-teacher'];
      const sectionQuery = '?section_id=' + section;
      const assignment = '/api/v1/assignments/' + week7;
      const assignmentCard = await hub.call(assignment + sectionQuery, learner);
      assert.equal(assignmentCard.status, 200);
      assert.ok(assignmentCard.body.week_resources.quiz_items.length);
      assert.equal(assignmentCard.body.week_instructor_resources, undefined);
      const submission = await hub.call(assignment + '/submit', learner, 'POST', {
        section_id: section, idempotency_key: 'disposable-waike-compatibility-attempt',
        text_response: JSON.stringify({ battery_wh: 864, efficiency: 0.85, load_w: 300,
          runtime_min: 146.9, shutdown_at_min: 110, note: 'Software fixture.' }),
      });
      assert.equal(submission.status, 200);
      const submissionId = submission.body.submission_id;
      const detailPath = '/api/v1/submissions/' + submissionId;
      const assessment = await hub.call('/api/v1/instructor/submissions/' + submissionId + '/grade', teacher, 'POST', {
        criterion_scores: assignmentCard.body.rubric.criteria.map((criterion) => ({
          criterion_id: criterion.criterion_id, points: criterion.max_points,
        })),
        feedback_body: 'Disposable compatibility fixture feedback.', return_to_learner: true,
      });
      assert.equal(assessment.status, 200);
      const noAiAssignment = '/api/v1/assignments/ISH-4909/refurb-case' + sectionQuery;
      assert.equal((await hub.call(noAiAssignment, learner)).status, 200);

      const verifyRetainedCohort = async () => {
        const retainedCard = await hub.call(assignment + sectionQuery, learner);
        assert.equal(retainedCard.status, 200);
        assert.deepEqual(retainedCard.body.week_resources, assignmentCard.body.week_resources);
        assert.equal(retainedCard.body.week_instructor_resources, undefined);
        assert.ok((await hub.call(assignment + sectionQuery, teacher)).body.week_instructor_resources.answer_key.length);
        assert.equal((await hub.call(assignment + sectionQuery, unassigned)).status, 403);
        const learnerRecord = await hub.call(detailPath, learner);
        assert.equal(learnerRecord.status, 200);
        assert.deepEqual(learnerRecord.body.receipt, submission.body.receipt);
        assert.equal(learnerRecord.body.grade.returned, 1);
        assert.equal((await hub.call(detailPath, peer)).status, 403);
        const catalog = await campus(section, learner, 'catalog');
        assert.equal(catalog.status, 200);
        assert.equal(catalog.body.source_commit, priorPin.revision);
        assert.equal(catalog.body.hub_actor.user_id, 'combined-test-learner');
        const previousLesson = await campus(section, learner, 'lesson', 'w07');
        assert.equal(previousLesson.status, 200);
        assert.equal(previousLesson.body.markdown, readFileSync(join(priorPin.curriculum, prefix, 'weeks/w07/lesson.md'), 'utf8'));
        const noAi = await campus(section, learner, 'lesson', 'w09');
        assert.equal(noAi.status, 200);
        assert.equal(noAi.body.assessment_policy_checked, true);
        const blocked = await hub.call('/api/v1/ai/learner/assist', learner, 'POST', {
          section_id: section, assessment_id: week7, capability: 'hint', query: 'Disposable fixture.',
        });
        assert.equal(blocked.status, 403);
        assert.equal(blocked.body.detail, 'NO_AI_ASSESSMENT_SESSION_ACTIVE');
        return learnerRecord.body;
      };
      const before = await verifyRetainedCohort();

      await switchHub({ ...priorPin, platform: nextPin.platform }, 'resume', retainedDb);
      assert.deepEqual(await verifyRetainedCohort(), before);
      const repin = await hub.send({ kind: 'probe_repin', source: nextPin.curriculum, pin: nextPin.revision });
      assert.deepEqual(repin, { unchanged_package: 'REFURB_SECTION_BINDING_REQUIRED',
        rebound_package: 'REFURB_CURRICULUM_BINDING_CONFLICT' });
      assert.deepEqual(await verifyRetainedCohort(), before);

      await switchHub(nextPin, 'bootstrap', join(scratch, 'week8.sqlite'));
      const imagingLearner = hub.headers['combined-test-learner'];
      assert.equal((await campus(hub.section, learner, 'lesson', 'w08')).status, 401);
      const imaging = await campus(hub.section, imagingLearner, 'lesson', 'w08');
      assert.equal(imaging.status, 200);
      assert.equal(imaging.body.source_commit, nextPin.revision);
      assert.equal(imaging.body.markdown, readFileSync(join(nextPin.curriculum, prefix, 'weeks/w08/lesson.md'), 'utf8'));
      assert.equal(imaging.body.week_instructor_resources, undefined);
      assert.equal((await hub.call(detailPath, imagingLearner)).status, 404);
      const imagingAssignment = await hub.call('/api/v1/assignments/' + week8 + sectionQuery, imagingLearner);
      assert.equal(imagingAssignment.status, 200);
      assert.equal(imagingAssignment.body.week_instructor_resources, undefined);

      await switchHub(priorPin, 'resume', retainedDb);
      assert.deepEqual(await verifyRetainedCohort(), before);
      assert.equal((await campus(section, imagingLearner, 'lesson', 'w07')).status, 401);
    } finally {
      if (hub) await hub.stop();
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      rmSync(scratch, { recursive: true, force: true });
    }
  });


const displayPin = {
  platform: process.env.WAIKE_DISPLAY_LINK_TEST_PLATFORM,
  curriculum: process.env.WAIKE_DISPLAY_LINK_TEST_CURRICULUM,
  revision: WAIKE_DISPLAY_LINK_CURRICULUM_PIN,
};

it('exposes the opt-in Week 6 lesson and lab with real Hub enrollment', {
  skip: !python || !displayPin.platform || !displayPin.curriculum, timeout: 20000,
}, async () => {
  waikeSourceBinding(displayPin.platform, displayPin.revision);
  assert.throws(() => waikeSourceBinding(displayPin.platform), /pin mismatch/);
  assert.throws(() => waikeSourceBinding(displayPin.platform, WAIKE_IMAGING_CURRICULUM_PIN), /pin mismatch/);
  const scratch = mkdtempSync(join(tmpdir(), 'mlv-waike-compat-'));
  const hub = await openHub(displayPin, 'bootstrap', join(scratch, 'week6.sqlite'));
  const host = {};
  attachCampus(host, hub, displayPin);
  const { server, baseUrl } = await startLocalMlvLearningServer(host, { port: 0 });
  try {
    const learner = hub.headers['combined-test-learner'];
    const arbitraryStaff = hub.headers['combined-test-unassigned-teacher'];
    for (const [kind, id, path] of [
      ['lesson', 'w06', 'weeks/w06/lesson.md'],
      ['lab', 'lab_ish_display_link', 'labs/lab_ish_display_link/README.md'],
    ]) {
      const query = new URLSearchParams({ section_id: hub.section, kind, id });
      const url = baseUrl + '/api/v1/mlv/waike/content?' + query;
      const response = await fetch(url, { headers: learner });
      assert.equal(response.status, 200);
      const content = await response.json();
      assert.equal(content.source_commit, displayPin.revision);
      assert.equal(content.assignment_id, 'ISH-4606');
      assert.equal(content.markdown, readFileSync(join(displayPin.curriculum, prefix, path), 'utf8'));
      assert.equal(content.week_instructor_resources, undefined);
      const denied = await fetch(url, { headers: arbitraryStaff });
      assert.equal(denied.status, 403);
      assert.equal((await denied.json()).markdown, undefined);
    }
    const assignment = '/api/v1/assignments/ISH-4606?section_id=' + hub.section;
    const learnerResources = await hub.call(assignment, learner);
    assert.equal(learnerResources.status, 200);
    assert.match(learnerResources.body.week_resources.lesson_markdown, /DL-04/);
    assert.equal(learnerResources.body.week_instructor_resources, undefined);
    const teacherResources = await hub.call(assignment, hub.headers['combined-test-teacher']);
    assert.equal(teacherResources.status, 200);
    assert.ok(teacherResources.body.week_instructor_resources.answer_key.length);
  } finally {
    await hub.stop();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    rmSync(scratch, { recursive: true, force: true });
  }
});

const migratedWeek6 = { ...displayPin, platform: process.env.WAIKE_WEEK6_ATOMIC_TEST_PLATFORM };
it('retains the Week 6 cohort across atomic Hub upgrade and rollback without repinning curriculum', {
  skip: !python || !displayPin.platform || !displayPin.curriculum || !migratedWeek6.platform, timeout: 30000,
}, async () => {
  for (const pin of [displayPin, migratedWeek6]) {
    waikeSourceBinding(pin.platform, pin.revision);
    assert.throws(() => waikeSourceBinding(pin.platform), /pin mismatch/);
    assert.throws(() => waikeSourceBinding(pin.platform, WAIKE_IMAGING_CURRICULUM_PIN), /pin mismatch/);
  }

  const scratch = mkdtempSync(join(tmpdir(), 'mlv-waike-compat-'));
  const retainedDb = join(scratch, 'week6.sqlite');
  const host = {};
  const { server, baseUrl } = await startLocalMlvLearningServer(host, { port: 0 });
  let hub;
  const connect = async (pin, mode) => {
    if (hub) await hub.stop();
    hub = await openHub(pin, mode, retainedDb);
    attachCampus(host, hub, pin);
  };
  try {
    await connect(displayPin, 'bootstrap');
    const section = hub.section;
    const learner = hub.headers['combined-test-learner'];
    const peer = hub.headers['combined-test-peer'];
    const reviewer = hub.headers['combined-test-teacher'];
    const outsider = hub.headers['combined-test-unassigned-teacher'];
    const assignment = '/api/v1/assignments/ISH-4606';
    const sectionQuery = '?section_id=' + section;
    const draftUrl = assignment + '/draft';
    const originalText = 'Disposable test draft: compare the timing rates with each path limit.';
    const newerText = originalText + ' Record the verification card and fallback source.';
    const initialDraft = await hub.call(draftUrl, learner, 'PUT', { section_id: section, text_response: originalText });
    assert.equal(initialDraft.status, 200);
    assert.equal(initialDraft.body.revision, 1);

    const attempt = { section_id: section, idempotency_key: 'week6-compatible-retry', text_response: originalText };
    const initialSubmission = await hub.call(assignment + '/submit', learner, 'POST', attempt);
    assert.equal(initialSubmission.status, 200);
    assert.equal(initialSubmission.body.grade, null);
    const originalReceipt = initialSubmission.body.receipt;
    const submissionUrl = '/api/v1/submissions/' + initialSubmission.body.submission_id;
    const definition = await hub.call(assignment + sectionQuery, learner);
    assert.equal(definition.status, 200);
    assert.equal(definition.body.source_commit, displayPin.revision);
    assert.equal(definition.body.assignment_id, 'ISH-4606');
    assert.equal(definition.body.current_version, 1);
    assert.equal(initialSubmission.body.assignment_version, definition.body.current_version);
    const noAIUrl = '/api/v1/assignments/ISH-4909/refurb-case' + sectionQuery;
    assert.equal((await hub.call(noAIUrl, learner)).status, 200);

    const lesson = baseUrl + '/api/v1/mlv/waike/content?' + new URLSearchParams({
      section_id: section, kind: 'lesson', id: 'w06',
    });
    const checkBoundState = async (draft) => {
      assert.deepEqual(await hub.call(assignment + sectionQuery, learner), definition);
      assert.equal(definition.body.week_instructor_resources, undefined);
      const staff = await hub.call(assignment + sectionQuery, reviewer);
      assert.equal(staff.status, 200);
      assert.ok(staff.body.week_instructor_resources.answer_key.length);
      assert.equal((await hub.call(assignment + sectionQuery, outsider)).status, 403);
      assert.deepEqual((await hub.call(draftUrl + sectionQuery, learner)).body, draft);
      const peerDraft = await hub.call(draftUrl + sectionQuery, peer);
      assert.equal(peerDraft.status, 200);
      assert.equal(peerDraft.body.text_response, '');
      assert.equal(peerDraft.body.revision, 0);
      assert.equal((await hub.call(submissionUrl, peer)).status, 403);
      assert.equal((await fetch(lesson, { headers: outsider })).status, 403);
      const response = await fetch(lesson, { headers: learner });
      assert.equal(response.status, 200);
      const content = await response.json();
      assert.equal(content.source_commit, displayPin.revision);
      assert.equal(content.assignment_id, 'ISH-4606');
      assert.equal(content.markdown, readFileSync(join(displayPin.curriculum, prefix, 'weeks/w06/lesson.md'), 'utf8'));
      assert.equal(content.week_instructor_resources, undefined);
      const ai = await hub.call('/api/v1/ai/learner/assist', learner, 'POST', {
        section_id: 'refurb-alternate-test', assessment_id: 'ISH-4606', capability: 'hint', query: 'Disposable fixture.',
      });
      assert.equal(ai.status, 403);
      assert.equal(ai.body.detail, 'NO_AI_ASSESSMENT_SESSION_ACTIVE');
    };
    await checkBoundState(initialDraft.body);

    await connect(migratedWeek6, 'resume');
    await checkBoundState(initialDraft.body);
    assert.deepEqual((await hub.call(assignment + '/submit', learner, 'POST', attempt)).body.receipt, originalReceipt);
    const revisedDraft = await hub.call(draftUrl, learner, 'PUT', { section_id: section, text_response: newerText });
    assert.equal(revisedDraft.status, 200);
    assert.equal(revisedDraft.body.draft_id, initialDraft.body.draft_id);
    assert.equal(revisedDraft.body.revision, 2);

    const gradeUrl = '/api/v1/instructor/submissions/' + initialSubmission.body.submission_id + '/grade';
    const fixtureFeedback = 'Disposable review: keep the link-budget evidence attached.';
    const grade = {
      criterion_scores: definition.body.rubric.criteria.map(({ criterion_id }) => ({
        criterion_id, points: 0, comment: 'Software compatibility check only.',
      })),
      feedback_body: fixtureFeedback, return_to_learner: true,
    };
    for (const actor of [learner, outsider]) assert.equal((await hub.call(gradeUrl, actor, 'POST', grade)).status, 403);
    assert.equal((await hub.call(gradeUrl, reviewer, 'POST', grade)).status, 200);
    const reviewed = await hub.call(submissionUrl, learner);
    assert.equal(reviewed.status, 200);
    assert.deepEqual(reviewed.body.receipt, originalReceipt);
    assert.equal(reviewed.body.assignment_version, initialSubmission.body.assignment_version);
    assert.equal(reviewed.body.grade.returned, 1);
    assert.equal(reviewed.body.feedback[0].body, fixtureFeedback);

    attachCampus(host, hub, { ...migratedWeek6, revision: WAIKE_IMAGING_CURRICULUM_PIN });
    const wrongRelease = await fetch(lesson, { headers: learner });
    assert.equal(wrongRelease.status, 409);
    assert.equal((await wrongRelease.json()).reason, 'section_source_binding_mismatch');

    await connect(displayPin, 'resume');
    await checkBoundState(revisedDraft.body);
    assert.deepEqual(await hub.call(submissionUrl, learner), reviewed);
    const history = await hub.call(assignment + '/history', learner);
    assert.equal(history.status, 200);
    assert.equal(history.body.length, 1);
    assert.equal(history.body[0].submission_id, initialSubmission.body.submission_id);
  } finally {
    if (hub) await hub.stop();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    rmSync(scratch, { recursive: true, force: true });
  }
});

const partitionPin = {
  platform: process.env.WAIKE_PARTITION_TEST_PLATFORM,
  curriculum: process.env.WAIKE_PARTITION_TEST_CURRICULUM,
  revision: WAIKE_PARTITION_CURRICULUM_PIN,
};

it('delivers the Week 4 work order, receipts and instructor review in a separate authenticated Campus cohort', {
  skip: !python || !partitionPin.platform || !partitionPin.curriculum || !displayPin.platform || !displayPin.curriculum,
  timeout: 30000,
}, async () => {
  waikeSourceBinding(partitionPin.platform, partitionPin.revision);
  waikeSourceBinding(partitionPin.platform, displayPin.revision);
  assert.throws(() => waikeSourceBinding(displayPin.platform, partitionPin.revision), /pin mismatch/);
  assert.throws(() => waikeSourceBinding(partitionPin.platform), /pin mismatch/);

  const scratch = mkdtempSync(join(tmpdir(), 'mlv-waike-compat-'));
  const database = join(scratch, 'week4.sqlite');
  const host = {};
  const { server, baseUrl } = await startLocalMlvLearningServer(host, { port: 0 });
  let hub;
  try {
    hub = await openHub(partitionPin, 'bootstrap', database);
    attachCampus(host, hub, partitionPin);
    const { headers, section } = hub;
    const learner = headers['combined-test-learner'];
    const reviewer = headers['combined-test-teacher'];
    const outsider = headers['combined-test-unassigned-teacher'];
    const peer = headers['combined-test-peer'];
    const sectionQuery = '?section_id=' + section;
    const id = 'ISH-4404';
    const assignment = '/api/v1/assignments/' + id;
    const lab = 'lab_ish_partition_scheme';

    for (const [kind, contentId, source] of [
      ['lesson', 'w04', 'weeks/w04/lesson.md'],
      ['lab', lab, 'labs/' + lab + '/README.md'],
    ]) {
      const url = baseUrl + '/api/v1/mlv/waike/content?' +
        new URLSearchParams({ section_id: section, kind, id: contentId });
      assert.equal((await fetch(url)).status, 401);
      assert.equal((await fetch(url, { headers: outsider })).status, 403);
      const response = await fetch(url, { headers: learner });
      assert.equal(response.status, 200);
      const content = await response.json();
      assert.equal(content.source_commit, partitionPin.revision);
      assert.equal(content.assignment_id, id);
      assert.equal(content.markdown, readFileSync(join(partitionPin.curriculum, prefix, source), 'utf8'));
      assert.equal(content.week_instructor_resources, undefined);
      assert.equal(content.grades, null);
    }

    const definition = await hub.call(assignment + sectionQuery, learner);
    assert.equal(definition.status, 200);
    assert.equal(definition.body.source_commit, partitionPin.revision);
    assert.equal(definition.body.body_markdown,
      readFileSync(join(partitionPin.curriculum, prefix, 'assignments/a04.md'), 'utf8'));
    assert.match(definition.body.week_resources.lesson_markdown, /PT-01/);
    assert.match(definition.body.week_resources.practice_markdown, /--work-order ISH-4404/);
    assert.equal(definition.body.week_resources.quiz_items.length, 6);
    for (const item of definition.body.week_resources.quiz_items) {
      assert.equal(item.answer_index, undefined);
      assert.equal(item.explanation, undefined);
    }
    assert.equal(definition.body.week_instructor_resources, undefined);
    assert.equal((await hub.call(assignment + sectionQuery, outsider)).status, 403);
    const staff = await hub.call(assignment + sectionQuery, reviewer);
    assert.equal(staff.status, 200);
    assert.equal(staff.body.week_instructor_resources.answer_key.length, 6);
    assert.match(staff.body.week_instructor_resources.notes_markdown, /asset identity/);

    const draftUrl = assignment + '/draft';
    const text = 'Disposable work order: record the reported logical size and verify the donor inventory.';
    const draft = await hub.call(draftUrl, learner, 'PUT', { section_id: section, text_response: text });
    assert.equal(draft.status, 200);
    assert.equal(draft.body.revision, 1);
    assert.deepEqual((await hub.call(draftUrl + sectionQuery, learner)).body, draft.body);
    assert.equal((await hub.call(draftUrl + sectionQuery, peer)).body.text_response, '');

    const attempt = { section_id: section, idempotency_key: 'week4-partition-attempt', text_response: text };
    const submitted = await hub.call(assignment + '/submit', learner, 'POST', attempt);
    assert.equal(submitted.status, 200);
    assert.equal(submitted.body.grade, null);
    assert.equal(submitted.body.assignment_version, definition.body.current_version);
    assert.ok(submitted.body.receipt);
    const retried = await hub.call(assignment + '/submit', learner, 'POST', attempt);
    assert.equal(retried.status, 200);
    assert.deepEqual(retried.body.receipt, submitted.body.receipt);
    const submission = '/api/v1/submissions/' + submitted.body.submission_id;
    assert.equal((await hub.call(submission, peer)).status, 403);

    const gradeUrl = '/api/v1/instructor/submissions/' + submitted.body.submission_id + '/grade';
    const feedback = 'Disposable review: separate addressable capacity from boot requirements.';
    const grading = {
      criterion_scores: definition.body.rubric.criteria.map(({ criterion_id }) => ({
        criterion_id, points: 0, comment: 'Software integration check only.',
      })),
      feedback_body: feedback, return_to_learner: true,
    };
    for (const actor of [learner, outsider]) assert.equal((await hub.call(gradeUrl, actor, 'POST', grading)).status, 403);
    assert.equal((await hub.call(gradeUrl, reviewer, 'POST', grading)).status, 200);
    const reviewed = await hub.call(submission, learner);
    assert.equal(reviewed.status, 200);
    assert.equal(reviewed.body.feedback[0].body, feedback);
    assert.deepEqual(reviewed.body.receipt, submitted.body.receipt);

    const issued = await hub.call('/api/v1/assignments/ISH-4909/refurb-case' + sectionQuery, learner);
    assert.equal(issued.status, 200);
    const assist = await hub.call('/api/v1/ai/learner/assist', learner, 'POST', {
      section_id: 'refurb-alternate-test', assessment_id: id, capability: 'hint', query: 'Disposable fixture.',
    });
    assert.equal(assist.status, 403);
    assert.equal(assist.body.detail, 'NO_AI_ASSESSMENT_SESSION_ACTIVE');
    assert.deepEqual(await hub.send({ kind: 'probe_repin', pin: displayPin.revision, source: displayPin.curriculum }), {
      unchanged_package: 'REFURB_SECTION_BINDING_REQUIRED', rebound_package: 'REFURB_CURRICULUM_BINDING_CONFLICT',
    });

    await hub.stop();
    hub = null;
    hub = await openHub(partitionPin, 'resume', database);
    assert.deepEqual(await hub.call(submission, learner), reviewed);
    assert.equal((await hub.call(draftUrl + sectionQuery, learner)).body.text_response, text);
  } finally {
    if (hub) await hub.stop();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    rmSync(scratch, { recursive: true, force: true });
  }
});

const dcoPin = {
  platform: process.env.WAIKE_DCO_TEST_PLATFORM,
  curriculum: process.env.WAIKE_DCO_TEST_WEEK4_CURRICULUM,
  revision: WAIKE_PARTITION_CURRICULUM_PIN,
  dco: process.env.WAIKE_DCO_TEST_CURRICULUM,
};

it('opens the exact Digital Confidence course through Campus without repinning the retained cohort', {
  skip: !python || !dcoPin.platform || !dcoPin.curriculum || !dcoPin.dco, timeout: 30000,
}, async () => {
  waikeSourceBinding(dcoPin.platform, WAIKE_DCO_CURRICULUM_PIN);
  waikeSourceBinding(dcoPin.platform, WAIKE_PARTITION_CURRICULUM_PIN);
  assert.throws(() => waikeSourceBinding(dcoPin.platform), /pin mismatch/);
  const scratch = mkdtempSync(join(tmpdir(), 'mlv-waike-compat-'));
  const host = {};
  const { server, baseUrl } = await startLocalMlvLearningServer(host, { port: 0 });
  let hub;
  try {
    hub = await openHub(dcoPin, 'dco', join(scratch, 'dco.sqlite'));
    attachCampus(host, hub, dcoPin);
    const { dco_section: section, headers, section: retained } = hub;
    const learner = headers['combined-test-learner'];
    const peer = headers['combined-test-peer'];
    const teacher = headers['combined-test-teacher'];
    const unassigned = headers['combined-test-unassigned-teacher'];
    const query = '?' + new URLSearchParams({ section_id: section });
    const read = async (kind, id, headers, sectionId = section) => {
      const params = new URLSearchParams({ section_id: sectionId, kind, id });
      const res = await fetch(baseUrl + '/api/v1/mlv/waike/content?' + params, { headers });
      return { status: res.status, body: await res.json() };
    };
    const enrollment = await hub.call('/api/v1/learner/home', learner);
    assert.equal(preferredWaikeSection(enrollment.body, 'DIGITAL_CONFIDENCE'), section);
    assert.equal(preferredWaikeSection((await hub.call('/api/v1/learner/home', peer)).body, 'DIGITAL_CONFIDENCE'), '');
    assert.equal((await read('catalog', '', {})).status, 401);
    assert.equal((await read('catalog', '', peer)).status, 403);
    assert.equal((await read('catalog', '', unassigned)).status, 403);
    const catalog = await read('catalog', '', learner);
    assert.equal(catalog.status, 200, JSON.stringify(catalog.body));
    assert.equal(catalog.body.source_commit, WAIKE_DCO_CURRICULUM_PIN);
    assert.deepEqual(catalog.body.lesson_ids, ['w07']);
    assert.deepEqual(catalog.body.lab_ids, ['lab_dco_attachment_fit']);
    assert.deepEqual(catalog.body.assignments.map(({ assignment_id }) => assignment_id), ['DCO-3707']);
    assert.equal((await read('lesson', 'w06', learner)).status, 404);
    assert.equal((await read('lesson', 'w08', learner)).status, 404);
    const lesson = await read('lesson', 'w07', learner);
    const lab = await read('lab', 'lab_dco_attachment_fit', learner);
    assert.equal(lesson.status, 200);
    assert.equal(lab.status, 200);
    const dcoPrefix = join(dcoPin.dco, 'curriculum/digital_rc/DIGITAL_CONFIDENCE');
    assert.equal(lesson.body.markdown, readFileSync(join(dcoPrefix, 'weeks/w07/lesson.md'), 'utf8'));
    assert.equal(lab.body.markdown, readFileSync(join(dcoPrefix, 'labs/lab_dco_attachment_fit/README.md'), 'utf8'));
    assert.equal(lesson.body.week_instructor_resources, undefined);
    assert.equal(lesson.body.lesson_completed, null);
    assert.equal(lesson.body.assessment_policy_checked, true);
    assert.equal(lab.body.assessment_policy_checked, true);
    const assignment = '/api/v1/assignments/DCO-3707';
    const card = await hub.call(assignment + query, learner);
    assert.equal(card.status, 200);
    assert.equal(card.body.week_instructor_resources, undefined);
    assert.ok(card.body.week_resources.practice_markdown.includes('DCO-3707'));
    assert.equal(card.body.week_resources.quiz_items.length, 6);
    assert.equal((await hub.call(assignment + query, teacher)).body.week_instructor_resources.answer_key.length, 6);
    assert.equal((await hub.call(assignment + query, peer)).status, 403);
    const draft = 'Disposable Campus attachment-work-order notes.';
    const draftPath = assignment + '/draft';
    const saved = await hub.call(draftPath, learner, 'PUT', { section_id: section, text_response: draft });
    assert.equal(saved.status, 200);
    assert.equal((await hub.call(draftPath + query, learner)).body.text_response, draft);
    const attempt = { section_id: section, idempotency_key: 'campus-dco-fixture', text_response: draft };
    const published = await hub.call(assignment + '/submit', learner, 'POST', attempt);
    assert.equal(published.status, 200);
    assert.equal(published.body.grade, null);
    assert.equal(published.body.assignment_version, 1);
    assert.deepEqual((await hub.call(assignment + '/submit', learner, 'POST', attempt)).body.receipt, published.body.receipt);
    const submission = '/api/v1/submissions/' + published.body.submission_id;
    assert.equal((await hub.call(submission, peer)).status, 403);
    const review = '/api/v1/instructor/submissions/' + published.body.submission_id + '/grade';
    const feedback = {
      criterion_scores: card.body.rubric.criteria.map(({ criterion_id }) => ({ criterion_id, points: 0 })),
      feedback_body: 'Disposable review: record who can open a forwarded link.',
      return_to_learner: true,
    };
    assert.equal((await hub.call(review, unassigned, 'POST', feedback)).status, 403);
    assert.equal((await hub.call(review, teacher, 'POST', feedback)).status, 200);
    assert.equal((await hub.call(submission, learner)).body.feedback[0].body, feedback.feedback_body);
    const retainedLesson = await read('lesson', 'w04', learner, retained);
    assert.equal(retainedLesson.status, 200);
    assert.equal(retainedLesson.body.source_commit, WAIKE_PARTITION_CURRICULUM_PIN);
    assert.equal(retainedLesson.body.assignment_id, 'ISH-4404');
    assert.equal((await hub.call('/api/v1/assignments/ISH-4909/refurb-case?section_id=' + retained, learner)).status, 200);
    const blocked = await hub.call('/api/v1/ai/learner/assist', learner, 'POST', {
      section_id: section, assessment_id: 'DCO-3707', query: 'fixture', capability: 'hint',
    });
    assert.equal(blocked.body.detail, 'NO_AI_ASSESSMENT_SESSION_ACTIVE');
    assert.equal(blocked.status, 403);
  } finally {
    if (hub) await hub.stop();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    rmSync(scratch, { recursive: true, force: true });
  }
});

const restorePin = {
  ...dcoPin,
  platform: process.env.WAIKE_DCO_RESTORE_TEST_PLATFORM,
  restore: process.env.WAIKE_DCO_RESTORE_TEST_CURRICULUM,
  educator: process.env.WAIKE_DCO_RESTORE_TEST_EDUCATOR,
};

it('serves both enrolled Digital Confidence cohorts in Gary and retains human review on the Week 8 restore', {
  skip: ![python, restorePin.platform, restorePin.curriculum, restorePin.dco, restorePin.restore, restorePin.educator].every(Boolean),
  timeout: 30000,
}, async () => {
  for (const pin of [WAIKE_PARTITION_CURRICULUM_PIN, WAIKE_DCO_CURRICULUM_PIN, WAIKE_DCO_RESTORE_CURRICULUM_PIN]) {
    assert.equal(waikeSourceBinding(restorePin.platform, pin).root, restorePin.platform);
  }
  assert.throws(() => waikeSourceBinding(restorePin.platform), /pin mismatch/);
  if (dcoPin.platform) assert.throws(() => waikeSourceBinding(dcoPin.platform, WAIKE_DCO_RESTORE_CURRICULUM_PIN), /pin mismatch/);
  const scratch = mkdtempSync(join(tmpdir(), 'mlv-waike-compat-'));
  const host = {};
  const { server, baseUrl } = await startLocalMlvLearningServer(host, { port: 0 });
  let hub;
  try {
    hub = await openHub(restorePin, 'dco-restore', join(scratch, 'restore.sqlite'));
    attachCampus(host, hub, restorePin);
    const login = await hub.call('/api/v1/auth/login', {}, 'POST', {
      username: 'combined-test-learner', password: 'Disposable-only-restore-38', site_id: 'combined-test-site',
    });
    assert.equal(login.status, 200);
    const learner = { Authorization: 'Bearer ' + login.body.token };
    const teacher = hub.headers['combined-test-teacher'];
    const peer = hub.headers['combined-test-peer'];
    const unassigned = hub.headers['combined-test-unassigned-teacher'];
    const week7 = hub.dco_section;
    const week8 = hub.dco_restore_section;
    async function read(section, kind, id, headers) {
      const params = new URLSearchParams({ section_id: section, kind, id });
      const response = await fetch(baseUrl + '/api/v1/mlv/waike/content?' + params, { headers });
      return { status: response.status, body: await response.json() };
    }

    const enrolled = await hub.call('/api/v1/learner/home', learner);
    assert.equal(enrolled.status, 200);
    const dcoEnrollments = enrolled.body.filter(row => row.package?.module_id === 'DIGITAL_CONFIDENCE');
    assert.deepEqual(new Set(dcoEnrollments.map(row => row.section_id)), new Set([week7, week8]));
    assert.deepEqual(new Set(dcoEnrollments.map(row => row.code)), new Set(['DCO-W07', 'DCO-W08']));
    assert.equal((await read(week8, 'catalog', '', {})).status, 401);
    assert.equal((await read(week8, 'catalog', '', peer)).status, 403);
    assert.equal((await read(week8, 'catalog', '', unassigned)).status, 403);
    const earlier = await read(week7, 'catalog', '', learner);
    const restore = await read(week8, 'catalog', '', learner);
    assert.equal(earlier.status, 200, JSON.stringify(earlier.body));
    assert.equal(restore.status, 200, JSON.stringify(restore.body));
    assert.deepEqual(earlier.body.lesson_ids, ['w07']);
    assert.deepEqual(restore.body.lesson_ids, ['w08']);
    assert.deepEqual(restore.body.assignment_ids, ['a08']);
    assert.deepEqual(restore.body.lab_ids, ['lab_dco_backup_321']);
    assert.equal(restore.body.assignments[0].assignment_id, 'DCO-3808');
    assert.equal(restore.body.source_commit, WAIKE_DCO_RESTORE_CURRICULUM_PIN);
    assert.equal((await read(week7, 'lesson', 'w08', learner)).status, 404);
    assert.equal((await read(week8, 'lesson', 'w07', learner)).status, 404);

    const source = join(restorePin.restore, 'curriculum/digital_rc/DIGITAL_CONFIDENCE');
    for (const [kind, id, path] of [['lesson', 'w08', 'weeks/w08/lesson.md'],
      ['lab', 'lab_dco_backup_321', 'labs/lab_dco_backup_321/README.md']]) {
      const response = await read(week8, kind, id, learner);
      assert.equal(response.status, 200, JSON.stringify(response.body));
      assert.equal(response.body.markdown, readFileSync(join(source, path), 'utf8'));
      assert.equal(response.body.assessment_policy_checked, true);
      assert.equal(response.body.week_instructor_resources, undefined);
    }

    const packet = {
      copies: ['working-ssd', 'external-drive', 'offsite-versioned'],
      restores: {
        'BK-01': { decision: 'hold', reason: 'stale_revision' },
        'BK-02': { decision: 'restore_copy', reason: 'version_and_digest_match' },
        'BK-03': { decision: 'hold', reason: 'digest_mismatch' },
        'BK-04': { decision: 'hold', reason: 'missing_snapshot' },
      },
      restore_to: 'test_folder', overwrite_original: false, recovered_text: 'Library Story Hour begins at 14:00.',
    };
    const packetPath = join(scratch, 'restore.json');
    writeFileSync(packetPath, JSON.stringify(packet));
    const lab = spawnSync(python, [
      '-B', join(restorePin.restore, 'scripts/run_course_labs.py'),
      '--lab', 'lab_dco_backup_321', '--work-order', 'DCO-3808', '--submission', packetPath,
    ], { cwd: scratch, env: { ...process.env, PYTHONPATH: join(restorePin.restore, 'src') }, encoding: 'utf8', timeout: 10000 });
    assert.equal(lab.status, 0, lab.stdout + lab.stderr);

    const assignment = '/api/v1/assignments/DCO-3808';
    const params = '?' + new URLSearchParams({ section_id: week8 });
    const valid = await hub.call(assignment + params, learner);
    assert.equal(valid.status, 200);
    const card = valid.body;
    assert.equal(card.current_version, 1);
    assert.equal(card.week_resources.quiz_items.length, 6);
    assert.equal(card.week_instructor_resources, undefined);
    assert.equal((await hub.call(assignment + params, teacher)).body.week_instructor_resources.answer_key.length, 6);
    assert.equal((await hub.call(assignment + params, peer)).status, 403);
    assert.equal((await hub.call(assignment + '?section_id=' + week7, teacher)).status, 409);

    const draft = { section_id: week8, text_response: JSON.stringify(packet) };
    assert.equal((await hub.call(assignment + '/draft', learner, 'PUT', draft)).status, 200);
    assert.equal((await hub.call(assignment + '/draft' + params, learner)).body.text_response, draft.text_response);
    const attempt = { ...draft, idempotency_key: 'gary-restore-e2e' };
    const sent = await hub.call(assignment + '/submit', learner, 'POST', attempt);
    assert.equal(sent.status, 200);
    assert.equal(sent.body.assignment_version, 1);
    assert.equal(sent.body.grade, null);
    assert.deepEqual((await hub.call(assignment + '/submit', learner, 'POST', attempt)).body.receipt, sent.body.receipt);

    const review = '/api/v1/instructor/submissions/' + sent.body.submission_id;
    const draftRoute = review + '/feedback-draft';
    assert.equal((await hub.call(draftRoute, learner)).status, 403);
    assert.equal((await hub.call(draftRoute, unassigned)).status, 403);
    const analysis = await hub.call(draftRoute, teacher);
    assert.equal(analysis.status, 200);
    const criterion = analysis.body.criteria[0];
    const suggestion = await hub.call(draftRoute, teacher, 'POST', {
      revision: 0, observations: { [criterion.criterion_id]: 'needs_revision' },
    });
    assert.equal(suggestion.status, 200, JSON.stringify(suggestion.body));
    assert.ok(suggestion.body.draft.body.includes(criterion.description));
    assert.equal(await hub.send({ kind: 'provider_calls' }), 1);
    const edited = 'Disposable instructor review: separate permissions, versions and observed digests.';
    assert.equal((await hub.call(draftRoute, teacher, 'PUT', { revision: 1, action: 'approve', body: edited })).body.draft.status, 'approved');
    const submission = '/api/v1/submissions/' + sent.body.submission_id;
    const before = await hub.call(submission, learner);
    assert.equal(before.body.grade, null);
    assert.deepEqual(before.body.feedback, []);
    const grading = await hub.call(review + '/grade', teacher, 'POST', {
      criterion_scores: card.rubric.criteria.map(row => ({ criterion_id: row.criterion_id, points: 0 })),
      feedback_body: edited, return_to_learner: true,
    });
    assert.equal(grading.status, 200);
    assert.equal((await hub.call(submission, learner)).body.feedback[0].body, edited);
    assert.equal((await hub.call(submission, peer)).status, 403);

    assert.equal((await read(hub.section, 'lesson', 'w04', learner)).status, 200);
    assert.equal((await hub.call('/api/v1/assignments/ISH-4909/refurb-case?section_id=' + hub.section, learner)).status, 200);
    const hold = await hub.call('/api/v1/ai/learner/assist', learner, 'POST', {
      section_id: week8, assessment_id: 'DCO-3808', capability: 'hint', query: 'disposable test',
    });
    assert.equal(hold.body.detail, 'NO_AI_ASSESSMENT_SESSION_ACTIVE');
    assert.equal((await hub.call(draftRoute, teacher)).body.detail, 'NO_AI_ASSESSMENT_SESSION_ACTIVE');
    assert.equal(await hub.send({ kind: 'provider_calls' }), 1);
  } finally {
    if (hub) await hub.stop();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    rmSync(scratch, { recursive: true, force: true });
  }
});
