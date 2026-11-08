import assert from 'node:assert/strict';
import { createHmac, generateKeyPairSync, randomBytes, sign as cryptoSign } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { createLocalMlvLearningHost } from '../../packages/shared/src/campus/localMlvLearningHost.js';
import { startLocalMlvLearningServer } from '../../packages/shared/src/campus/localMlvLearningServer.js';
import { LocalMlvLearningClient } from '../../packages/shared/src/campus/localMlvLearningClient.js';
import {
  createHmacAccessTokenVerifier,
  resolveConfiguredAccessTokenVerifier,
  verifySignedAccessToken,
} from '../../packages/shared/src/campus/mlvProviderAccessToken.js';

const NOW = '2026-11-08T02:10:00.000Z';
const NOW_MS = Date.parse(NOW);
const ISSUER = 'https://synthetic.invalid/auth/v1';
const AUDIENCE = 'authenticated';
const SECRET = randomBytes(32);
const SUBJECT_A = '11111111-1111-4111-8111-111111111111';
const SUBJECT_B = '22222222-2222-4222-8222-222222222222';

const verifier = createHmacAccessTokenVerifier({
  secret: SECRET,
  issuer: ISSUER,
  audience: AUDIENCE,
});

function b64(value) {
  return Buffer.from(value).toString('base64url');
}

function flipSignature(token) {
  const parts = token.split('.');
  const signature = Buffer.from(parts[2], 'base64url');
  signature[0] ^= 0xff;
  parts[2] = signature.toString('base64url');
  return parts.join('.');
}

