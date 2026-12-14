import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { parseMlvDeepLink } from '../../packages/shared/src/deepLinks.js';
import { WORLD_GRAPH } from '../../apps/mlv-web/src/world/worldGraph.mjs';
import {
  PRIVATE_HOME_WARDROBE_ITEM,
  VICINITY_DESTINATIONS,
  beginnerPlaces,
  clearProtectedHomeOnIdentityChange,
  destinationForShortcut,
  destinationIdForScene,
  homePrivacyView,
  labelGalleryStop,
  ownWardrobeDisclosure,
  pushDestinationHistory,
  readHomeOwnerId,
  returnToPreviousDestination,
  unavailablePlaces,
  visitHomeHash,
  waikeConsoleHash,
} from '../../apps/mlv-web/src/world/vicinityDestinations.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const VIEWER = '11111111-1111-4111-8111-111111111111';
const OTHER = 'other-home-visitor';

function hasPortal(from, to) {
  return WORLD_GRAPH[from].portals.some((portal) => portal.to === to);
}

test('beginner destinations and advanced shortcuts share one route model', () => {
  assert.deepEqual(VICINITY_DESTINATIONS.map((destination) => destination.id), ['home', 'campus', 'gallery']);
  assert.equal(destinationForShortcut('H').entryScene, 'home-yard');
  assert.equal(destinationForShortcut('c').entryScene, 'transit');
  assert.equal(destinationForShortcut('g').entryScene, 'gallery-lobby');
  assert.equal(destinationForShortcut('w'), null);
  for (const destination of VICINITY_DESTINATIONS) {
    assert.equal(destinationIdForScene(destination.entryScene), destination.id);
    assert.equal(parseMlvDeepLink(destination.directHash).valid, true, destination.directHash);
    assert.equal(parseMlvDeepLink(destination.sceneHash).scene_id, destination.entryScene);
  }
  const places = beginnerPlaces('home-yard').map((place) => place.sceneId);
  assert.deepEqual(places, ['home-yard', 'home-living', 'home-media', 'home-office', 'home-bedroom']);
  assert.ok(beginnerPlaces('transit').some((place) => place.sceneId === 'gary-arrival'));
  assert.ok(beginnerPlaces('gallery-lobby').some((place) => place.sceneId === 'gallery-local'));
});

test('in-world doors connect Home, Campus, and Gallery in both directions', () => {
  assert.equal(hasPortal('home-yard', 'transit'), true);
  assert.equal(hasPortal('transit', 'home-yard'), true);
  assert.equal(hasPortal('home-yard', 'gallery-lobby'), true);
  assert.equal(hasPortal('gallery-lobby', 'home-yard'), true);
  assert.equal(hasPortal('gallery-lobby', 'transit'), true);
  assert.equal(hasPortal('transit', 'gallery-lobby'), true);
  assert.equal(WORLD_GRAPH['gary-learning'].interactables.some((item) => item.capability === 'WAIKE_LEARNER'), true);
});

test('direct campus and WAIKE hashes stay on the existing academic route', () => {
  const campus = parseMlvDeepLink('#/mlv/campus/gary');
  assert.equal(campus.valid, true);
  assert.equal(campus.campus_slug, 'gary');
  const waike = waikeConsoleHash('gary', 'courses');
  const assignments = waikeConsoleHash('ghana', 'assignments');
  assert.equal(parseMlvDeepLink(waike).kind, 'academic');
  assert.equal(waike, '#/mlv/academic/courses?campus=gary');
  assert.equal(assignments, '#/mlv/academic/assignments?campus=ghana');
  const withQuery = parseMlvDeepLink('#/mlv/scene/home-yard?homeOwner=other-home-visitor');
  assert.equal(withQuery.valid, true);
  assert.equal(withQuery.scene_id, 'home-yard');
  assert.equal(readHomeOwnerId(visitHomeHash(OTHER)), OTHER);
});

