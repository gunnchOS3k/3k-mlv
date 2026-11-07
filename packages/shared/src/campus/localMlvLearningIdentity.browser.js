/** Browser build: development-only learner id hint without Node crypto. */
export function suggestLocalLearningLearnerId(campusActorId) {
  if (!campusActorId || typeof campusActorId !== 'string') return '';
  let acc = 2166136261;
  for (let i = 0; i < campusActorId.length; i += 1) {
    acc ^= campusActorId.charCodeAt(i);
    acc = Math.imul(acc, 16777619);
  }
  const digest = (acc >>> 0).toString(16).padStart(12, '0').slice(0, 12);
  return `local-dev-${digest}`;
}

export function localMlvLearningIdentityBoundary() {
  return {
    mode: 'development-only',
    note: 'Campus workspace actor ids are not local-learning host accounts. Use the derived local-dev id or another explicit learner id plus the dev secret.',
  };
}