function hmacToken(claims, secret = SECRET) {
  const header = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64(JSON.stringify({
    iss: ISSUER,
    aud: AUDIENCE,
    iat: Math.floor(NOW_MS / 1000) - 10,
    exp: Math.floor(NOW_MS / 1000) + 3600,
    ...claims,
  }));
  const signature = createHmac('sha256', secret).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${signature}`;
}

function hostAt(storeDir, { identityMode = 'server-account', accessTokenVerifier = verifier } = {}) {
  const options = {
    storeDir,
    identityMode,
    localSecret: 'local-dev-only',
  };
  if (accessTokenVerifier !== undefined) options.accessTokenVerifier = accessTokenVerifier;
  return createLocalMlvLearningHost(options);
}

function enroll(host, accountId) {
  const account = host.accounts.read(accountId);
  account.enrolled_catalog_track_id = 'HARDWARE_ENGINEERING';
  account.updated_at = NOW;
  host.accounts.write(account);
}

describe('production provider access token boundary', () => {
  it('fails closed when no Supabase URL or verification key is configured', () => {
    const configured = resolveConfiguredAccessTokenVerifier();
    assert.equal(configured.available, false);
    assert.equal(configured.verify(hmacToken({ sub: SUBJECT_A }), NOW_MS).reason, 'identity_verification_unavailable');
    assert.ok(configured.missing.includes('VITE_SUPABASE_URL or SUPABASE_URL'));
    assert.ok(configured.missing.includes('SUPABASE_JWT_SECRET or SUPABASE_JWT_PUBLIC_KEY'));
    const storeDir = mkdtempSync(join(tmpdir(), 'mlv-provider-unconfigured-'));
    const host = createLocalMlvLearningHost({
      storeDir,
      identityMode: 'server-account',
      localSecret: 'local-dev-only',
    });
    const denied = host.signIn({ accessToken: hmacToken({ sub: SUBJECT_A }), now: NOW });
    assert.equal(denied.ok, false);
    assert.equal(denied.reason, 'identity_verification_unavailable');
    assert.equal(denied.production_ownership, false);
  });

  it('binds the same verified subject across restart and leaves unrelated history untouched', () => {
    const storeDir = mkdtempSync(join(tmpdir(), 'mlv-provider-restart-'));
    const legacyId = `lrn_${'ab'.repeat(12)}`;
    const legacyPath = join(storeDir, `${legacyId}.json`);
    const legacyBody = `{"schema":"mlv.local.learning_host_store/v1","learner_id":"${legacyId}","note":"legacy"}\n`;
    writeFileSync(legacyPath, legacyBody);
    const host = hostAt(storeDir);
    const token = hmacToken({
      sub: SUBJECT_A,
      role: 'instructor',
      email: legacyId,
      learnerId: legacyId,
    });
    const first = host.signIn({ accessToken: token, now: NOW });
    assert.equal(first.ok, true, first.reason || 'sign-in');
    assert.equal(first.production_ownership, true);
    assert.equal(first.ownership_proof, 'verified_provider_subject');
    assert.equal(first.role, 'learner');
    assert.equal(first.binding_created, true);
    assert.notEqual(first.learner_id, legacyId);
    assert.equal(readFileSync(legacyPath, 'utf8'), legacyBody);
    assert.equal(host.writeInstructorAssessment(first.token, {
      targetLearnerId: legacyId,
      assignmentId: 'a01',
      score: 90,
      note: 'A token role is not an instructor record.',
      now: NOW,
    }).reason, 'instructor_role_required');
    enroll(host, first.account_id);
    const signed = host.signIn({ accessToken: token, now: NOW });
    assert.equal(signed.learner_id, first.learner_id);
    assert.equal(signed.binding_created, false);
    assert.equal(host.startLearnerTrack(signed.token, { catalogTrackId: 'HARDWARE_ENGINEERING', now: NOW }).ok, true);
    assert.equal(host.startAssignment(signed.token, { assignmentId: 'a01', now: NOW }).ok, true);
    const submitted = host.submitAssignment(signed.token, {
      assignmentId: 'a01',
      draft: 'Provider-bound ground node note.',
      now: NOW,
    });
    assert.equal(submitted.ok, true, submitted.reason || 'submit');

    const restarted = hostAt(storeDir);
    assert.equal(restarted.requireLearner(signed.token).reason, 'auth_required');
    const again = restarted.signIn({ accessToken: token, now: NOW });
    assert.equal(again.ok, true, again.reason || 'restart sign-in');
    assert.equal(again.learner_id, first.learner_id);
    assert.equal(again.binding_created, false);
    const review = restarted.readLearnerAssignmentReview(again.token, { assignmentId: 'a01' });
    assert.equal(review.ok, true, review.reason || 'review');
    assert.equal(review.submission.text, 'Provider-bound ground node note.');
    assert.equal(readFileSync(legacyPath, 'utf8'), legacyBody);
  });

  it('denies expired, bad signature, wrong issuer, wrong audience, missing, and unsigned tokens', () => {
    const storeDir = mkdtempSync(join(tmpdir(), 'mlv-provider-negative-'));
    const host = hostAt(storeDir);
    const cases = [
      ['token_expired', hmacToken({ sub: SUBJECT_A, exp: Math.floor(NOW_MS / 1000) - 60 })],
      ['bad_signature', flipSignature(hmacToken({ sub: SUBJECT_A }))],
      ['wrong_issuer', hmacToken({ sub: SUBJECT_A, iss: 'https://other.invalid/auth/v1' })],
      ['wrong_audience', hmacToken({ sub: SUBJECT_A, aud: 'anon' })],
      ['missing_access_token', ''],
      ['bad_signature', `${b64(JSON.stringify({ alg: 'none', typ: 'JWT' }))}.${b64(JSON.stringify({ iss: ISSUER, aud: AUDIENCE, sub: SUBJECT_A, exp: Math.floor(NOW_MS / 1000) + 60, iat: Math.floor(NOW_MS / 1000) - 10 }))}.`],
    ];
    for (const [reason, accessToken] of cases) {
      const denied = host.signIn({ accessToken, now: NOW });
      assert.equal(denied.ok, false);
      assert.equal(denied.reason, reason);
      assert.equal(denied.production_ownership, false);
    }
    const missingKey = host.signIn({ learnerId: 'forged-learner', localSecret: 'local-dev-only', now: NOW });
    assert.equal(missingKey.ok, false);
    assert.equal(missingKey.production_ownership, false);
  });

  it('does not let a stranger token, forged id, dev secret, or account secret bypass the provider path', async () => {
    const storeDir = mkdtempSync(join(tmpdir(), 'mlv-provider-stranger-'));
    const host = hostAt(storeDir);
    const tokenA = hmacToken({ sub: SUBJECT_A, role: 'instructor' });
    const tokenB = hmacToken({ sub: SUBJECT_B, role: 'instructor' });
    const owner = host.signIn({ accessToken: tokenA, now: NOW });
    assert.equal(owner.ok, true, owner.reason || 'owner');
    enroll(host, owner.account_id);
    const ownerSession = host.signIn({ accessToken: tokenA, now: NOW });
    assert.equal(host.startLearnerTrack(ownerSession.token, { now: NOW }).ok, true);
    assert.equal(host.startAssignment(ownerSession.token, { assignmentId: 'a01', now: NOW }).ok, true);
    assert.equal(host.submitAssignment(ownerSession.token, {
      assignmentId: 'a01',
      draft: 'Owner gradebook note.',
      now: NOW,
    }).ok, true);
    const stranger = host.signIn({ accessToken: tokenB, now: NOW });
    assert.equal(stranger.ok, true, stranger.reason || 'stranger');
    assert.equal(stranger.role, 'learner');
    assert.notEqual(stranger.learner_id, owner.learner_id);
    assert.equal(host.readTrackGradebook(stranger.token, { targetLearnerId: owner.learner_id }).reason, 'instructor_role_required');
    assert.equal(host.readGradebookRow(stranger.token, {
      assignmentId: 'a01',
      requesterId: owner.learner_id,
    }).reason, 'owner_required');
    const forged = host.signIn({
      accessToken: hmacToken({ sub: '33333333-3333-4333-8333-333333333333' }),
      learnerId: owner.learner_id,
      now: NOW,
    });
    assert.equal(forged.reason, 'forged_learner_id');
    assert.equal(forged.production_ownership, false);
    const hinted = host.signIn({
      accessToken: tokenA,
      learnerId: 'local-dev-workspace',
      localSecret: 'local-dev-only',
      now: NOW,
    });
    assert.equal(hinted.reason, 'development_fallback_not_ownership_proof');
    assert.equal(hinted.production_ownership, false);
    const provisioned = host.provisionServerAccount({
      role: 'learner',
      enrolledCatalogTrackId: 'HARDWARE_ENGINEERING',
      now: NOW,
    });
    const mixed = host.signIn({
      accessToken: 'not-a-jwt',
      accountId: provisioned.account_id,
      accountSecret: provisioned.account_secret,
      learnerId: provisioned.learner_id,
      now: NOW,
    });
    assert.equal(mixed.ok, false);
    assert.equal(mixed.reason, 'bad_signature');
    assert.equal(mixed.production_ownership, false);

    const httpHost = hostAt(mkdtempSync(join(tmpdir(), 'mlv-provider-http-')));
    const started = await startLocalMlvLearningServer(httpHost, { port: 0 });
    try {
      const client = new LocalMlvLearningClient(started.baseUrl);
      const httpToken = hmacToken({ sub: SUBJECT_A });
      const signed = await client.signIn({ accessToken: httpToken, now: NOW });
      assert.equal(signed.ok, true, signed.body.reason || 'http sign-in');
      assert.equal(JSON.stringify(signed.body).includes(httpToken), false);
      const query = await fetch(`${started.baseUrl}/api/v1/mlv/local-learning/enrollment?learnerId=forged-learner`, {
        headers: { authorization: `Bearer ${signed.body.token}` },
      });
      const queryBody = await query.json();
      assert.equal(query.status, 403);
      assert.equal(queryBody.reason, 'forged_learner_id');
    } finally {
      await new Promise((resolvePromise) => started.server.close(resolvePromise));
    }
  });

  it('revokes the presented token and host session on logout without erasing the subject history', () => {
    const storeDir = mkdtempSync(join(tmpdir(), 'mlv-provider-logout-'));
    const host = hostAt(storeDir);
    const token = hmacToken({ sub: SUBJECT_A });
    const signed = host.signIn({ accessToken: token, now: NOW });
    assert.equal(signed.ok, true, signed.reason || 'sign-in');
    enroll(host, signed.account_id);
    const working = host.signIn({ accessToken: token, now: NOW });
    assert.equal(host.startLearnerTrack(working.token, { now: NOW }).ok, true);
    assert.equal(host.startAssignment(working.token, { assignmentId: 'a01', now: NOW }).ok, true);
    assert.equal(host.submitAssignment(working.token, {
      assignmentId: 'a01',
      draft: 'Kept after logout.',
      now: NOW,
    }).ok, true);
    assert.equal(host.signOut(working.token, { now: NOW }).ok, true);
    assert.equal(host.readLearnerAssignmentReview(working.token, { assignmentId: 'a01' }).reason, 'auth_required');
    const reused = host.signIn({ accessToken: token, now: NOW });
    assert.equal(reused.reason, 'session_revoked');
    assert.equal(reused.production_ownership, false);
    const laterNow = new Date(NOW_MS + 120000).toISOString();
    const renewed = hmacToken({
      sub: SUBJECT_A,
      iat: Math.floor(NOW_MS / 1000) + 60,
      exp: Math.floor(NOW_MS / 1000) + 3600,
    });
    const again = host.signIn({ accessToken: renewed, now: laterNow });
    assert.equal(again.ok, true, again.reason || 'renewed');
    assert.equal(again.learner_id, signed.learner_id);
    assert.equal(again.binding_created, false);
    const review = host.readLearnerAssignmentReview(again.token, { assignmentId: 'a01' });
    assert.equal(review.ok, true, review.reason || 'history');
    assert.equal(review.submission.text, 'Kept after logout.');
  });

  it('keeps development-only sign-in off the production ownership path', () => {
    const storeDir = mkdtempSync(join(tmpdir(), 'mlv-provider-dev-'));
    const dev = hostAt(storeDir, { identityMode: 'development-only' });
    const typed = dev.signIn({ learnerId: 'dev-only-learner', localSecret: 'local-dev-only', now: NOW });
    assert.equal(typed.ok, true);
    assert.equal(typed.production_ownership, false);
    assert.equal(typed.ownership_proof, 'local_dev_secret_not_production');
    const promoted = dev.signIn({ accessToken: hmacToken({ sub: SUBJECT_A }), now: NOW });
    assert.equal(promoted.ok, false);
    assert.equal(promoted.reason, 'development_fallback_not_ownership_proof');
    assert.equal(promoted.production_ownership, false);
  });

  it('checks ES256 signature before accepting a subject', () => {
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const claims = {
      iss: ISSUER,
      aud: AUDIENCE,
      sub: SUBJECT_A,
      iat: Math.floor(NOW_MS / 1000) - 10,
      exp: Math.floor(NOW_MS / 1000) + 3600,
    };
    const header = b64(JSON.stringify({ alg: 'ES256', typ: 'JWT' }));
    const payload = b64(JSON.stringify(claims));
    const signature = cryptoSign('sha256', Buffer.from(`${header}.${payload}`), {
      key: privateKey,
      dsaEncoding: 'ieee-p1363',
    }).toString('base64url');
    const token = `${header}.${payload}.${signature}`;
    const flipped = flipSignature(token);
    const options = {
      publicKey,
      issuer: ISSUER,
      audience: AUDIENCE,
      nowMs: NOW_MS,
      algorithms: ['ES256'],
    };
    assert.equal(verifySignedAccessToken(flipped, options).reason, 'bad_signature');
    assert.equal(verifySignedAccessToken(token, options).subject, SUBJECT_A);
    const storeDir = mkdtempSync(join(tmpdir(), 'mlv-provider-es256-'));
    const host = hostAt(storeDir, {
      accessTokenVerifier: {
        available: true,
        missing: [],
        verify(candidate, nowMs) {
          return verifySignedAccessToken(candidate, { ...options, nowMs });
        },
      },
    });
    const signed = host.signIn({ accessToken: token, now: NOW });
    assert.equal(signed.ok, true, signed.reason || 'es256');
    assert.equal(signed.role, 'learner');
    assert.equal(host.signIn({ accessToken: flipped, now: NOW }).reason, 'bad_signature');
  });
});
