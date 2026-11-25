import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { createInterface } from 'node:readline';
import { it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { startLocalMlvLearningServer } from '../../packages/shared/src/campus/localMlvLearningServer.js';
import { createWaikeHubContent } from '../../packages/shared/src/campus/waikeHubContent.js';
import {
  WAIKE_DISPLAY_LINK_CURRICULUM_PIN, WAIKE_IMAGING_CURRICULUM_PIN, WAIKE_UPS_CURRICULUM_PIN, waikeSourceBinding,
} from '../../packages/shared/src/campus/waikeSourceBinding.js';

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
    sectionBindings: { [hub.section]: { packageId: 'combined-test-package', catalogTrackId: track, courseId: track } },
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
