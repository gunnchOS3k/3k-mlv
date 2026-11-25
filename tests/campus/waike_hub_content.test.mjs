import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { describe, it } from 'node:test';
import { createWaikeHubContent, WAIKE_HUB_CONTENT_COMMIT } from '../../packages/shared/src/campus/waikeHubContent.js';

import { startLocalMlvLearningServer } from '../../packages/shared/src/campus/localMlvLearningServer.js';
import { WAIKE_IMAGING_CURRICULUM_PIN, waikeSourceBinding } from '../../packages/shared/src/campus/waikeSourceBinding.js';

const root = process.env.WAIKE_HUB_CONTENT_TEST_ROOT
  ?? '/Users/gunnchos/.codex/worktrees/waike-refurb-curriculum/waike-ops-isolate-20261101';
const sourcePresent = existsSync(join(root, 'curriculum/digital_rc/IT_SUPPORT_HARDWARE/course.json'));
const sectionId = 'owned-refurb-section';
const courseId = 'IT_SUPPORT_HARDWARE';
const packageId = 'owned-refurb-package';
const authorization = 'Bearer disposable-adapter-test-token';
const prefix = 'curriculum/digital_rc/' + courseId;

function rig(overrides = {}) {
  const actor = { user_id: 'verified-learner', site_id: 'owned-site', roles: ['learner'] };
  const section = { section_id: sectionId, site_id: actor.site_id, package_id: packageId,
    published: 1, title: 'A title is not a curriculum binding', instructors: [], graders: [],
    package: { package_id: packageId, module_id: courseId, source_commit: WAIKE_HUB_CONTENT_COMMIT } };
  const control = { actor, section, listed: true, outage: false, assignmentOverride: {}, calls: [] };
  const fetchImpl = async (url, options) => {
    const request = new URL(url);
    control.calls.push({ path: request.pathname, query: request.search, method: options.method,
      auth: options.headers.Authorization });
    if (control.outage) throw new Error('deliberate local outage');
    let body;
    if (request.pathname === '/api/v1/auth/me') body = control.actor;
    else if (request.pathname === '/api/v1/sections') body = control.listed ? [control.section] : [];
    else if (request.pathname === '/api/v1/sections/' + sectionId) body = control.section;
    else if (request.pathname.startsWith('/api/v1/assignments/')) {
      const id = request.pathname.split('/').at(-1);
      const week = Number(id.slice(-2));
      body = { assignment_id: id, module_id: courseId, source_commit: WAIKE_HUB_CONTENT_COMMIT,
        source_path: prefix + '/assignments/a' + String(week).padStart(2, '0') + '.md',
        week, no_ai_required: true, ...control.assignmentOverride };
    } else return new Response('{}', { status: 404 });
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const adapter = createWaikeHubContent({
    hubUrl: 'http://127.0.0.1:3929', curriculumRoot: root, curriculumCommit: WAIKE_HUB_CONTENT_COMMIT,
    sectionBindings: { [sectionId]: { packageId, catalogTrackId: courseId, courseId } },
    fetchImpl, ...overrides,
  });
  const request = (extra = {}) => adapter.handle({ authorization, sectionId, kind: 'catalog', ...extra });
  return { adapter, control, request };
}

describe('real Hub-authorized pinned curriculum content', { skip: !sourcePresent }, () => {
  it('returns the actual Refurb catalog while leaving assessment and completion records unclaimed', async () => {
    const { request, control } = rig();
    const { status, body } = await request({ learnerId: 'caller-chosen-victim' });
    assert.equal(status, 200);
    assert.equal(body.hub_actor.user_id, 'verified-learner');
    assert.equal(body.source_commit, WAIKE_HUB_CONTENT_COMMIT);
    assert.equal(body.waike_source_tip, WAIKE_HUB_CONTENT_COMMIT);
    assert.equal(body.hub_endpoint_called, true);
    assert.equal(body.live_endpoint_called, false);
    assert.equal(body.public_live_service_accepted, false);
    assert.equal(body.lessons.length, 10);
    assert.equal(body.assignments.length, 10);
    assert.equal(body.labs.length, 10);
    assert.deepEqual(body.lessons.filter((row) => row.no_ai_required).map((row) => row.week), [3, 9]);
    assert.equal(body.assignments.find((row) => row.id === 'a05').assignment_id, 'ISH-4505');
    assert.equal(body.grades, null);
    assert.equal(body.progress_pct, null);
    assert.equal(body.lesson_completed, null);
    assert.equal(body.full_18_accepted, false);
    assert.deepEqual(control.calls.map((call) => call.path).sort(), [
      '/api/v1/auth/me', '/api/v1/sections', '/api/v1/sections/' + sectionId,
    ].sort());
    assert.ok(control.calls.every((call) => call.method === 'GET' && call.auth === authorization));
    assert.equal(JSON.stringify(body).includes(authorization), false);
  });

  it('returns exact source markdown, path and SHA-256 rather than placeholder lesson content', async () => {
    const { request } = rig();
    const { status, body } = await request({ kind: 'lesson', id: 'w01' });
    const path = prefix + '/weeks/w01/lesson.md';
    const bytes = readFileSync(join(root, path));
    assert.equal(status, 200);
    assert.equal(body.id, 'w01');
    assert.equal(body.path, path);
    assert.equal(body.source_path, path);
    assert.equal(body.markdown, bytes.toString('utf8'));
    assert.equal(body.sha256, createHash('sha256').update(bytes).digest('hex'));
    assert.equal(body.package_id, packageId);
    assert.equal(body.assessment_policy_checked, false);
  });

  it('rechecks authentication and current enrollment on every request', async () => {
    const { request, control } = rig();
    assert.equal((await request()).status, 200);
    control.listed = false;
    const result = await request();
    assert.equal(result.status, 403);
    assert.equal(result.body.markdown, undefined);
    assert.equal(control.calls.filter((call) => call.path === '/api/v1/auth/me').length, 2);
    assert.equal(control.calls.filter((call) => call.path === '/api/v1/sections').length, 2);
  });

  it('requires assigned staff membership rather than a caller role or matching title', async () => {
    const { request, control } = rig();
    control.actor.roles = ['instructor'];
    assert.equal((await request()).status, 403);
    control.section.instructors = [control.actor.user_id];
    assert.equal((await request()).status, 200);
    control.actor.roles = ['guardian'];
    assert.equal((await request()).status, 403);
  });

  it('fails closed when the Hub is unavailable and returns no source body', async () => {
    const { request, control } = rig();
    control.outage = true;
    const result = await request({ kind: 'lesson', id: 'w01' });
    assert.equal(result.status, 503);
    assert.equal(result.body.reason, 'hub_unavailable');
    assert.equal(result.body.markdown, undefined);
  });

  it('requires a real bearer header and never substitutes a typed learner identifier', async () => {
    const { adapter, control } = rig();
    const result = await adapter.handle({ sectionId, learnerId: 'verified-learner' });
    assert.equal(result.status, 401);
    assert.equal(control.calls.length, 0);
  });

  it('rejects section, package, source and site mismatches', async () => {
    for (const mutation of [
      (s) => { s.package_id = 'another-package'; },
      (s) => { s.package.source_commit = 'f'.repeat(40); },
      (s) => { s.package.module_id = 'GENERAL_IT'; },
      (s) => { s.published = 0; },
      (s) => { s.site_id = 'another-site'; },
    ]) {
      const { request, control } = rig();
      mutation(control.section);
      const result = await request({ kind: 'lesson', id: 'w01' });
      assert.ok(result.status === 403 || result.status === 409);
      assert.equal(result.body.markdown, undefined);
    }
  });

  it('rejects title-based GENERAL_IT substitution and an unapproved source pin', async () => {
    const mapping = { [sectionId]: { packageId, catalogTrackId: courseId, courseId: 'GENERAL_IT' } };
    const alias = await rig({ sectionBindings: mapping }).request();
    assert.equal(alias.status, 503);
    assert.ok(['course_binding_invalid', 'curriculum_source_unavailable'].includes(alias.body.reason));
    assert.equal(alias.body.markdown, undefined);
    const pin = await rig({ curriculumCommit: 'f'.repeat(40) }).request();
    assert.notEqual(pin.status, 200);
    assert.equal(pin.body.markdown, undefined);
  });

  it('rejects traversal, unknown IDs and unsupported content kinds', async () => {
    for (const id of ['../instructor/answer_keys', 'w01/../../secrets', '%2e%2e', '/etc/passwd']) {
      const result = await rig().request({ kind: 'lesson', id });
      assert.equal(result.status, 400);
      assert.equal(result.body.markdown, undefined);
    }
    assert.equal((await rig().request({ kind: 'lesson', id: 'w99' })).status, 404);
    assert.equal((await rig().request({ kind: 'assignment', id: 'a05' })).status, 400);
  });

  it('checks the canonical protected Hub assignment before returning a NO_AI lab or lesson body', async () => {
    for (const input of [{ kind: 'lab', id: 'lab_ish_sanitize_decision', expected: 'ISH-4909' },
      { kind: 'lesson', id: 'w03', expected: 'ISH-4303' }]) {
      const { request, control } = rig();
      const result = await request(input);
      assert.equal(result.status, 200);
      assert.equal(result.body.no_ai_required, true);
      assert.equal(result.body.assessment_policy_checked, true);
      assert.equal(result.body.assignment_id, input.expected);
      const call = control.calls.find((row) => row.path === '/api/v1/assignments/' + input.expected);
      assert.ok(call);
      assert.equal(new URLSearchParams(call.query).get('section_id'), sectionId);
    }
  });

  it('does not return a NO_AI body when canonical policy or source binding is missing', async () => {
    for (const assignmentOverride of [{ no_ai_required: false }, { source_commit: 'f'.repeat(40) },
      { source_path: 'unrelated/path.md' }, { assignment_id: 'ISH-4101' }]) {
      const { request, control } = rig();
      control.assignmentOverride = assignmentOverride;
      const result = await request({ kind: 'lab', id: 'lab_ish_sanitize_decision' });
      assert.equal(result.status, 409);
      assert.equal(result.body.reason, 'open_authoritative_assignment');
      assert.equal(result.body.assignment_id, 'ISH-4909');
      assert.equal(result.body.markdown, undefined);
    }
  });
});



const imagingRoot = process.env.WAIKE_IMAGING_TEST_CURRICULUM;
const imagingBridge = process.env.WAIKE_IMAGING_TEST_BRIDGE;
const imagingPython = process.env.WAIKE_IMAGING_TEST_PYTHON;

it('serves exact Week 8 content through Campus with the real Hub and rejects source and staff mismatches',
  { skip: !imagingRoot || !imagingBridge || !imagingPython, timeout: 20000 }, async () => {
    const bridge = spawn(imagingPython, ['-B', imagingBridge], {
      cwd: dirname(imagingBridge),
      stdio: ['pipe', 'pipe', 'inherit'],
      env: { PATH: process.env.PATH, TMPDIR: process.env.TMPDIR, WAIKE_ENV: 'test',
        PYTHONPATH: [dirname(dirname(imagingBridge)), join(imagingRoot, 'src')].join(delimiter),
        WAIKE_REFURB_TEST_SOURCE_ROOT: imagingRoot,
        WAIKE_REFURB_TEST_SOURCE_COMMIT: WAIKE_IMAGING_CURRICULUM_PIN },
    });
    const ended = once(bridge, 'exit');
    const wire = createInterface({ input: bridge.stdout });
    const messages = wire[Symbol.asyncIterator]();
    let exchange = 0;
    let server;
    try {
      const ready = JSON.parse((await messages.next()).value);
      assert.equal(ready.ready, true);
      const learner = ready.headers[ready.learner];
      const teacher = ready.headers[ready.teacher];
      const outsider = ready.headers['combined-test-unassigned-teacher'];

      async function callHub(path, headers) {
        const id = ++exchange;
        bridge.stdin.write(JSON.stringify({ id, kind: 'request', method: 'GET', path, headers }) + '\n');
        const msg = JSON.parse((await messages.next()).value);
        assert.equal(msg.id, id);
        assert.equal(msg.error, undefined);
        return new Response(msg.result.body, { status: msg.result.status });
      }

      const section = await (await callHub('/api/v1/sections/' + ready.section, learner)).json();
      assert.equal(section.package.module_id, courseId);
      assert.equal(section.package.source_commit, WAIKE_IMAGING_CURRICULUM_PIN);
      const binding = { packageId: section.package_id, catalogTrackId: courseId, courseId };
      function createAdapter(curriculumCommit) {
        return createWaikeHubContent({ hubUrl: 'http://127.0.0.1', curriculumRoot: imagingRoot, curriculumCommit,
          sectionBindings: { [ready.section]: binding },
          fetchImpl: (url, { headers }) => {
            const parsed = new URL(url);
            return callHub(parsed.pathname + parsed.search, headers);
          },
        });
      }
      const host = { waikeHubContent: createAdapter(WAIKE_IMAGING_CURRICULUM_PIN) };
      const session = await startLocalMlvLearningServer(host, { port: 0 });
      server = session.server;
      function campus(kind, id, headers = learner) {
        const query = new URLSearchParams({ section_id: ready.section, kind, id });
        return fetch(session.baseUrl + '/api/v1/mlv/waike/content?' + query, { headers });
      }

      const catalog = await campus('catalog', '');
      assert.equal(catalog.status, 200);
      assert.equal(catalog.headers.get('cache-control'), 'no-store');
      const rows = await catalog.json();
      assert.equal(rows.source_commit, WAIKE_IMAGING_CURRICULUM_PIN);
      assert.equal(rows.hub_actor.user_id, ready.learner);
      assert.equal(rows.assignments.find((x) => x.week === 8).assignment_id, 'ISH-4808');
      assert.equal(rows.labs.find((x) => x.week === 8).lab_id, 'lab_ish_imaging_time');
      assert.equal(rows.grades, null);
      assert.equal(rows.full_18_accepted, false);
      for (const [kind, id, path] of [
        ['lesson', 'w08', prefix + '/weeks/w08/lesson.md'],
        ['lab', 'lab_ish_imaging_time', prefix + '/labs/lab_ish_imaging_time/README.md'],
      ]) {
        const response = await campus(kind, id);
        assert.equal(response.status, 200);
        const content = await response.json();
        const bytes = readFileSync(join(imagingRoot, path));
        assert.equal(content.source_path, path);
        assert.equal(content.markdown, bytes.toString('utf8'));
        assert.equal(content.sha256, createHash('sha256').update(bytes).digest('hex'));
        assert.equal(content.week_instructor_resources, undefined);
      }

      assert.equal((await campus('lesson', 'w08', teacher)).status, 200);
      const denied = await campus('lesson', 'w08', outsider);
      assert.equal(denied.status, 403);
      assert.equal((await denied.json()).markdown, undefined);
      const noIdentity = await campus('lesson', 'w08', {});
      assert.equal(noIdentity.status, 401);
      const assignment = '/api/v1/assignments/ISH-4808?section_id=' + ready.section;
      const learnerAssignment = await (await callHub(assignment, learner)).json();
      const teacherAssignment = await (await callHub(assignment, teacher)).json();
      assert.equal(learnerAssignment.week_instructor_resources, undefined);
      assert.ok(teacherAssignment.week_instructor_resources);
      const protectedPath = await campus('lesson', '../instructor/answer_keys');
      assert.equal(protectedPath.status, 400);

      host.waikeHubContent = createAdapter(WAIKE_HUB_CONTENT_COMMIT);
      const mismatched = await campus('lesson', 'w08');
      assert.equal(mismatched.status, 409);
      assert.equal((await mismatched.json()).reason, 'section_source_binding_mismatch');
    } finally {
      if (server) {
        server.closeAllConnections();
        await new Promise((resolve) => server.close(resolve));
      }
      wire.close();
      bridge.stdin.end(JSON.stringify({ kind: 'stop' }) + '\n');
      const [exitCode] = await ended;
      assert.equal(exitCode, 0);
    }
  });


const legacyPlatformRoot = process.env.WAIKE_LEGACY_TEST_PLATFORM;
const imagingPlatformRoot = process.env.WAIKE_IMAGING_TEST_PLATFORM;

it('keeps the legacy platform default and requires the exact opt-in imaging pair',
  { skip: !legacyPlatformRoot || !imagingPlatformRoot }, () => {
    const legacy = waikeSourceBinding(legacyPlatformRoot);
    const imaging = waikeSourceBinding(imagingPlatformRoot, WAIKE_IMAGING_CURRICULUM_PIN);
    for (const binding of [legacy, imaging]) {
      assert.ok(existsSync(binding.client));
      assert.ok(existsSync(binding.assessment));
      assert.ok(existsSync(binding.instructor));
    }
    assert.throws(() => waikeSourceBinding(imagingPlatformRoot), /pin mismatch/);
    assert.throws(() => waikeSourceBinding(legacyPlatformRoot, WAIKE_IMAGING_CURRICULUM_PIN), /pin mismatch/);
    assert.throws(() => waikeSourceBinding(imagingPlatformRoot, 'f'.repeat(40)), /pin mismatch/);
  });
