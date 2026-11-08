import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { locomotionDelta } from '../../apps/mlv-web/src/world/cameraRig.mjs';
import { resolveMovementXZ } from '../../apps/mlv-web/src/world/CollisionWorld.ts';
import { nearestInteractable } from '../../apps/mlv-web/src/world/ProximitySystem.ts';
import { WORLD_GRAPH } from '../../apps/mlv-web/src/world/worldGraph.mjs';
import {
  sceneHash,
  sceneIdForAcademicHash,
  transitionDestination,
  writeDestinationHistory,
} from '../../apps/mlv-web/src/world/vicinityDestinations.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function approach(scene, predicate) {
  let pos = scene.spawn.slice();
  const facing = Math.PI;
  let near = null;
  for (let step = 0; step < 900; step += 1) {
    near = nearestInteractable(pos, scene.interactables, 1.6);
    if (near && predicate(near)) return { reached: true, pos, near, steps: step };
    const goal = scene.interactables.find(predicate);
    if (!goal) return { reached: false, pos, near, steps: step, reason: 'missing' };
    let mx = 0;
    let my = 0;
    if (goal.position[0] - pos[0] > 0.2) mx = 1;
    else if (pos[0] - goal.position[0] > 0.2) mx = -1;
    if (goal.position[2] - pos[2] > 0.2) my = 1;
    else if (pos[2] - goal.position[2] > 0.2) my = -1;
    const [dx, dz] = locomotionDelta(facing, -my, mx, 3.2 / 60);
    const next = resolveMovementXZ(pos, dx, dz, scene.collisions);
    if (Math.hypot(next[0] - pos[0], next[2] - pos[2]) < 1e-4) break;
    pos = next;
  }
  return { reached: false, pos, near, steps: 900 };
}

test('walking from spawn reaches Home, Campus, and Gallery interactions', () => {
  const journeys = [
    ['home-yard', (item) => item.targetScene === 'home-living'],
    ['home-living', (item) => item.targetScene === 'home-yard'],
    ['transit', (item) => item.targetScene === 'gary-arrival'],
    ['gary-arrival', (item) => item.targetScene === 'gary-lobby'],
    ['gary-lobby', (item) => item.targetScene === 'gary-learning'],
    ['gary-learning', (item) => item.capability === 'WAIKE_LEARNER'],
    ['gallery-lobby', (item) => item.targetScene === 'gallery-local'],
    ['gallery-local', (item) => item.targetScene === 'gallery-lobby'],
  ];
  for (const [sceneId, predicate] of journeys) {
    const result = approach(WORLD_GRAPH[sceneId], predicate);
    assert.equal(result.reached, true, `${sceneId} stopped at ${result.pos} near ${result.near?.id || 'nothing'}`);
    assert.equal(predicate(result.near), true, sceneId);
  }
});

test('returning through the same doorway restores the departure pose', () => {
  const door = [2.4, 0, 0.9];
  const entered = transitionDestination([], {
    fromSceneId: 'home-yard',
    toSceneId: 'home-living',
    fromPosition: door,
    fromFacing: 1.2,
    fromHash: '#/mlv/scene/home-yard',
    toHash: '#/mlv/scene/home-living',
  });
  assert.equal(entered.returning, false);
  assert.equal(entered.stack.at(-1).sceneId, 'home-living');
  assert.deepEqual(entered.stack[0].avatarPosition, door);
  const back = transitionDestination(entered.stack, {
    fromSceneId: 'home-living',
    toSceneId: 'home-yard',
    fromPosition: [0, 0, -3.2],
    fromFacing: 0.4,
  });
  assert.equal(back.returning, true);
  assert.deepEqual(back.arrivalPosition, door);
  assert.equal(back.arrivalFacing, 1.2);
  assert.equal(back.stack.at(-1).sceneId, 'home-yard');
  assert.equal(back.stack.some((entry) => entry.sceneId === 'home-living'), false);
});

test('academic hash stays on the campus world and history omits private records', () => {
  assert.equal(sceneIdForAcademicHash('#/mlv/academic/courses?campus=gary'), 'gary-learning');
  assert.equal(
    sceneIdForAcademicHash('#/mlv/academic/courses?campus=gary', 'gary-learning'),
    'gary-learning',
  );
  assert.equal(sceneIdForAcademicHash('#/mlv/academic/assignments?campus=ghana', 'ghana-lobby'), 'ghana-lobby');
  assert.equal(sceneHash('home-living', '#/mlv/scene/home-yard?homeOwner=other-home-visitor'),
    '#/mlv/scene/home-living?homeOwner=other-home-visitor');
  assert.equal(sceneHash('gallery-lobby', '#/mlv/scene/home-yard?homeOwner=other-home-visitor'),
    '#/mlv/scene/gallery-lobby');
  const storage = new Map();
  const memory = {
    getItem: (key) => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  };
  writeDestinationHistory([
    {
      sceneId: 'home-yard',
      hash: '#/mlv/scene/home-yard',
      avatarPosition: [1, 0, 2],
      private_score: '84',
      wardrobe: { item_id: 'item:mlv:private_home_note@v1' },
    },
  ], memory);
  const raw = storage.values().next().value;
  assert.equal(raw.includes('private_score'), false);
  assert.equal(raw.includes('wardrobe'), false);
  assert.equal(raw.includes('item:mlv:private_home_note@v1'), false);
  assert.equal(raw.includes('home-yard'), true);
});

test('world runtime reuses proximity, one history stack, and the capsule avatar', () => {
  const runtime = readFileSync(path.join(ROOT, 'apps/mlv-web/src/world/WorldRuntime.tsx'), 'utf8');
  const app = readFileSync(path.join(ROOT, 'apps/mlv-web/src/App.tsx'), 'utf8');
  const avatar = readFileSync(path.join(ROOT, 'apps/mlv-web/src/world/CharacterAvatar.tsx'), 'utf8');
  assert.match(runtime, /nearestInteractable/);
  assert.match(runtime, /transitionDestination/);
  assert.match(runtime, /data-proximity=/);
  assert.match(runtime, /readGamepad/);
  assert.match(app, /sceneHash\(sceneId, window\.location\.hash\)/);
  assert.match(app, /sceneIdForAcademicHash/);
  assert.match(avatar, /capsuleGeometry/);
});
