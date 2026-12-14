import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  LocalMlvLearningClient,
  createLocalMlvLearningHost,
  loadPathwayCrosswalk,
  startLocalMlvLearningServer,
} from '../../packages/shared/src/campus/index.js';

// Every crosswalk course, server-account enrollment, real server processes per
// phase. Disposable accounts and drafts only: no grades, no completion, no
// institutional enrollment.
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SERVER_PROCESS = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/local_mlv_server_process.mjs');
const storeDir = mkdtempSync(join(tmpdir(), 'mlv-catalog-gradebook-'));
const secret = randomBytes(32).toString('hex');
after(() => rmSync(storeDir, { recursive: true, force: true }));

const now = () => new Date().toISOString();
const ok = (result, label) => {
  assert.ok(result.ok, `${label}: ${result.body?.reason}`);
  return result.body;
};

async function withServerProcess(run) {
  const child = fork(SERVER_PROCESS, [], { execArgv: ['--max-old-space-size=160'] });
  const exited = once(child, 'exit');
  try {
    child.send({ repoRoot: REPO_ROOT, storeDir, secret });
    const [baseUrl] = await Promise.race([
      once(child, 'message'),
      exited.then(() => { throw new Error('server exited before binding'); }),
    ]);
    assert.equal(new URL(baseUrl).hostname, '127.0.0.1');
    return await run(new LocalMlvLearningClient(baseUrl), child.pid);
  } finally {
    if (child.connected) child.disconnect();
    const [code] = await exited;
    assert.equal(code, 0);
  }
}

