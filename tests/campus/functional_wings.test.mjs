import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CAMPUS_SPECS, WORLD_GRAPH } from '../../apps/mlv-web/src/world/worldGraph.mjs';
import { WING_ARCHITECTURE_CLASS, wingMeasurements, wingRoomsOverlap, wingProgram } from '../../apps/mlv-web/src/world/functionalWings.mjs';
import { resolveLocomotion } from '../../apps/mlv-web/src/world/CollisionWorld.ts';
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

function reachable(scene) {
  const surfaces = scene.walkSurfaces || [];
  const visits = [scene.spawn];
  const seen = new Set();
  const reached = new Set();
  for (let i = 0; i < visits.length && i < 60000; i += 1) {
    const point = visits[i];
    const key = [0, 1, 2].map((axis) => Math.round(point[axis] / (axis === 1 ? 0.16 : 0.34))).join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    if (Math.abs(point[0]) > 6.4 || Math.abs(point[2]) > 6.2) continue;
    const action = nearestInteractable(point, scene.interactables);
    if (action) reached.add(action.id);
    for (const [dx, dz] of [[0.34, 0], [-0.34, 0], [0, 0.34], [0, -0.34]]) {
      const next = resolveLocomotion(point, dx, dz, scene.collisions, surfaces);
      if (Math.hypot(next[0] - point[0], next[1] - point[1], next[2] - point[2]) > 0.08) visits.push(next);
    }
  }
  return reached;
}

function signature(measure) {
  return measure.rooms
    .map((room) => `${room.widthM}x${room.depthM}x${room.clearHeightM}`)
    .sort()
    .join('|');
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
  const live = CAMPUS_SPECS.map((campus) => wingMeasurements(campus.slug));
  const enclosed = live.reduce((sum, campus) => sum + campus.rooms.length, 0);
  assert.ok(enclosed > 28);
  assert.notEqual(enclosed, 473);
  assert.notEqual(enclosed, 303);
  const recorded = JSON.parse(fs.readFileSync(path.join(ROOT, 'artifacts/campus/v4/FUNCTIONAL_WING_MEASUREMENTS_20261216.json'), 'utf8'));
  assert.equal(recorded.enclosedFunctionalRooms, enclosed);
  assert.equal(recorded.sharedZoneInteriors, 35);
  assert.equal(recorded.measuredReconstruction, false);
  assert.equal(recorded.identicalBoxRejected, true);
  assert.deepEqual(recorded.campuses, live);
});

