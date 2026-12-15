import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('../..', import.meta.url)));
const read = (rel) => readFileSync(join(root, rel), 'utf8');

const BRIEFS = {
  'B-GARY': ['WAIKE Gary UPNOW — Campus Urban Planning Brief (1)(3).pdf', '7d7a21e64360946e1404c2114982bf69e042e599670145f225e66882ffd5eac7'],
  'B-GHANA': ['WAIKE Ghana UPNOW — Campus Urban Planning Brief (1)(3).pdf', '1922546896f9e6eca7cacf9a3bd6124732c8a1ca66f67881ddf9eaf8f54a22bb'],
  'B-GUYANA': ['WAIKE Guyana UPNOW — Campus Urban Planning Brief (1)(3).pdf', 'f822d251514ddc1a8f59dbee98c3c3ba8e9bda966bb70949ed80ce5f61c29c65'],
  'B-GERMANY': ['WAIKE Germany UPNOW Campus Plan (1)(3).pdf', 'f9c56755433c929cf26f741344b04d60c08c2603ef86965a711578144d6884ef'],
  'B-GEELONG': ['WAIKE Geelong UPNOW Campus Plan (1)(3).pdf', '8afd6cf0059b3ffcb00d26bf097778381b841aa4e4fe85ff1ced8b9691f39dd2'],
  'B-GRAHAM': ['WAIKE Graham Land UPNOW (1)(3).pdf', '3191e791f4c7b15ca03ae3a4fb8eb1fc49525035aa92c7c2e44f6bd73e60cc41'],
  'B-GAZA': ['WAIKE Gaza UPNOW — Campus Urban Planning Brief (2).pdf', '96d851d181a0bf00124d3fba0a352c03f18130798509296f7808dfbf3130b3af'],
};

test('seven retained urban briefs still hash to the observation ledger', () => {
  const packet = '/Users/gunnchos/Downloads/3k_MLV_Fidelity_Plan 2/source_briefs';
  const obs = JSON.parse(read('data/locations/v1/source_observations.json'));
  for (const [id, [name, sha]] of Object.entries(BRIEFS)) {
    const row = obs.observations.find((item) => item.source_id === id);
    assert.equal(row.retained_file_sha256, sha);
    const bytes = readFileSync(join(packet, name));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), sha, name);
  }
});

test('site elevations use openings, doors, and framed exhibits instead of a single slab', () => {
  const facades = read('apps/mlv-web/src/three/architecture/facades.tsx');
  const modules = read('apps/mlv-web/src/three/architecture/modules.tsx');
  assert.match(facades, /export function WindowBay/);
  assert.match(facades, /export function EntryDoor/);
  assert.match(facades, /export function ExhibitFrame/);
  assert.match(modules, /WindowBay/);
  assert.match(modules, /EntryDoor/);
  assert.match(modules, /ExhibitFrame/);
  assert.match(modules, /PlantCluster/);
  assert.match(modules, /FacadeCourses/);
  assert.match(facades, /export function FacadeCourses/);
  assert.match(facades, /export function Chair/);
  assert.match(facades, /export function exhibitProvenance/);
  assert.match(modules, /language === 'shade'/);
  assert.doesNotMatch(modules, /rooms\.map/);
});

test('pilot story height stays walkable and exhibits cite the briefs', () => {
  const scenes = read('apps/mlv-web/src/three/architecture/scenes.ts');
  const facades = read('apps/mlv-web/src/three/architecture/facades.tsx');
  const geometry = read('apps/mlv-web/src/world/WorldGeometry.tsx');
  assert.match(scenes, /id: 'gary-hall'.*size: \[12, 4\.6, 4\.2\]/);
  assert.match(scenes, /scale: \[0\.92, 1, 0\.92\]/);
  assert.match(scenes, /language: 'shade'/);
  assert.match(facades, /B-GARY/);
  assert.match(facades, /No site coordinates|no site coordinates/);
  assert.match(facades, /no WAIKE Antarctic station/);
  assert.match(geometry, /function LabBench/);
  assert.match(geometry, /function TeachingBoard/);
  assert.match(geometry, /exhibitProvenance/);
});

test('walkable interiors assemble furniture and exhibits and keep home gallery campus routes', () => {
  const geometry = read('apps/mlv-web/src/world/WorldGeometry.tsx');
  const app = read('apps/mlv-web/src/App.tsx');
  assert.match(geometry, /function ExhibitProp/);
  assert.match(geometry, /function Desk/);
  assert.match(geometry, /'-gallery-'/);
  assert.match(geometry, /'-feature'/);
  assert.match(app, /navigateToScene\('home-yard'\)/);
  assert.match(app, /navigateToScene\('gallery-lobby'\)/);
  assert.match(app, /navigateToScene\('transit'\)/);
  assert.match(app, /CampusWorld/);
});

test('provenance lines cite briefs and refuse surveyed or Antarctic ownership claims', () => {
  const src = read('apps/mlv-web/src/three/architecture/CampusArchitecture.tsx');
  for (const id of ['B-GARY', 'B-GHANA', 'B-GUYANA', 'B-GEELONG', 'B-GERMANY', 'B-GAZA', 'B-GRAHAM']) {
    assert.match(src, new RegExp(id));
  }
  assert.match(src, /No site coordinates/);
  assert.match(src, /No WAIKE Antarctic station/);
  assert.match(src, /HUMAN_7GC_SPATIAL_FIDELITY_PASS=false/);
  assert.match(src, /PIXEL_7GC_CAMPUS_PASS=false/);
});