it('every catalog course keeps drafts, submissions, feedback and revisions across server restarts', async () => {
  const setup = createLocalMlvLearningHost({
    repoRoot: REPO_ROOT,
    storeDir,
    identityMode: 'server-account',
    localSecret: secret,
    accessTokenVerifier: null,
  });
  const rows = loadPathwayCrosswalk(REPO_ROOT).rows;
  assert.equal(rows.length, 18);
  const learners = rows.map((row) => {
    const account = setup.provisionServerAccount({ role: 'learner', enrolledCatalogTrackId: row.catalog_track_id, now: now() });
    assert.ok(account.ok, account.reason);
    return { account, track: row.catalog_track_id, course: row.digital_rc_course_id, items: [] };
  });
  const instructor = setup.provisionServerAccount({
    role: 'instructor',
    authorizedLearnerIds: learners.map((learner) => learner.account.learner_id),
    now: now(),
  });
  const outsider = setup.provisionServerAccount({ role: 'instructor', authorizedLearnerIds: [], now: now() });
  const counts = {
    courses: 0, assignments: 0, bodies: 0, drafts: 0, emptyGradebooks: 0,
    recovered: 0, submitted: 0, unauthorizedFeedbackDenied: 0, feedback: 0, returned: 0,
    feedbackVisibleAfterRestart: 0, revised: 0, learnerGradebookRows: 0, instructorGradebookRows: 0,
    crossAccountDenied: 0, unauthorizedInstructorGradebookDenied: 0, staleSessionRejected: 0,
    staleEnrollmentDenied: 0, serverProcesses: 0,
  };
  const revisions = new Set();
  const signIn = async (client, account) => ok(
    await client.signIn({ accountId: account.account_id, accountSecret: account.account_secret, now: now() }),
    'sign in',
  ).token;
  let previousToken = null;
  const phase = (body) => withServerProcess(async (client) => {
    counts.serverProcesses += 1;
    if (previousToken) {
      assert.equal((await client.catalog(previousToken)).ok, false, 'token survived a restart');
      counts.staleSessionRejected += 1;
    }
    await body(client);
  });

  await phase(async (client) => {
    for (const [index, learner] of learners.entries()) {
      const token = await signIn(client, learner.account);
      previousToken = token;
      ok(await client.startTrack(token, { catalogTrackId: learner.track, now: now() }), 'start track');
      const catalog = ok(await client.catalog(token), 'catalog');
      assert.equal(catalog.digital_rc_course_id, learner.course);
      assert.equal(new Set(catalog.assignment_ids).size, 10, learner.course);
      counts.courses += 1;
      for (const assignmentId of catalog.assignment_ids) {
        const body = ok(await client.assignmentBody(token, assignmentId), 'body').assignment_body;
        assert.ok(typeof body === 'string' && body.length > 0, `${learner.course}/${assignmentId} body`);
        counts.bodies += 1;
        const draft = `Disposable practice ${index} ${assignmentId}`;
        ok(await client.startAssignment(token, { assignmentId, now: now() }), 'start assignment');
        ok(await client.saveDraft(token, { assignmentId, draft, now: now() }), 'draft');
        learner.items.push({ assignmentId, draft });
        counts.assignments += 1;
        counts.drafts += 1;
      }
      const book = ok(await client.trackGradebook(token), 'draft gradebook');
      assert.equal(book.catalog_track_id, learner.track);
      assert.equal(book.gradebook_rows.length, 0);
      counts.emptyGradebooks += 1;
    }
  });

  await phase(async (client) => {
    const teacher = await signIn(client, instructor);
    const outside = await signIn(client, outsider);
    for (const [index, learner] of learners.entries()) {
      const token = await signIn(client, learner.account);
      previousToken = token;
      for (const item of learner.items) {
        const restored = ok(await client.progress(token, item.assignmentId), 'restore').assignment_progress;
        assert.equal(restored.draft, item.draft);
        counts.recovered += 1;
        const submission = ok(await client.submit(token, { assignmentId: item.assignmentId, now: now() }), 'submit')
          .assignment_progress.submission;
        assert.equal(submission.text, item.draft);
        assert.ok(submission.revision_id && !revisions.has(submission.revision_id));
        revisions.add(submission.revision_id);
        item.first = submission.revision_id;
        counts.submitted += 1;
        const target = { targetLearnerId: learner.account.learner_id, assignmentId: item.assignmentId };
        item.note = `Review ${index} ${item.assignmentId}`;
        const denied = await client.instructorFeedback(outside, { ...target, feedback: item.note, now: now() });
        assert.equal(denied.body.reason, 'instructor_roster_denied');
        counts.unauthorizedFeedbackDenied += 1;
        ok(await client.instructorFeedback(teacher, { ...target, feedback: item.note, now: now() }), 'feedback');
        counts.feedback += 1;
        ok(await client.instructorReturn(teacher, { ...target, note: 'Revise the practice copy.', now: now() }), 'return');
        counts.returned += 1;
      }
    }
  });

  await phase(async (client) => {
    for (const learner of learners) {
      const token = await signIn(client, learner.account);
      previousToken = token;
      for (const item of learner.items) {
        const state = ok(await client.progress(token, item.assignmentId), 'restore after return');
        assert.equal(state.assignment_progress.submission.revision_id, item.first);
        assert.ok(JSON.stringify(state.instructor_feedback).includes(item.note), 'feedback lost on restart');
        counts.feedbackVisibleAfterRestart += 1;
        ok(await client.saveDraft(token, { assignmentId: item.assignmentId, draft: `${item.draft} revised`, now: now() }), 'revise');
        const updated = ok(await client.submit(token, { assignmentId: item.assignmentId, now: now() }), 'resubmit')
          .assignment_progress;
        assert.equal(updated.prior_submission.revision_id, item.first);
        assert.ok(updated.submission.revision_id && !revisions.has(updated.submission.revision_id));
        revisions.add(updated.submission.revision_id);
        item.second = updated.submission.revision_id;
        counts.revised += 1;
      }
    }
  });

  await phase(async (client) => {
    const teacher = await signIn(client, instructor);
    const outside = await signIn(client, outsider);
    for (const [index, learner] of learners.entries()) {
      const token = await signIn(client, learner.account);
      previousToken = token;
      const target = { targetLearnerId: learner.account.learner_id };
      for (const [reader, key] of [[token, 'learnerGradebookRows'], [teacher, 'instructorGradebookRows']]) {
        const book = ok(await client.trackGradebook(reader, reader === token ? {} : target), 'gradebook');
        assert.equal(book.digital_rc_course_id, learner.course);
        assert.equal(book.gradebook_rows.length, 10);
        assert.equal(book.grades, null);
        assert.equal(book.progress_pct, null);
        assert.equal(book.lesson_completed, null);
        for (const item of learner.items) {
          const row = book.gradebook_rows.find((entry) => entry.assignment_id === item.assignmentId);
          assert.equal(row.submission.text, `${item.draft} revised`);
          assert.equal(row.submission.revision_id, item.second);
          assert.equal(row.prior_submission.revision_id, item.first);
          assert.equal(row.assessment_score, null);
          assert.equal(row.instructor_assessment, null);
          counts[key] += 1;
        }
      }
      const neighbour = learners[(index + 1) % learners.length].account.learner_id;
      const crossed = await client.trackGradebook(token, { targetLearnerId: neighbour });
      assert.equal(crossed.ok, false);
      assert.equal(crossed.body.reason, 'instructor_role_required');
      counts.crossAccountDenied += 1;
      const outsideBook = await client.trackGradebook(outside, target);
      assert.equal(outsideBook.ok, false);
      assert.equal(outsideBook.body.reason, 'instructor_roster_denied');
      counts.unauthorizedInstructorGradebookDenied += 1;
    }
  });

  // The administrator moves learner 0's server enrollment to another track.
  const moved = setup.accounts.read(learners[0].account.account_id);
  moved.enrolled_catalog_track_id = learners[1].track;
  setup.accounts.write(moved);
  await phase(async (client) => {
    const teacher = await signIn(client, instructor);
    const stale = await signIn(client, learners[0].account);
    previousToken = stale;
    const own = await client.trackGradebook(stale);
    assert.equal(own.body.reason, 'track_enrollment_stale');
    counts.staleEnrollmentDenied += 1;
    const viewed = await client.trackGradebook(teacher, { targetLearnerId: learners[0].account.learner_id });
    assert.equal(viewed.body.reason, 'track_enrollment_stale');
    counts.staleEnrollmentDenied += 1;
    const unaffected = await signIn(client, learners[1].account);
    assert.equal(ok(await client.trackGradebook(unaffected), 'unaffected').gradebook_rows.length, 10);
  });

  // The crosswalk no longer maps learner 1's track to the stored course.
  const changed = structuredClone(loadPathwayCrosswalk(REPO_ROOT));
  const row = changed.rows.find((entry) => entry.catalog_track_id === learners[1].track);
  row.digital_rc_course_id = `${row.digital_rc_course_id}_RETIRED`;
  const remapped = createLocalMlvLearningHost({
    repoRoot: REPO_ROOT,
    storeDir,
    identityMode: 'server-account',
    localSecret: secret,
    accessTokenVerifier: null,
    crosswalk: changed,
  });
  const { baseUrl, server } = await startLocalMlvLearningServer(remapped, { port: 0 });
  try {
    const client = new LocalMlvLearningClient(baseUrl);
    const token = await signIn(client, learners[1].account);
    assert.equal((await client.trackGradebook(token)).body.reason, 'track_enrollment_stale');
    counts.staleEnrollmentDenied += 1;
  } finally {
    server.closeAllConnections?.();
    await new Promise((done) => server.close(done));
  }

  assert.equal(revisions.size, 360);
  assert.deepEqual(
    [counts.courses, counts.assignments, counts.drafts, counts.recovered, counts.submitted, counts.feedback, counts.revised],
    [18, 180, 180, 180, 180, 180, 180],
  );
  console.log(`CATALOG_GRADEBOOK_COUNTS ${JSON.stringify(counts)}`);
  if (process.env.MLV_CATALOG_GRADEBOOK_REPORT) {
    writeFileSync(process.env.MLV_CATALOG_GRADEBOOK_REPORT, JSON.stringify({ counts, uniqueRevisions: revisions.size }, null, 2));
  }
});