test('return walks back through destinations and does not invent a blank step', () => {
  let stack = [];
  stack = pushDestinationHistory(stack, { sceneId: 'home-yard', hash: '#/mlv/scene/home-yard' });
  stack = pushDestinationHistory(stack, { sceneId: 'transit', hash: '#/mlv/scene/transit' });
  stack = pushDestinationHistory(stack, { sceneId: 'gallery-lobby', hash: '#/mlv/scene/gallery-lobby' });
  const back = returnToPreviousDestination(stack);
  assert.equal(back.ok, true);
  assert.equal(back.place.sceneId, 'transit');
  const home = returnToPreviousDestination(back.stack);
  assert.equal(home.place.sceneId, 'home-yard');
  assert.equal(returnToPreviousDestination(home.stack).ok, false);
});

test('another home hides the viewer private WAIKE score and wardrobe record', () => {
  const wardrobe = ownWardrobeDisclosure();
  assert.equal(wardrobe.item_id, PRIVATE_HOME_WARDROBE_ITEM.id);
  assert.equal(wardrobe.model, null);
  assert.equal(wardrobe.capsule_avatar_replaced, false);
  assert.equal(wardrobe.finished_wardrobe, false);
  const own = homePrivacyView({
    viewerId: VIEWER,
    privateScore: '84',
    wardrobe,
  });
  assert.equal(own.private_score, '84');
  assert.equal(own.wardrobe.item_id, PRIVATE_HOME_WARDROBE_ITEM.id);
  const other = homePrivacyView({
    viewerId: VIEWER,
    homeOwnerId: OTHER,
    privateScore: '84',
    wardrobe,
  });
  assert.equal(other.visiting_other_home, true);
  assert.equal(other.private_score, null);
  assert.equal(other.wardrobe, null);
  assert.equal(other.private_creations_visible, false);
  assert.equal(other.protected_learner_cleared, true);
  assert.equal(clearProtectedHomeOnIdentityChange(VIEWER, OTHER, '84'), null);
  assert.equal(clearProtectedHomeOnIdentityChange(VIEWER, null, '84'), null);
  assert.equal(clearProtectedHomeOnIdentityChange(VIEWER, VIEWER, '84'), '84');
});

test('unavailable rooms stay truthful and unsourced gallery stops are labeled', () => {
  const wardrobe = unavailablePlaces('home-living').find((place) => place.id === 'wardrobe');
  assert.match(wardrobe.reason, /Shared racing shoes are unavailable/);
  assert.match(wardrobe.reason, /My avatar/);
  const museum = unavailablePlaces('gallery-lobby').find((place) => place.id === 'finished-museum');
  assert.match(museum.reason, /finished museum is not available/);
  assert.equal(labelGalleryStop({ title: 'Local Culture wing' }).label, 'not sourced');
  const sourced = labelGalleryStop({
    title: 'Gary Public Library',
    source_url: 'https://www.garypubliclibrary.org/indiana-room',
  });
  assert.equal(sourced.sourced, true);
  assert.equal(sourced.source_url, 'https://www.garypubliclibrary.org/indiana-room');
  const sources = JSON.parse(readFileSync(path.join(ROOT, 'data/gallery/v1/institution_sources.json'), 'utf8'));
  assert.ok(sources.sources.every((source) => labelGalleryStop(source).sourced));
});

test('the route control lives in the existing world runtime and the rigged avatar renders', () => {
  const app = readFileSync(path.join(ROOT, 'apps/mlv-web/src/App.tsx'), 'utf8');
  const runtime = readFileSync(path.join(ROOT, 'apps/mlv-web/src/world/WorldRuntime.tsx'), 'utf8');
  const avatar = readFileSync(path.join(ROOT, 'apps/mlv-web/src/world/CharacterAvatar.tsx'), 'utf8');
  assert.match(runtime, /VicinityRoute/);
  assert.match(runtime, /destinationForShortcut/);
  assert.match(app, /homePrivacyView/);
  assert.match(app, /navigateToScene\('home-yard'\)/);
  assert.doesNotMatch(avatar, /capsuleGeometry/);
  assert.match(avatar, /createAvatar\(look\)/);
  assert.match(avatar, /rig\.pose/);
  assert.doesNotMatch(runtime, /NeighborhoodWorld/);
});
