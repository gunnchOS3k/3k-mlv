import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { AVATAR_COLLISION_RADIUS, resolveMovementXZ } from '../../apps/mlv-web/src/world/CollisionWorld.ts';
import { nearestInteractable } from '../../apps/mlv-web/src/world/ProximitySystem.ts';
import { GHANA_NUBUKE_STUDY, restoreGhanaGalleryPosition } from '../../apps/mlv-web/src/world/campusInteriors.mjs';
import { WORLD_GRAPH } from '../../apps/mlv-web/src/world/worldGraph.mjs';

const scene = WORLD_GRAPH['ghana-gallery'];

test('the original study model projects only the recorded qualitative Nubuke relationships', () => {
  const record = JSON.parse(readFileSync(new URL('../../data/locations/v1/records/heritage_nubuke.json', import.meta.url)));
  const topology = record.claims.find(claim => claim.claim_id === 'nubuke.topology');
  assert.deepEqual(topology.source_ids, ['S-NUBUKE-ARCHITECT', 'S-NUBUKE-FOUNDATION']);
  assert.match(topology.claim_text, /Raised gallery, central garden\/almond tree, reused bungalow, and shaded outdoor/);
  assert.equal(record.coordinate_frame.metric_accuracy_status, 'unverified');
  assert.ok(scene.provenance.includes(GHANA_NUBUKE_STUDY.source));
  assert.equal(scene.truth.affiliationClaim, false);
  assert.equal(scene.truth.stylizedNotSurveyed, true);
  assert.equal(scene.truth.coordinates, null);
  const fixtures = new Map(scene.props.map(prop => [prop.id, prop]));
  assert.ok(fixtures.get('ghana-gallery-program-0').label.includes('Hybrid recording studio'));
  assert.ok(!fixtures.has('ghana-gallery-feature'));
  const garden = fixtures.get('nubuke-garden');
  const gallery = fixtures.get('nubuke-raised-gallery');
  const bungalow = fixtures.get('nubuke-reused-bungalow');
  const canopy = fixtures.get('nubuke-shaded-programme');
  assert.ok(gallery.position[1] > bungalow.position[1]);
  assert.ok(gallery.position[2] < garden.position[2] && garden.position[2] < bungalow.position[2]);
  assert.ok(canopy.position[1] > bungalow.position[1]);
  const { desk } = GHANA_NUBUKE_STUDY;
  const box = scene.collisions.find(item => item.id === desk.id + '-collision');
  assert.deepEqual(box.min, desk.position.map((value, axis) => value - desk.size[axis] / 2));
  assert.deepEqual(box.max, desk.position.map((value, axis) => value + desk.size[axis] / 2));
});

test('collision-aware travel reaches the study, existing program and reciprocal orientation portal', () => {
  const queue = [scene.spawn];
  const visited = new Set();
  const reached = new Set();
  for (let index = 0; index < queue.length; index++) {
    const from = queue[index];
    const key = [0, 2].map(axis => Math.round((from[axis] - scene.spawn[axis]) / 0.30)).join(',');
    if (visited.has(key)) continue;
    visited.add(key);
    const near = nearestInteractable(from, scene.interactables);
    if (near) reached.add(near.id);
    for (const [dx, dz] of [[0.30, 0], [-0.30, 0], [0, 0.30], [0, -0.30]]) {
      if (Math.abs(from[0] + dx) > 5.75 || Math.abs(from[2] + dz) > 5.75) continue;
      const next = resolveMovementXZ(from, dx, dz, scene.collisions);
      if (Math.hypot(next[0] - from[0], next[2] - from[2]) > 0.15) queue.push(next);
    }
  }
  for (const item of scene.interactables) assert.ok(reached.has(item.id), item.id);
  const [exit] = scene.portals;
  assert.equal(exit.to, 'ghana-lobby');
  assert.ok(WORLD_GRAPH[exit.to].portals.some(peer => peer.id === exit.reciprocalId));
  const study = scene.interactables.find(item => item.id === 'ghana-nubuke-study');
  assert.deepEqual([study.capability, study.destination, study.accessPolicy],
    ['GALLERY_EXHIBIT', '#campus-nubuke-heritage', 'PUBLIC']);
  const panel = readFileSync(new URL('../../apps/mlv-web/src/campus/NubukeHeritageExperience.tsx', import.meta.url), 'utf8');
  const campus = readFileSync(new URL('../../apps/mlv-web/src/campus/DigitalCampus.tsx', import.meta.url), 'utf8');
  const shell = readFileSync(new URL('../../apps/mlv-web/src/App.tsx', import.meta.url), 'utf8');
  assert.match(panel, /embed === 'campus' \? 'campus-nubuke-heritage' : undefined\} tabIndex=\{-1\}/);
  assert.match(campus, /slug === 'ghana' && <NubukeHeritageExperience/);
  assert.match(shell, /route.kind === 'scene' && campusSlug && <DigitalCampus/);
  assert.match(shell, /onGallery=\{\(destination\) => openGalleryPanel/);
});

test('Ghana-only position recovery frees an older save inside the study table', () => {
  const blocked = [4.05, 0, -0.8];
  const safe = [0, 0, 0];
  assert.deepEqual(restoreGhanaGalleryPosition(scene, blocked, AVATAR_COLLISION_RADIUS), scene.spawn);
  assert.deepEqual(restoreGhanaGalleryPosition(scene, [7, 0, 0], AVATAR_COLLISION_RADIUS), scene.spawn);
  assert.equal(restoreGhanaGalleryPosition(scene, safe, AVATAR_COLLISION_RADIUS), safe);
  for (const id of ['gary-learning', 'ghana-learning', 'gallery-local', 'home-office']) {
    assert.equal(restoreGhanaGalleryPosition(WORLD_GRAPH[id], blocked, AVATAR_COLLISION_RADIUS), blocked);
  }
  const runtime = readFileSync(new URL('../../apps/mlv-web/src/world/WorldRuntime.tsx', import.meta.url), 'utf8');
  assert.match(runtime, /restoreGhanaGalleryPosition\(target, campus, AVATAR_COLLISION_RADIUS\)/);
  for (const path of ['returnContext.avatarPosition', 'decision.arrivalPosition', 'saved.avatarPosition']) {
    assert.ok(runtime.includes(`setPos(restorePosition(${path}))`));
  }
});
