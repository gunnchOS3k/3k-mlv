/**
 * Server-side MLV account → WAIKE learner binding.
 * A typed learner id, URL parameter, or local-dev hint is not ownership.
 * Provider access tokens are checked in mlvProviderAccessToken.js.
 * This store does not verify them, and a local account secret is not that check.
 */

import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const LOCAL_MLV_ACCOUNT_SCHEMA = 'mlv.server.account/v1';
export const LOCAL_MLV_ACCOUNT_SESSION_SCHEMA = 'mlv.server.account_session/v1';
export const SERVER_LEARNER_ID_RE = /^lrn_[a-f0-9]{24}$/;
export const SERVER_ACCOUNT_ID_RE = /^acct_[a-f0-9]{24}$/;

export const MLV_ACCOUNT_ASSERTION_BLOCKER =
  'The learning host cannot verify a Supabase or GitHub access token. No production JWT issuer is implemented. A browser sessionStorage local-test flag, a typed learner id, a URL learner or track parameter, and suggestLocalLearningLearnerId (local-dev- prefix) are not production ownership. Ownership is the server account record bound to a server-assigned learner id.';

export function hashAccountSecret(secret) {
  return createHash('sha256').update(String(secret), 'utf8').digest('hex');
}

export function serverLearnerIdForAccount(accountId) {
  const digest = createHash('sha256').update(accountId, 'utf8').digest('hex').slice(0, 24);
  return `lrn_${digest}`;
}

export function forgedActorReason(sessionLearnerId, claims) {
  if (!claims || typeof claims !== 'object') return null;
  if (typeof claims.learnerId === 'string' && claims.learnerId.length > 0 && claims.learnerId !== sessionLearnerId) {
    return 'forged_learner_id';
  }
  if (typeof claims.instructorId === 'string' && claims.instructorId.length > 0 && claims.instructorId !== sessionLearnerId) {
    return 'forged_instructor_id';
  }
  if (typeof claims.learnerId === 'string' && claims.learnerId.startsWith('local-dev-') && claims.learnerId !== sessionLearnerId) {
    return 'development_fallback_not_ownership_proof';
  }
  return null;
}

export class FileAccountStore {
  constructor(storeDir) {
    this.dir = join(storeDir, 'accounts');
    mkdirSync(this.dir, { recursive: true });
  }

  pathFor(accountId) {
    if (!SERVER_ACCOUNT_ID_RE.test(accountId)) return null;
    return join(this.dir, `${accountId}.json`);
  }

  read(accountId) {
    const path = this.pathFor(accountId);
    if (!path || !existsSync(path)) return null;
    return JSON.parse(readFileSync(path, 'utf8'));
  }

  write(account) {
    const path = this.pathFor(account.account_id);
    if (!path) throw new Error('invalid account id');
    writeFileSync(path, `${JSON.stringify(account, null, 2)}\n`, 'utf8');
    return account;
  }
}

export function newAccountCredentials() {
  const accountId = `acct_${randomBytes(12).toString('hex')}`;
  const accountSecret = randomBytes(24).toString('hex');
  return { accountId, accountSecret };
}
