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

test('world runtime reuses proximity, one history stack, and the rigged avatar', () => {
  const runtime = readFileSync(path.join(ROOT, 'apps/mlv-web/src/world/WorldRuntime.tsx'), 'utf8');
  const app = readFileSync(path.join(ROOT, 'apps/mlv-web/src/App.tsx'), 'utf8');
  const avatar = readFileSync(path.join(ROOT, 'apps/mlv-web/src/world/CharacterAvatar.tsx'), 'utf8');
  assert.match(runtime, /nearestInteractable/);
  assert.match(runtime, /transitionDestination/);
  assert.match(runtime, /data-proximity=/);
  assert.match(runtime, /readGamepad/);
  assert.match(app, /sceneHash\(sceneId, window\.location\.hash\)/);
  assert.match(app, /sceneIdForAcademicHash/);
  assert.doesNotMatch(avatar, /capsuleGeometry/);
  assert.match(avatar, /createAvatar\(look\)/);
  assert.match(avatar, /rig\.pose/);
});

function axesFor(method, intentX, intentZ) {
  const x = intentX > 0 ? 1 : intentX < 0 ? -1 : 0;
  const z = intentZ > 0 ? 1 : intentZ < 0 ? -1 : 0;
  if (method === 'keyboard') return { mx: x, my: z };
  if (method === 'touch') return { mx: x, my: z };
  throw new Error(`unknown method ${method}`);
}

function approachBy(method, scene, predicate, start = scene.spawn) {
  let pos = start.slice();
  const facing = Math.PI;
  let near = null;
  for (let step = 0; step < 900; step += 1) {
    near = nearestInteractable(pos, scene.interactables, 1.6);
    if (near && predicate(near)) return { reached: true, pos, near, steps: step };
    const goal = scene.interactables.find(predicate);
    if (!goal) return { reached: false, pos, near, steps: step, reason: 'missing' };
    let intentX = 0;
    let intentZ = 0;
    if (goal.position[0] - pos[0] > 0.2) intentX = 1;
    else if (pos[0] - goal.position[0] > 0.2) intentX = -1;
    if (goal.position[2] - pos[2] > 0.2) intentZ = 1;
    else if (pos[2] - goal.position[2] > 0.2) intentZ = -1;
    const { mx, my } = axesFor(method, intentX, intentZ);
    const [dx, dz] = locomotionDelta(facing, -my, mx, 3.2 / 60);
    const next = resolveMovementXZ(pos, dx, dz, scene.collisions);
    if (Math.hypot(next[0] - pos[0], next[2] - pos[2]) < 1e-4) break;
    pos = next;
  }
  return { reached: false, pos, near, steps: 900 };
}

function poseOf(pos) {
  return [pos[0], pos[1], pos[2]];
}

function cross(method, stack, fromSceneId, toSceneId, fromPosition) {
  if (method !== 'touch' && method !== 'keyboard') throw new Error(`unknown method ${method}`);
  return transitionDestination(stack, {
    fromSceneId,
    toSceneId,
    fromPosition,
    fromFacing: Math.PI,
    fromHash: sceneHash(fromSceneId),
    toHash: sceneHash(toSceneId),
  });
}

