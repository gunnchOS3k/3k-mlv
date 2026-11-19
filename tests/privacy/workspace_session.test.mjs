import assert from 'node:assert/strict';
import test from 'node:test';
import { createWorkspaceSession } from '../../apps/mlv-web/src/workspace/workspaceSession.mjs';

test('workspace scope stays stable for token refresh and closes on sign-out', () => {
  const guard = createWorkspaceSession();
  assert.equal(guard.capture('alice'), null);
  assert.equal(guard.transition('alice'), true);
  const first = guard.capture('alice');
  assert.ok(guard.current(first));
  assert.equal(guard.transition('alice'), false);
  assert.equal(guard.capture('alice'), first);
  assert.equal(guard.transition(null), true);
  assert.equal(guard.current(first), false);
  assert.equal(guard.current(null), false);
});

test('late responses cannot reopen a viewer even on return to the same account', async () => {
  const guard = createWorkspaceSession();
  guard.transition('alice');
  const old = guard.capture('alice');
  let complete;
  const result = new Promise(resolve => { complete = resolve; });
  const visible = [];
  const pending = result.then(value => { if (guard.current(old)) visible.push(value); });
  guard.transition('bob');
  assert.equal(guard.capture('alice'), null);
  const bob = guard.capture('bob');
  guard.transition('alice');
  assert.equal(guard.current(bob), false);
  assert.notEqual(guard.capture('alice'), old);
  complete('prior session response');
  await pending;
  assert.deepEqual(visible, []);
});
