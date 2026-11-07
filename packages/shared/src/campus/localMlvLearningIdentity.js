import { createHash } from 'node:crypto';

import { LOCAL_MLV_LEARNING_IDENTITY_MODE } from './localMlvLearningHost.js';

/**
 * Development-only local learning actor id. Not the MLV Supabase/workspace account id.
 */
export function suggestLocalLearningLearnerId(campusActorId) {
  if (!campusActorId || typeof campusActorId !== 'string') return '';
  const digest = createHash('sha256').update(campusActorId, 'utf8').digest('hex').slice(0, 12);
  return `local-dev-${digest}`;
}

export function localMlvLearningIdentityBoundary() {
  return {
    mode: LOCAL_MLV_LEARNING_IDENTITY_MODE,
    note: 'Campus workspace actor ids are not local-learning host accounts. Use the derived local-dev id or another explicit learner id plus the dev secret.',
  };
}