/** Campus transit and Gallery wing, activated the same way touch INTERACT and keyboard E share activate(). */
function touchComparableJourney(method) {
  const learner = { track: 'HARDWARE_ENGINEERING' };
  let stack = [];
  const depart = (sceneId, predicate, label) => {
    const reached = approachBy(method, WORLD_GRAPH[sceneId], predicate);
    assert.equal(reached.reached, true, `${method} ${label}`);
    return poseOf(reached.pos);
  };
  const transitDeparture = depart('transit', (item) => item.targetScene === 'gary-arrival', 'transit door');
  let decision = cross(method, stack, 'transit', 'gary-arrival', transitDeparture);
  assert.equal(decision.returning, false);
  stack = decision.stack;
  const arrivalDeparture = depart('gary-arrival', (item) => item.targetScene === 'gary-lobby', 'arrival door');
  decision = cross(method, stack, 'gary-arrival', 'gary-lobby', arrivalDeparture);
  stack = decision.stack;
  const lobbyDeparture = depart('gary-lobby', (item) => item.targetScene === 'gary-learning', 'learning door');
  decision = cross(method, stack, 'gary-lobby', 'gary-learning', lobbyDeparture);
  stack = decision.stack;
  const consoleReached = approachBy(method, WORLD_GRAPH['gary-learning'], (item) => item.capability === 'WAIKE_LEARNER');
  assert.equal(consoleReached.reached, true, `${method} waike console`);
  assert.equal(consoleReached.near.capability, 'WAIKE_LEARNER');
  const learningConsole = poseOf(consoleReached.pos);
  const duringConsole = JSON.stringify(stack);
  assert.equal(duringConsole.includes(learner.track), false);
  assert.equal(duringConsole.includes('private_home_note'), false);
  decision = cross(method, stack, 'gary-learning', 'gary-lobby', learningConsole);
  assert.equal(decision.returning, true);
  assert.deepEqual(decision.arrivalPosition, lobbyDeparture);
  stack = decision.stack;
  const lobbyReturnDoor = approachBy(
    method,
    WORLD_GRAPH['gary-lobby'],
    (item) => item.targetScene === 'gary-arrival',
    decision.arrivalPosition,
  );
  assert.equal(lobbyReturnDoor.reached, true, `${method} lobby return`);
  decision = cross(method, stack, 'gary-lobby', 'gary-arrival', poseOf(lobbyReturnDoor.pos));
  assert.equal(decision.returning, true);
  assert.deepEqual(decision.arrivalPosition, arrivalDeparture);
  stack = decision.stack;
  const arrivalReturnDoor = approachBy(
    method,
    WORLD_GRAPH['gary-arrival'],
    (item) => item.targetScene === 'transit',
    decision.arrivalPosition,
  );
  assert.equal(arrivalReturnDoor.reached, true, `${method} transit return`);
  decision = cross(method, stack, 'gary-arrival', 'transit', poseOf(arrivalReturnDoor.pos));
  assert.equal(decision.returning, true);
  assert.deepEqual(decision.arrivalPosition, transitDeparture);

  let galleryStack = [];
  const galleryDeparture = depart('gallery-lobby', (item) => item.targetScene === 'gallery-local', 'local culture door');
  const enteredWing = cross(method, galleryStack, 'gallery-lobby', 'gallery-local', galleryDeparture);
  assert.equal(enteredWing.returning, false);
  galleryStack = enteredWing.stack;
  const wingReturn = approachBy(method, WORLD_GRAPH['gallery-local'], (item) => item.targetScene === 'gallery-lobby');
  assert.equal(wingReturn.reached, true, `${method} gallery return`);
  const galleryBack = cross(method, galleryStack, 'gallery-local', 'gallery-lobby', poseOf(wingReturn.pos));
  assert.equal(galleryBack.returning, true);
  assert.deepEqual(galleryBack.arrivalPosition, galleryDeparture);
  return {
    learnerTrack: learner.track,
    transitDeparture,
    transitReturn: decision.arrivalPosition,
    learningConsole,
    galleryDeparture,
    galleryReturn: galleryBack.arrivalPosition,
  };
}

test('campus transit and gallery touch journeys match the keyboard return poses', () => {
  const runtime = readFileSync(path.join(ROOT, 'apps/mlv-web/src/world/WorldRuntime.tsx'), 'utf8');
  const avatar = readFileSync(path.join(ROOT, 'apps/mlv-web/src/world/AvatarController.tsx'), 'utf8');
  assert.match(runtime, /onInteract=\{\(\) => \{ if \(near && !inputSuspended\) activate\(near\); \}\}/);
  assert.match(runtime, /&& nearRef\.current\) \{\s*event\.preventDefault\(\);\s*activateRef\.current\(nearRef\.current\);/);
  assert.match(avatar, /moveInput\.x/);
  assert.match(avatar, /keys\.has\('w'\) \|\| keys\.has\('arrowup'\)\) my -= 1/);
  assert.deepEqual(axesFor('touch', 1, -1), axesFor('keyboard', 1, -1));
  const touch = touchComparableJourney('touch');
  const keyboard = touchComparableJourney('keyboard');
  assert.deepEqual(touch, keyboard);
  assert.deepEqual(touch.transitReturn, touch.transitDeparture);
  assert.deepEqual(touch.galleryReturn, touch.galleryDeparture);
  assert.equal(touch.learnerTrack, 'HARDWARE_ENGINEERING');
  assert.notDeepEqual(touch.learningConsole, touch.transitDeparture);
});