test('each campus wing is its own brief program, not one shared box', () => {
  const preservedLobby = ['gary-arrival:-2.8,0,-3.7', 'gary-learning:-1.4,0,-3.7', 'gary-research:0,0,-3.7', 'gary-gallery:1.4,0,-3.7', 'gary-community:2.8,0,-3.7'];
  const lobbyDoors = WORLD_GRAPH['gary-lobby'].portals.filter((portal) => portal.to !== 'gary-wing').map((portal) => `${portal.to}:${portal.position.join(',')}`);
  assert.deepEqual(lobbyDoors, preservedLobby);

  const signatures = new Map();
  const widths = new Set();
  const kinds = new Set();
  for (const campus of CAMPUS_SPECS) {
    const scene = WORLD_GRAPH[`${campus.slug}-wing`];
    const program = wingProgram(campus.slug);
    const allowed = sourceStrings(campus.slug);
    assert.equal(wingRoomsOverlap(campus.slug), false, campus.slug);
    assert.equal(scene.spatialClass, WING_ARCHITECTURE_CLASS);
    assert.equal(scene.measuredReconstruction, false);
    assert.equal(scene.truth.coordinates, null);
    assert.equal(scene.truth.affiliationClaim, false);
    assert.equal(scene.truth.stylizedNotSurveyed, true);
    assert.ok(scene.portals.some((portal) => portal.to === `${campus.slug}-lobby`));
    assert.ok(WORLD_GRAPH[`${campus.slug}-lobby`].portals.some((portal) => portal.to === scene.sceneId));
    const roomProps = scene.props.filter((prop) => prop.id.includes('-room-floor-'));
    assert.equal(roomProps.length, program.rooms.length);
    const traces = new Set(roomProps.map((prop) => prop.trace));
    assert.equal(traces.size, program.rooms.length);
    for (const prop of scene.props.filter((prop) => prop.trace)) {
      assert.ok(allowed.has(prop.trace), `${scene.sceneId} ${prop.trace}`);
      assert.equal(prop.architectureClass, WING_ARCHITECTURE_CLASS);
    }
    const sources = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/gallery/v1/institution_sources.json'), 'utf8'));
    const cited = sources.sources.filter((source) => source.campus_slug === campus.slug).map((source) => source.institution);
    const labels = scene.props.filter((prop) => prop.kind === 'citation').map((prop) => prop.label).join('\n');
    assert.deepEqual(cited, program.citations.map((citation) => citation.institution));
    for (const name of cited) {
      assert.match(labels, new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      assert.match(labels, /Not a measured reconstruction/);
    }
    assert.equal(scene.props.some((prop) => prop.measuredReconstruction === true), false);
    const walls = scene.collisions.filter((box) => box.id.includes('-jamb-') || box.id.endsWith('-north-collision') || box.id.endsWith('-south-collision') || box.id.endsWith('-east-collision') || box.id.endsWith('-west-collision'));
    assert.ok(walls.length >= program.rooms.length * 3, `${scene.sceneId} partitions`);
    const reached = reachable(scene);
    for (const item of scene.interactables) assert.ok(reached.has(item.id), `${scene.sceneId} reaches ${item.id}`);
    const measure = wingMeasurements(campus.slug);
    const sign = signature(measure);
    assert.equal(signatures.has(sign), false, `${campus.slug} repeats ${sign}`);
    signatures.set(sign, campus.slug);
    widths.add(measure.corridorClearWidthM);
    kinds.add(measure.circulationKind);
    assert.ok(measure.corridorClearWidthM >= 1.5);
    const boxes = measure.rooms.filter((room) => room.widthM === 3.35 && room.depthM === 3.6 && room.clearHeightM === 2.55);
    assert.equal(boxes.length, 0, campus.slug);
    for (const room of measure.rooms) {
      assert.ok(Math.min(room.widthM, room.depthM) >= 1.5, room.id);
      assert.ok(Math.max(room.widthM, room.depthM) >= 2.2, room.id);
      assert.ok(room.widthM * room.depthM >= 4.4, room.id);
      assert.ok(room.capacity >= 2, room.id);
      assert.ok(room.doorWidthM >= 1.1, room.id);
      assert.notEqual(room.clearHeightM, undefined);
    }
  }
  assert.equal(signatures.size, CAMPUS_SPECS.length);
  assert.ok(widths.size >= 5);
  assert.equal(kinds.size, CAMPUS_SPECS.length);
  const gary = wingMeasurements('gary');
  const ghana = wingMeasurements('ghana');
  const guyana = wingMeasurements('guyana');
  const geelong = wingMeasurements('geelong');
  const gaza = wingMeasurements('gaza');
  const graham = wingMeasurements('graham-land');
  assert.equal(gary.floorCount, 2);
  assert.equal(gary.rooms.find((room) => room.id === 'showcase-gallery').floorIndex, 1);
  assert.equal(gary.rooms.find((room) => room.id === 'showcase-gallery').accessibility, 'stair');
  assert.equal(ghana.floorCount, 1);
  assert.equal(ghana.verticalAccess, 'level');
  assert.equal(guyana.verticalAccess, 'ramp');
  assert.equal(geelong.circulationKind, 'detached-sheds');
  assert.ok(geelong.rooms.find((room) => room.id === 'manufacturing').clearHeightM > 4.5);
  assert.equal(gaza.circulationKind, 'detached-modules');
  assert.ok(gaza.rooms.every((room) => room.accessibility === 'level'));
  assert.equal(graham.verticalAccess, 'ramp');
  assert.ok(graham.rooms.find((room) => room.id === 'gis').clearHeightM < 2.5);
  assert.notEqual(gaza.rooms.find((room) => room.id === 'quiet').capacity, gary.rooms.find((room) => room.id === 'showcase-gallery').capacity);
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
