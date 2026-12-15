import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { WORLD_GRAPH } from '../../apps/mlv-web/src/world/worldGraph.mjs';

const root = new URL('../..', import.meta.url);

test('the home threshold is a house, path, and door rather than one yard block', () => {
  const scene = WORLD_GRAPH['home-yard'];
  for (const id of ['home-yard-path', 'home-yard-door', 'home-yard-porch', 'home-yard-roof', 'home-yard-window-l', 'home-yard-mailbox']) {
    assert.ok(scene.props.some((prop) => prop.id === id), id);
  }
  assert.equal(scene.props.some((prop) => prop.id === 'home-yard-landmark'), false);
  assert.equal(scene.props.find((prop) => prop.id === 'home-yard-roof').shape, 'gable');
  const house = scene.collisions.find((box) => box.id === 'home-yard-house-collision');
  assert.ok(house);
  assert.equal(scene.spawn[0] >= house.min[0] && scene.spawn[0] <= house.max[0] && scene.spawn[2] >= house.min[2] && scene.spawn[2] <= house.max[2], false);
});

test('campus galleries do not reuse the shared center feature or the learning window pair', () => {
  const geometry = readFileSync(new URL('apps/mlv-web/src/world/WorldGeometry.tsx', root), 'utf8');
  assert.match(geometry, /function GalleryHang/);
  assert.match(geometry, /if \(gallery\) return <GalleryHang/);
  assert.match(geometry, /function LearningOpenings/);
  for (const slug of ['gary', 'ghana', 'guyana', 'geelong', 'germany', 'gaza', 'graham-land']) {
    const gallery = WORLD_GRAPH[`${slug}-gallery`];
    const learning = WORLD_GRAPH[`${slug}-learning`];
    assert.equal(gallery.props.some((prop) => prop.id.endsWith('-feature')), false, slug);
    assert.equal(learning.props.some((prop) => prop.id.endsWith('-feature')), false, slug);
    const galleryAt = gallery.props.filter((prop) => prop.id.includes('-program-')).map((prop) => prop.position.join(',')).join('|');
    const learningAt = learning.props.filter((prop) => prop.id.includes('-program-')).map((prop) => prop.position.join(',')).join('|');
    assert.notEqual(galleryAt, learningAt, slug);
  }
});

test('connectivity is a compact disclosure and provenance stays off the arrival axis', () => {
  const app = readFileSync(new URL('apps/mlv-web/src/App.tsx', root), 'utf8');
  const scenes = readFileSync(new URL('apps/mlv-web/src/three/architecture/scenes.ts', root), 'utf8');
  const arch = readFileSync(new URL('apps/mlv-web/src/three/architecture/CampusArchitecture.tsx', root), 'utf8');
  assert.match(app, /className="mlv-connectivity"/);
  assert.match(app, /describeOffline/);
  assert.doesNotMatch(app, /className="mlv-offline"/);
  assert.match(scenes, /id: 'gz-truth', position: \[6\.2, 0, 2\.4\]/);
  assert.match(scenes, /id: 'gl-truth', position: \[6\.2, 0, 2\.4\]/);
  assert.match(arch, /position=\{\[7\.4, 0, 3\.6\]\}/);
  assert.match(arch, /No site coordinates|no site coordinates|B-GAZA/);
  assert.match(arch, /No WAIKE Antarctic station/);
});
