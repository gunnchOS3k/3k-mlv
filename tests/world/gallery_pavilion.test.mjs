import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { AVATAR_COLLISION_RADIUS, resolveMovementXZ } from '../../apps/mlv-web/src/world/CollisionWorld.ts';
import { nearestInteractable } from '../../apps/mlv-web/src/world/ProximitySystem.ts';
import { galleryPanelId, restoreGalleryPosition } from '../../apps/mlv-web/src/world/galleryInteriors.mjs';
import { sceneMinimap } from '../../apps/mlv-web/src/world/minimapLayout.mjs';
import { WORLD_GRAPH } from '../../apps/mlv-web/src/world/worldGraph.mjs';

const wings = [
  ['gallery-local', 'context-desk', 'GALLERY_EXHIBIT', '#wing-local'],
  ['gallery-institution', 'provenance-rail', 'GALLERY_EXHIBIT', '#wing-rotating'],
  ['gallery-exchange', 'east-project-table', 'PUBLIC_FILE', 'gallery-exchange'],
  ['gallery-public', 'display-sill', 'PUBLIC_FILE', 'gallery-public'],
  ['gallery-mine', 'private-worktable', 'PRIVATE_FILE', 'my-gallery'],
];
const galleryIds = ['gallery-lobby', ...wings.map(([id]) => id)];
const movement = [[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]];

function walkableInteractions(scene) {
  const queue = [scene.spawn];
  const spots = new Set();
  const interactions = new Set();
  for (let index = 0; index < queue.length; index += 1) {
    const from = queue[index];
    const key = [0, 2].map((axis) => Math.round((from[axis] - scene.spawn[axis]) / 0.3)).join(',');
    if (spots.has(key)) continue;
    spots.add(key);
    const close = nearestInteractable(from, scene.interactables);
    if (close) interactions.add(close.id);
    for (const [dx, dz] of movement) {
      const x = from[0] + dx, z = from[2] + dz;
      if (Math.abs(x) > 5.75 || Math.abs(z) > 5.75) continue;
      const point = resolveMovementXZ(from, dx, dz, scene.collisions);
      if (Math.hypot(point[0] - from[0], point[2] - from[2]) > 0.15) queue.push(point);
    }
  }
  return interactions;
}

test('the active Pavilion implements distinct authored rooms, real solid objects, and reachability', () => {
  const sizes = new Set();
  for (const id of galleryIds) {
    const scene = WORLD_GRAPH[id];
    assert.equal(scene.truth.stylizedNotSurveyed, true);
    assert.equal(scene.truth.affiliationClaim, false);
    assert.equal(scene.truth.coordinates, null);
    assert.ok(!scene.props.some((prop) => prop.id === id + '-feature'));
    const fixtures = scene.props.filter(({ kind }) => kind === 'fixture' || kind === 'furniture');
    sizes.add(JSON.stringify(fixtures.map(({ position, size }) => [position, size])));
    assert.ok(fixtures.length >= 2, id);
    for (const prop of fixtures) {
      const box = scene.collisions.find((item) => item.id === prop.id + '-collision');
      assert.ok(box, `${id} ${prop.id}`);
      assert.deepEqual(box.min, prop.position.map((value, axis) => value - prop.size[axis] / 2));
      assert.deepEqual(box.max, prop.position.map((value, axis) => value + prop.size[axis] / 2));
    }
    const reached = walkableInteractions(scene);
    for (const interaction of scene.interactables) assert.ok(reached.has(interaction.id), interaction.id);
  }
  assert.equal(sizes.size, galleryIds.length);
});

test('Pavilion doors have aligned frames and minimap positions, with independent Home and Transit exits', () => {
  const lobby = WORLD_GRAPH['gallery-lobby'];
  const map = sceneMinimap(lobby);
  assert.equal(lobby.portals.length, 8);
  assert.equal(new Set(lobby.portals.map(({ position }) => position.join(','))).size, 8);
  assert.ok(lobby.portals.some(({ to }) => to === 'home-yard'));
  assert.ok(lobby.portals.some(({ to }) => to === 'transit'));
  for (const portal of lobby.portals) {
    const prefix = 'gallery-lobby-' + portal.id;
    const [x, , z] = portal.position;
    assert.deepEqual(map.portals.find((marker) => marker.id === portal.id), {
      id: portal.id, label: portal.label, cx: x, cy: z,
    });
    assert.ok(lobby.collisions.some((box) => box.id === prefix + '-post-a-collision'));
    assert.ok(lobby.collisions.some((box) => box.id === prefix + '-post-b-collision'));
    assert.ok(lobby.props.some((prop) => prop.id === prefix + '-lintel' && prop.label === portal.label));
    assert.ok(WORLD_GRAPH[portal.to].portals.some((peer) => peer.id === portal.reciprocalId));
  }
});

test('the wings route to the existing sourced, published, and owner-private surfaces', () => {
  const app = readFileSync(new URL('../../apps/mlv-web/src/App.tsx', import.meta.url), 'utf8');
  const gallery = readFileSync(new URL('../../apps/mlv-web/src/campus/GallerySite.tsx', import.meta.url), 'utf8');
  for (const [sceneId, fixture, expectedCapability, destination] of wings) {
    const scene = WORLD_GRAPH[sceneId];
    assert.ok(scene.props.some((prop) => prop.id === `${sceneId}-${fixture}`));
    const action = scene.interactables.find(({ capability }) => capability === expectedCapability);
    assert.equal(action.destination, destination);
    assert.equal(action.accessPolicy, sceneId === 'gallery-mine' ? 'PRIVATE' : 'PUBLIC');
    const heading = destination.startsWith('#') ? destination.slice(1) : galleryPanelId(destination);
    assert.ok(heading);
    assert.ok(gallery.includes(`id="${heading}" tabIndex={-1}`));
  }
  assert.equal(galleryPanelId('home-private-workspace'), null);
  assert.match(app, /onPublicFile=\{\(destination\) => openGalleryPanel\(galleryPanelId\(destination\)/);
  assert.match(app, /destination === 'my-gallery'\) \{\s*openGalleryPanel\(galleryPanelId\(destination\)\)/);
  assert.match(gallery, /publicGalleryAssets\(nodes\)/);
  assert.match(gallery, /node\.owner_id === actor\.id/);
});


test('old saved Gallery positions occupying new architecture recover to the authored entry', () => {
  const scene = WORLD_GRAPH['gallery-lobby'];
  const saved = [0, 0, -1];
  assert.deepEqual(restoreGalleryPosition(scene, saved, AVATAR_COLLISION_RADIUS), scene.spawn);
  assert.deepEqual(restoreGalleryPosition(scene, [8, 0, -1], AVATAR_COLLISION_RADIUS), scene.spawn);
  const retained = [-4.75, 0, -2];
  assert.equal(restoreGalleryPosition(scene, retained, AVATAR_COLLISION_RADIUS), retained);
  assert.equal(restoreGalleryPosition(WORLD_GRAPH.commons, saved, AVATAR_COLLISION_RADIUS), saved);
  const runtime = readFileSync(new URL('../../apps/mlv-web/src/world/WorldRuntime.tsx', import.meta.url), 'utf8');
  for (const source of ['returnContext.avatarPosition', 'decision.arrivalPosition', 'saved.avatarPosition']) {
    assert.ok(runtime.includes(`setPos(restorePosition(${source}))`));
  }
});
