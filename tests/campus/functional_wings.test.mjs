import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CAMPUS_SPECS, WORLD_GRAPH } from '../../apps/mlv-web/src/world/worldGraph.mjs';
import { WING_ARCHITECTURE_CLASS, WING_INTERIORS, wingMeasurements } from '../../apps/mlv-web/src/world/functionalWings.mjs';
import { resolveMovementXZ } from '../../apps/mlv-web/src/world/CollisionWorld.ts';
import { nearestInteractable } from '../../apps/mlv-web/src/world/ProximitySystem.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ARRAY_FIELDS = [
  'source_requirements', 'design_interpretations', 'building_typologies', 'public_realm',
  'circulation', 'landscape_infrastructure', 'specialist_spaces',
];

function architecture(slug) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, `data/campus/v4/${slug}.architecture.json`), 'utf8'));
}

function sourceStrings(slug) {
  const doc = architecture(slug);
  return new Set(ARRAY_FIELDS.flatMap((field) => doc[field] || []));
}

function overlaps(a, b) {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

function reachable(scene) {
  const visits = [scene.spawn];
  const seen = new Set();
  const reached = new Set();
  for (let i = 0; i < visits.length; i += 1) {
    const point = visits[i];
    const key = [0, 2].map((axis) => Math.round(point[axis] / 0.25)).join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    if (Math.abs(point[0]) > 5.6 || Math.abs(point[2]) > 5.6) continue;
    const action = nearestInteractable(point, scene.interactables);
    if (action) reached.add(action.id);
    for (const [dx, dz] of [[0.28, 0], [-0.28, 0], [0, 0.28], [0, -0.28]]) {
      const next = resolveMovementXZ(point, dx, dz, scene.collisions);
      if (Math.hypot(next[0] - point[0], next[2] - point[2]) > 0.12) visits.push(next);
    }
  }
  return reached;
}

test('catalog rows stay a catalog and are not counted as built rooms', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/campus/7gc-campus-source-manifest.json'), 'utf8'));
  let rows = 0;
  let rooms = 0;
  const walk = (value) => {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }
    if (typeof value.kind === 'string' && (value.id || value.key || value.label)) {
      rows += 1;
      if (value.kind === 'ROOM') rooms += 1;
    }
    Object.values(value).forEach(walk);
  };
  walk(manifest);
  assert.equal(rows, 473);
  assert.equal(rooms, 303);
  assert.equal(CAMPUS_SPECS.length * WING_INTERIORS.length, 28);
  const recorded = JSON.parse(fs.readFileSync(path.join(ROOT, 'artifacts/campus/v4/FUNCTIONAL_WING_MEASUREMENTS_20261215.json'), 'utf8'));
  assert.equal(recorded.enclosedFunctionalRooms, 28);
  assert.equal(recorded.sharedZoneInteriors, 35);
  assert.equal(recorded.measuredReconstruction, false);
  assert.deepEqual(recorded.campuses.map((campus) => campus.campus), CAMPUS_SPECS.map((campus) => campus.slug));
});

test('each campus wing is four separated brief rooms on a corridor', () => {
  for (let i = 0; i < WING_INTERIORS.length; i += 1) {
    for (let j = i + 1; j < WING_INTERIORS.length; j += 1) {
      assert.equal(overlaps(WING_INTERIORS[i], WING_INTERIORS[j]), false);
    }
  }
  const preservedLobby = ['gary-arrival:-2.8,0,-3.7', 'gary-learning:-1.4,0,-3.7', 'gary-research:0,0,-3.7', 'gary-gallery:1.4,0,-3.7', 'gary-community:2.8,0,-3.7'];
  const lobbyDoors = WORLD_GRAPH['gary-lobby'].portals.filter((portal) => portal.to !== 'gary-wing').map((portal) => `${portal.to}:${portal.position.join(',')}`);
  assert.deepEqual(lobbyDoors, preservedLobby);

  for (const campus of CAMPUS_SPECS) {
    const scene = WORLD_GRAPH[`${campus.slug}-wing`];
    const allowed = sourceStrings(campus.slug);
    assert.equal(scene.spatialClass, WING_ARCHITECTURE_CLASS);
    assert.equal(scene.measuredReconstruction, false);
    assert.equal(scene.truth.coordinates, null);
    assert.equal(scene.truth.affiliationClaim, false);
    assert.equal(scene.truth.stylizedNotSurveyed, true);
    assert.ok(scene.portals.some((portal) => portal.to === `${campus.slug}-lobby`));
    assert.ok(WORLD_GRAPH[`${campus.slug}-lobby`].portals.some((portal) => portal.to === scene.sceneId));
    const roomProps = scene.props.filter((prop) => prop.id.includes('-room-floor-'));
    assert.equal(roomProps.length, 4);
    const traces = new Set(roomProps.map((prop) => prop.trace));
    assert.equal(traces.size, 4);
    for (const prop of scene.props.filter((prop) => prop.trace)) {
      assert.ok(allowed.has(prop.trace), `${scene.sceneId} ${prop.trace}`);
      assert.equal(prop.architectureClass, WING_ARCHITECTURE_CLASS);
    }
    const walls = scene.collisions.filter((box) => box.id.includes('-jamb-') || box.id.includes('-divider-') || box.id.includes('-cap-'));
    assert.ok(walls.length >= 8, `${scene.sceneId} partitions`);
    const reached = reachable(scene);
    for (const item of scene.interactables) assert.ok(reached.has(item.id), `${scene.sceneId} reaches ${item.id}`);
    const measure = wingMeasurements(campus.slug);
    assert.equal(measure.rooms.length, 4);
    assert.ok(measure.corridorClearWidthM > 2.5);
    for (const room of measure.rooms) {
      assert.ok(room.widthM > 3 && room.depthM > 3, room.id);
      assert.equal(room.clearHeightM, 2.55);
    }
  }
});

test('Gaza and Graham Land wings keep their truth limits', () => {
  const gaza = WORLD_GRAPH['gaza-wing'];
  const graham = WORLD_GRAPH['graham-land-wing'];
  assert.equal(gaza.truth.noPermanentCampusClaim, true);
  assert.equal(gaza.truth.suppressSensitiveCoordinates, true);
  assert.equal(graham.truth.noWaikeOwnedStationClaim, true);
  assert.equal(graham.truth.externalReferencesRemainExternal, true);
  assert.match(gaza.props.find((prop) => prop.id.endsWith('-truth-sign')).label, /Not a permanent campus/);
  assert.match(graham.props.find((prop) => prop.id.endsWith('-truth-sign')).label, /Not a WAIKE Antarctic station/);
  assert.equal(gaza.props.some((prop) => /station|permanent campus exists/i.test(prop.label || '')), false);
});
