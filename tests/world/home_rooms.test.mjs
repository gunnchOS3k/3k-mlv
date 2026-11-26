import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { AVATAR_COLLISION_RADIUS, resolveMovementXZ } from '../../apps/mlv-web/src/world/CollisionWorld.ts';
import { nearestInteractable } from '../../apps/mlv-web/src/world/ProximitySystem.ts';
import { privateHomeMedia, restoreHomePosition, visibleHomeInteractions } from '../../apps/mlv-web/src/world/homeInteriors.mjs';
import { sceneMinimap } from '../../apps/mlv-web/src/world/minimapLayout.mjs';
import { homePrivacyView } from '../../apps/mlv-web/src/world/vicinityDestinations.mjs';
import { WORLD_GRAPH } from '../../apps/mlv-web/src/world/worldGraph.mjs';

const fixturesByRoom = {
  'home-living': ['reading-sofa', 'bookcase'],
  'home-media': ['arcade-cabinet', 'media-console', 'listening-seat'],
  'home-office': ['project-desk', 'file-cabinet', 'reference-table'],
  'home-bedroom': ['bed-base', 'session-console'],
};

function reachableInteractions(scene) {
  const queue = [scene.spawn];
  const visited = new Set();
  const reached = new Set();
  for (let index = 0; index < queue.length; index += 1) {
    const position = queue[index];
    const key = [0, 2].map((axis) => Math.round((position[axis] - scene.spawn[axis]) / 0.28)).join(',');
    if (visited.has(key)) continue;
    visited.add(key);
    const closest = nearestInteractable(position, scene.interactables);
    if (closest) reached.add(closest.id);
    for (const [dx, dz] of [[0.28, 0], [-0.28, 0], [0, 0.28], [0, -0.28]]) {
      const next = resolveMovementXZ(position, dx, dz, scene.collisions);
      if (Math.hypot(next[0] - position[0], next[2] - position[2]) > 0.13) queue.push(next);
    }
    assert.ok(Math.abs(position[0]) <= 5.65 && Math.abs(position[2]) <= 5.65, key);
  }
  return reached;
}

test('Home rooms have program-specific collision solids and reachable real doors and stations', () => {
  for (const [id, fixtures] of Object.entries(fixturesByRoom)) {
    const scene = WORLD_GRAPH[id];
    const map = sceneMinimap(scene);
    assert.equal(scene.truth.affiliationClaim, false);
    assert.ok(!scene.props.some((prop) => prop.id === id + '-feature'));
    for (const fixture of fixtures) {
      const prop = scene.props.find(({ id: propId }) => propId === id + '-' + fixture);
      assert.ok(prop, fixture);
      const bounds = scene.collisions.find((box) => box.id === prop.id + '-collision');
      assert.deepEqual(bounds?.min, prop.position.map((value, axis) => value - prop.size[axis] / 2));
      assert.ok(map.program.some(({ id: markerId }) => markerId === prop.id), fixture);
    }
    const reached = reachableInteractions(scene);
    for (const item of scene.interactables) assert.ok(reached.has(item.id), item.id);
    for (const portal of scene.portals) {
      assert.ok(WORLD_GRAPH[portal.to].portals.some(({ id: peer }) => peer === portal.reciprocalId));
      const frame = scene.props.find(({ id: prop }) => prop === id + '-' + portal.id + '-lintel');
      assert.deepEqual([frame.position[0], frame.position[2]], [portal.position[0], portal.position[2]]);
      const marker = map.portals.find(({ id: prop }) => prop === portal.id);
      assert.deepEqual([marker.cx, marker.cy], [portal.position[0], portal.position[2]]);
    }
  }
  const frontRoom = WORLD_GRAPH['home-living'];
  assert.deepEqual(new Set(frontRoom.portals.map(({ to }) => to)),
    new Set(['home-yard', 'home-media', 'home-office', 'home-bedroom']));
  assert.equal(new Set(frontRoom.portals.map(({ position }) => position.join(','))).size, 4);
});

