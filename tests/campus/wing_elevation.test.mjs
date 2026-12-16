import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WORLD_GRAPH } from '../../apps/mlv-web/src/world/worldGraph.mjs';
import { FUNCTIONAL_WINGS } from '../../apps/mlv-web/src/world/functionalWings.mjs';
import { resolveLocomotion, resolveMovementXZ } from '../../apps/mlv-web/src/world/CollisionWorld.ts';
import { nearestInteractable } from '../../apps/mlv-web/src/world/ProximitySystem.ts';
import { chaseCameraPosition } from '../../apps/mlv-web/src/world/cameraRig.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function floorTop(prop) {
  return prop.position[1] + prop.size[1] / 2;
}

function explore(scene, goal = null) {
  const surfaces = scene.walkSurfaces || [];
  const visits = [scene.spawn.slice()];
  const seen = new Set();
  const hits = new Map();
  let grounded = false;
  for (let i = 0; i < visits.length && i < 60000; i += 1) {
    const point = visits[i];
    const key = [0, 1, 2].map((axis) => Math.round(point[axis] / (axis === 1 ? 0.16 : 0.34))).join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    if (Math.abs(point[0]) > 6.4 || Math.abs(point[2]) > 6.2) continue;
    if (goal && point[1] < 0.2 && Math.hypot(point[0] - goal[0], point[2] - goal[2]) < 0.8) grounded = true;
    const action = nearestInteractable(point, scene.interactables);
    if (action && !hits.has(action.id) && Math.abs(point[1] - action.position[1]) <= 0.05) hits.set(action.id, point.slice());
    for (const [dx, dz] of [[0.34, 0], [-0.34, 0], [0, 0.34], [0, -0.34]]) {
      const next = resolveLocomotion(point, dx, dz, scene.collisions, surfaces);
      if (Math.hypot(next[0] - point[0], next[1] - point[1], next[2] - point[2]) > 0.08) visits.push(next);
    }
  }
  return { hits, grounded };
}

function ceilingClearance(scene, point) {
  let clearance = Infinity;
  for (const prop of scene.props) {
    if (prop.kind !== 'canopy' && prop.kind !== 'roof') continue;
    const [x, y, z] = prop.position;
    const [w, h, d] = prop.size;
    if (point[0] < x - w / 2 || point[0] > x + w / 2 || point[2] < z - d / 2 || point[2] > z + d / 2) continue;
    const bottom = y - h / 2;
    if (bottom > point[1]) clearance = Math.min(clearance, bottom - point[1]);
  }
  return clearance;
}

test('raised rooms keep their inspect point on the floor and off the ground path', () => {
  let rooms = 0;
  for (const [slug, plan] of Object.entries(FUNCTIONAL_WINGS)) {
    const scene = WORLD_GRAPH[`${slug}-wing`];
    for (const room of plan.rooms) {
      rooms += 1;
      const id = `${scene.sceneId}-${room.id}`;
      const action = scene.interactables.find((item) => item.id === id);
      const floor = scene.props.find((prop) => prop.id === `${scene.sceneId}-room-floor-${room.id}`);
      assert.ok(floor && action, id);
      assert.ok(Math.abs(action.position[1] - floor.position[1]) <= 0.05, id);
      const below = nearestInteractable([floor.position[0], 0, floor.position[2]], scene.interactables);
      if (floor.position[1] > 0.45) assert.notEqual(below?.id, id, `${id} triggers from the ground`);
    }
  }
  assert.equal(rooms, 31);
});

test('walking the ground under Gary does not open the upstairs gallery', () => {
  const scene = WORLD_GRAPH['gary-wing'];
  const floor = scene.props.find((prop) => prop.id === 'gary-wing-room-floor-showcase-gallery');
  let pos = scene.spawn.slice();
  for (let i = 0; i < 40; i += 1) {
    pos = resolveMovementXZ(pos, 0.08, 0, scene.collisions);
    const near = nearestInteractable(pos, scene.interactables);
    assert.ok(!(near?.id === 'gary-wing-showcase-gallery' && Math.abs(pos[1] - floor.position[1]) > 1.6));
  }
  const atFloor = nearestInteractable(floor.position, scene.interactables);
  assert.equal(atFloor?.id, 'gary-wing-showcase-gallery');
});

test('ordinary walking reaches all 31 wing rooms on their own floor and comes back down', () => {
  const failures = [];
  for (const slug of Object.keys(FUNCTIONAL_WINGS)) {
    const scene = WORLD_GRAPH[`${slug}-wing`];
    const { hits } = explore(scene);
    for (const room of FUNCTIONAL_WINGS[slug].rooms) {
      const id = `${scene.sceneId}-${room.id}`;
      const hit = hits.get(id);
      const floor = scene.props.find((prop) => prop.id === `${scene.sceneId}-room-floor-${room.id}`);
      const top = floorTop(floor);
      if (!hit) {
        failures.push(`${id} not reached on foot`);
        continue;
      }
      if (Math.abs(hit[1] - top) > 0.05) failures.push(`${id} arrived at y=${hit[1]} floor top=${top}`);
      const clearance = ceilingClearance(scene, hit);
      if (clearance < 2) failures.push(`${id} headroom ${clearance}`);
      const furnishing = scene.props.find((prop) => prop.id === `${scene.sceneId}-furn-${room.id}`);
      const furnishingBottom = furnishing.position[1] - furnishing.size[1] / 2;
      if (Math.abs(furnishingBottom - top) > 0.02) failures.push(`${id} furnishing bottom ${furnishingBottom} floor ${top}`);
    }
    const elevated = FUNCTIONAL_WINGS[slug].rooms.filter((room) => room.floorY > 0.3);
    if (elevated.length) {
      const start = hits.get(`${scene.sceneId}-${elevated[0].id}`);
      const back = explore({ ...scene, spawn: start }, scene.spawn);
      if (!back.grounded) failures.push(`${slug} has no walked return to the ground`);
    }
  }
  assert.deepEqual(failures, []);
});

test('the chase camera rises with the gallery floor and direct navigation stays separate', () => {
  const floor = WORLD_GRAPH['gary-wing'].props.find((prop) => prop.id === 'gary-wing-room-floor-showcase-gallery');
  const ground = chaseCameraPosition([floor.position[0], 0, floor.position[2]], 0);
  const upstairs = chaseCameraPosition(floor.position, 0);
  assert.ok(upstairs[1] - ground[1] > 2);
  const direct = fs.readFileSync(path.join(ROOT, 'apps/mlv-web/src/world/AccessibilityDirectNav.tsx'), 'utf8');
  assert.match(direct, /Accessible direct navigation/);
  const gaza = WORLD_GRAPH['gaza-wing'];
  const graham = WORLD_GRAPH['graham-land-wing'];
  assert.match(gaza.props.find((prop) => prop.id.endsWith('-truth-sign')).label, /Not a permanent campus/);
  assert.match(graham.props.find((prop) => prop.id.endsWith('-truth-sign')).label, /Not a WAIKE Antarctic station/);
  assert.equal(gaza.props.some((prop) => prop.kind === 'ramp' || prop.kind === 'stair'), false);
});
