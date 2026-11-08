import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { createLocalMlvLearningHost } from '../../packages/shared/src/campus/localMlvLearningHost.js';
import { startLocalMlvLearningServer } from '../../packages/shared/src/campus/localMlvLearningServer.js';
import { LocalMlvLearningClient } from '../../packages/shared/src/campus/localMlvLearningClient.js';
import { suggestLocalLearningLearnerId } from '../../packages/shared/src/campus/localMlvLearningIdentity.js';

const NOW = '2026-11-08T01:40:00.000Z';

function hostAt(storeDir, identityMode) {
  return createLocalMlvLearningHost({
    storeDir,
    identityMode,
    localSecret: 'local-dev-only',
  });
}

async function enrolledSubmission(host, account) {
  const signed = host.signIn({
    accountId: account.account_id,
    accountSecret: account.account_secret,
    now: NOW,
  });
  assert.equal(signed.ok, true, signed.reason || 'sign-in');
  assert.equal(signed.production_ownership, true);
  assert.equal(signed.learner_id, account.learner_id);
  const token = signed.token;
  const track = host.startLearnerTrack(token, { catalogTrackId: account.enrolled_catalog_track_id, now: NOW });
  assert.equal(track.ok, true, track.reason || 'track');
  assert.equal(host.startAssignment(token, { assignmentId: 'a01', now: NOW }).ok, true);
  const submitted = host.submitAssignment(token, {
    assignmentId: 'a01',
    draft: 'Account-bound ground node note.',
    now: NOW,
  });
  assert.equal(submitted.ok, true, submitted.reason || 'submit');
  return {
    token,
    revisionId: submitted.assignment_progress.submission.revision_id,
    text: submitted.assignment_progress.submission.text,
  };
}