test('existing Home activities use their own stations and owner-only interactions stay private', () => {
  const activities = [
    ['home-media', 'home-media-first-party-dock', 'APP_LAUNCH', 'com.gunnchos.animeaggressors'],
    ['home-media', 'home-media-private-shelf', 'PRIVATE_FILE', 'home-private-media'],
    ['home-office', 'home-private-workbench', 'PRIVATE_FILE', 'home-private-workspace'],
    ['home-bedroom', 'home-bedroom-logoff', 'LOGOFF', undefined],
  ];
  for (const [sceneId, id, capability, destination] of activities) {
    const scene = WORLD_GRAPH[sceneId];
    const action = scene.interactables.find((item) => item.id === id);
    assert.equal(action.capability, capability);
    assert.equal(action.destination, destination);
    assert.equal(action.accessPolicy, 'PRIVATE');
    const available = visibleHomeInteractions(sceneId, scene.interactables, false);
    assert.equal(available.some((item) => item.id === id), capability !== 'PRIVATE_FILE');
    assert.equal(visibleHomeInteractions(sceneId, scene.interactables, true), scene.interactables);
    assert.ok(available.some((item) => item.targetScene === 'home-living'));
  }
  const gallery = WORLD_GRAPH['gallery-mine'];
  assert.equal(visibleHomeInteractions('gallery-mine', gallery.interactables, false), gallery.interactables);
});

test('formerly walkable points that now intersect Home furnishings recover from all world entry paths', () => {
  const scene = WORLD_GRAPH['home-office'];
  const occupied = [1.65, 0, -3.7];
  const safe = [0.25, 0, 0.25];
  assert.deepEqual(restoreHomePosition(scene, occupied, AVATAR_COLLISION_RADIUS), scene.spawn);
  assert.deepEqual(restoreHomePosition(scene, [8, 0, 0], AVATAR_COLLISION_RADIUS), scene.spawn);
  assert.deepEqual(restoreHomePosition(scene, [0, 1, 0], AVATAR_COLLISION_RADIUS), scene.spawn);
  assert.equal(restoreHomePosition(scene, safe, AVATAR_COLLISION_RADIUS), safe);
  assert.equal(restoreHomePosition(WORLD_GRAPH['gallery-mine'], occupied, AVATAR_COLLISION_RADIUS), occupied);
  const runtime = readFileSync(new URL('../../apps/mlv-web/src/world/WorldRuntime.tsx', import.meta.url), 'utf8');
  assert.match(runtime, /restoreHomePosition\(\s*target, restoreGalleryPosition/);
  for (const source of ['returnContext.avatarPosition', 'decision.arrivalPosition', 'saved.avatarPosition']) {
    assert.ok(runtime.includes(`setPos(restorePosition(${source}))`));
  }
});

test('the private media console admits only owned, live, private media and reuses the authorized viewer', () => {
  const node = { id: 'picture', owner_id: 'alice', kind: 'file', visibility: 'private', deleted_at: null, mime_type: 'image/png' };
  const nodes = [
    node,
    { ...node, id: 'music', mime_type: 'audio/opus' },
    { ...node, id: 'video', mime_type: 'VIDEO/WEBM' },
    { ...node, id: 'published', visibility: 'public' },
    { ...node, id: 'shared', visibility: 'shared' },
    { ...node, id: 'deleted', deleted_at: '2026-11-26' },
    { ...node, id: 'other', owner_id: 'bob' },
    { ...node, id: 'project', kind: 'project' },
    { ...node, id: 'document', mime_type: 'text/html' },
  ];
  const owner = homePrivacyView({ viewerId: 'alice' });
  const visitor = homePrivacyView({ viewerId: 'alice', homeOwnerId: 'bob' });
  assert.deepEqual(privateHomeMedia(nodes, 'alice', owner.private_creations_visible).map(({ id }) => id),
    ['picture', 'music', 'video']);
  assert.deepEqual(privateHomeMedia(nodes, 'alice', visitor.private_creations_visible), []);
  assert.deepEqual(privateHomeMedia(nodes, null, true), []);
  const app = readFileSync(new URL('../../apps/mlv-web/src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /showPrivateMedia = route\.scene_id === 'home-media' && homePrivacy\?\.private_creations_visible === true/);
  assert.match(app, /if \(!showPrivateMedia \|\| !workspaceSession\.current\(accountScope\)\) return;/);
  assert.match(app, /homeMedia\.map\(\(node\)[\s\S]+?handleOpen\(node\)/);
  assert.match(app, /workspaceSession\.current\(accountScope\) && request === viewerRequest\.current\) setViewer/);
});