describe('server-validated MLV account to WAIKE learner', () => {
  it('binds learner, instructor, and stranger accounts and denies forged or cross-account authority', async () => {
    const storeDir = mkdtempSync(join(tmpdir(), 'mlv-account-binding-'));
    const host = hostAt(storeDir, 'server-account');
    assert.equal(host.provisionServerAccount({ role: 'learner', learnerId: 'typed-learner', now: NOW }).reason, 'typed_learner_id_not_ownership_proof');

    const learner = host.provisionServerAccount({
      role: 'learner',
      enrolledCatalogTrackId: 'HARDWARE_ENGINEERING',
      now: NOW,
    });
    assert.equal(learner.ok, true);
    assert.match(learner.learner_id, /^lrn_[a-f0-9]{24}$/);
    const instructor = host.provisionServerAccount({
      role: 'instructor',
      authorizedLearnerIds: [learner.learner_id],
      now: NOW,
    });
    const stranger = host.provisionServerAccount({
      role: 'instructor',
      authorizedLearnerIds: [],
      now: NOW,
    });
    assert.equal(instructor.ok, true);
    assert.equal(stranger.ok, true);
    assert.notEqual(learner.learner_id, instructor.learner_id);

    const typed = host.signIn({ learnerId: learner.learner_id, localSecret: 'local-dev-only', now: NOW });
    assert.equal(typed.ok, false);
    assert.equal(typed.reason, 'typed_learner_id_not_ownership_proof');
    assert.equal(typed.production_ownership, false);
    const hinted = host.signIn({
      learnerId: suggestLocalLearningLearnerId('workspace-user'),
      localSecret: 'local-dev-only',
      now: NOW,
    });
    assert.equal(hinted.reason, 'development_fallback_not_ownership_proof');

    const forgedOnSignIn = host.signIn({
      accountId: learner.account_id,
      accountSecret: learner.account_secret,
      learnerId: instructor.learner_id,
      now: NOW,
    });
    assert.equal(forgedOnSignIn.reason, 'forged_learner_id');

    const work = await enrolledSubmission(host, learner);
    const switched = host.startLearnerTrack(work.token, { catalogTrackId: 'SOFTWARE_BUILDER', now: NOW });
    assert.equal(switched.reason, 'pathway_switch_denied');

    const learnerAssess = host.writeInstructorAssessment(work.token, {
      targetLearnerId: instructor.learner_id,
      assignmentId: 'a01',
      score: 90,
      note: 'Learner account cannot assess.',
      submission_revision_id: work.revisionId,
      now: NOW,
    });
    assert.equal(learnerAssess.reason, 'instructor_role_required');

    const strangerSigned = host.signIn({
      accountId: stranger.account_id,
      accountSecret: stranger.account_secret,
      now: NOW,
    });
    assert.equal(host.writeInstructorFeedback(strangerSigned.token, {
      targetLearnerId: learner.learner_id,
      assignmentId: 'a01',
      feedback: 'Stranger must not review.',
      now: NOW,
    }).reason, 'instructor_roster_denied');
    assert.equal(host.readTrackGradebook(strangerSigned.token, {
      targetLearnerId: learner.learner_id,
    }).reason, 'instructor_roster_denied');

    const instructorSigned = host.signIn({
      accountId: instructor.account_id,
      accountSecret: instructor.account_secret,
      now: NOW,
    });
    assert.equal(instructorSigned.production_ownership, true);
    assert.equal(instructorSigned.role, 'instructor');
    const feedback = host.writeInstructorFeedback(instructorSigned.token, {
      targetLearnerId: learner.learner_id,
      assignmentId: 'a01',
      feedback: 'Name the ground node.',
      instructorId: 'forged-instructor',
      now: NOW,
    });
    assert.equal(feedback.reason, 'forged_instructor_id');
    const linked = host.writeInstructorFeedback(instructorSigned.token, {
      targetLearnerId: learner.learner_id,
      assignmentId: 'a01',
      feedback: 'Name the ground node.',
      now: NOW,
    });
    assert.equal(linked.ok, true);
    assert.equal(linked.instructor_id, instructor.learner_id);
    const assessed = host.writeInstructorAssessment(instructorSigned.token, {
      targetLearnerId: learner.learner_id,
      assignmentId: 'a01',
      score: 84,
      note: 'Bound to the server account.',
      submission_revision_id: work.revisionId,
      now: NOW,
    });
    assert.equal(assessed.ok, true);
    assert.equal(assessed.assessment_score, 84);
    assert.equal(assessed.grades, null);
    assert.equal(assessed.full_18_accepted, false);

    const cross = host.readGradebookRow(work.token, {
      assignmentId: 'a01',
      requesterId: instructor.learner_id,
    });
    assert.equal(cross.reason, 'owner_required');

    const restarted = hostAt(storeDir, 'server-account');
    assert.equal(restarted.requireLearner(work.token).reason, 'auth_required');
    const again = restarted.signIn({
      accountId: learner.account_id,
      accountSecret: learner.account_secret,
      now: NOW,
    });
    assert.equal(again.ok, true);
    assert.equal(again.learner_id, learner.learner_id);
    const review = restarted.readLearnerAssignmentReview(again.token, { assignmentId: 'a01' });
    assert.equal(review.ok, true);
    assert.equal(review.submission.text, work.text);
    assert.equal(review.assessment_score, 84);
    const instructorAgain = restarted.signIn({
      accountId: instructor.account_id,
      accountSecret: instructor.account_secret,
      now: NOW,
    });
    const audit = restarted.readInstructorAssessmentCorrectionAudit(instructorAgain.token, {
      targetLearnerId: learner.learner_id,
      assignmentId: 'a01',
    });
    assert.equal(audit.ok, true);
    assert.equal(audit.instructor_assessment.score, 84);
    assert.equal(audit.instructor_id, instructor.learner_id);

    const expiredHost = hostAt(storeDir, 'server-account');
    const live = expiredHost.signIn({
      accountId: learner.account_id,
      accountSecret: learner.account_secret,
      now: NOW,
    });
    expiredHost.expireSession(live.token);
    assert.equal(expiredHost.submitAssignment(live.token, { assignmentId: 'a01', now: NOW }).reason, 'session_expired');
    expiredHost.signOut(live.token);
    const revoked = expiredHost.signIn({
      accountId: learner.account_id,
      accountSecret: learner.account_secret,
      now: NOW,
    });
    expiredHost.revokeAccount(learner.account_id, { now: NOW });
    assert.equal(expiredHost.readLearnerAssignmentReview(revoked.token, { assignmentId: 'a01' }).reason, 'session_revoked');
    assert.equal(expiredHost.signIn({
      accountId: learner.account_id,
      accountSecret: learner.account_secret,
      now: NOW,
    }).reason, 'session_revoked');

    const dev = hostAt(mkdtempSync(join(tmpdir(), 'mlv-dev-identity-')), 'development-only');
    const devSigned = dev.signIn({ learnerId: 'dev-only-learner', localSecret: 'local-dev-only', now: NOW });
    assert.equal(devSigned.ok, true);
    assert.equal(devSigned.production_ownership, false);
    assert.equal(devSigned.ownership_proof, 'local_dev_secret_not_production');

    const httpHost = hostAt(mkdtempSync(join(tmpdir(), 'mlv-account-http-')), 'server-account');
    const httpLearner = httpHost.provisionServerAccount({
      role: 'learner',
      enrolledCatalogTrackId: 'HARDWARE_ENGINEERING',
      now: NOW,
    });
    const started = await startLocalMlvLearningServer(httpHost, { port: 0 });
    try {
      const client = new LocalMlvLearningClient(started.baseUrl);
      const signed = await client.signIn({
        accountId: httpLearner.account_id,
        accountSecret: httpLearner.account_secret,
        now: NOW,
      });
      assert.equal(signed.ok, true);
      const forgedRes = await fetch(`${started.baseUrl}/api/v1/mlv/local-learning/assignments/submit`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${signed.body.token}`,
        },
        body: JSON.stringify({ assignmentId: 'a01', learnerId: 'forged-learner', now: NOW }),
      });
      const forgedBody = await forgedRes.json();
      assert.equal(forgedRes.status, 403);
      assert.equal(forgedBody.reason, 'forged_learner_id');
      const urlForged = await client.enrollment(signed.body.token, { requesterId: httpLearner.learner_id });
      assert.equal(urlForged.body.learner_id, httpLearner.learner_id);
      const query = await fetch(`${started.baseUrl}/api/v1/mlv/local-learning/enrollment?learnerId=forged-learner`, {
        headers: { authorization: `Bearer ${signed.body.token}` },
      });
      const queryBody = await query.json();
      assert.equal(query.status, 403);
      assert.equal(queryBody.reason, 'forged_learner_id');
      const signedOut = await client.signOut(signed.body.token);
      assert.equal(signedOut.ok, true);
      const after = await client.enrollment(signed.body.token);
      assert.equal(after.ok, false);
      assert.equal(after.body.reason, 'auth_required');
    } finally {
      await new Promise((resolvePromise) => started.server.close(resolvePromise));
    }
  });
});
