import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { gamepadButtonEdges, nextGamepadFrame } from '../../apps/mlv-web/src/world/GamepadControls.ts';
import {
  accessibleInteractionName,
  announcementForDestination,
  controllerPromptGlyph,
  focusReturnTarget,
  shouldAcceptActivation,
  trackWorldMovementKey,
  worldKeyboardAllowed,
} from '../../apps/mlv-web/src/world/interactionFocus.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const neutral = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, interact: false, back: false, menu: false };

test('a destination is announced once and named, with a controller glyph only for a connected pad', () => {
  const first = announcementForDestination('', 'portal-home-yard-to-home-living', 'Enter the Living Room');
  assert.equal(first.text, 'Enter the Living Room available');
  assert.equal(announcementForDestination(first.id, first.id, 'Enter the Living Room').text, '');
  assert.equal(announcementForDestination(first.id, 'portal-home-living-to-home-yard', 'Step into the Yard').text, 'Step into the Yard available');
  assert.equal(accessibleInteractionName('ENTER', 'Enter the Living Room'), 'ENTER Enter the Living Room');
  assert.equal(accessibleInteractionName('ENTER', 'Enter the Living Room').toLowerCase().includes('interact'), false);
  assert.equal(controllerPromptGlyph(false), '');
  assert.equal(controllerPromptGlyph(true), 'A');
});

test('one gamepad press fires once across hold, disconnect, and reconnect', () => {
  const held = { ...neutral, interact: true };
  const connected = nextGamepadFrame(null, held);
  assert.deepEqual(connected.edges, { interactPressed: false, backPressed: false, menuPressed: false });
  assert.equal(connected.connected, true);
  const stillHeld = nextGamepadFrame(connected.nextPrevious, held);
  assert.equal(stillHeld.edges.interactPressed, false);
  const released = nextGamepadFrame(stillHeld.nextPrevious, neutral);
  const pressed = nextGamepadFrame(released.nextPrevious, held);
  assert.equal(pressed.edges.interactPressed, true);
  assert.equal(nextGamepadFrame(pressed.nextPrevious, held).edges.interactPressed, false);
  const disconnected = nextGamepadFrame(pressed.nextPrevious, null);
  assert.equal(disconnected.connected, false);
  assert.equal(disconnected.edges.interactPressed, false);
  assert.equal(nextGamepadFrame(disconnected.nextPrevious, held).edges.interactPressed, false);
  const menu = nextGamepadFrame(neutral, { ...neutral, menu: true });
  assert.equal(menu.edges.menuPressed, true);
  assert.equal(nextGamepadFrame(menu.nextPrevious, { ...neutral, menu: true }).edges.menuPressed, false);
  assert.equal(gamepadButtonEdges(neutral, { ...neutral, back: true }).backPressed, true);
});

test('the same doorway cannot transition twice from one press', () => {
  const first = shouldAcceptActivation(null, 'portal-home-yard-to-home-living', 1000);
  assert.equal(first.accept, true);
  const repeat = shouldAcceptActivation(first.stamp, 'portal-home-yard-to-home-living', 1200);
  assert.equal(repeat.accept, false);
  const otherDoor = shouldAcceptActivation(repeat.stamp, 'portal-home-living-to-home-yard', 1300);
  assert.equal(otherDoor.accept, true);
  const later = shouldAcceptActivation(otherDoor.stamp, 'portal-home-living-to-home-yard', 1700);
  assert.equal(later.accept, true);
});

test('closing a surface prefers the prompt, then the opener, then the world heading', () => {
  assert.equal(focusReturnTarget({ promptAvailable: true, openerAvailable: true, headingAvailable: true }), 'prompt');
  assert.equal(focusReturnTarget({ promptAvailable: false, openerAvailable: true, headingAvailable: true }), 'opener');
  assert.equal(focusReturnTarget({ promptAvailable: false, openerAvailable: false, headingAvailable: true }), 'heading');
  assert.equal(focusReturnTarget({ promptAvailable: false, openerAvailable: false, headingAvailable: false }), 'none');
});

test('world keys leave native editors, WAIKE, ARIA widgets and browser shortcuts alone', () => {
  const widget = selector => ({
    closest: query => query.split(', ').includes(selector) ? {} : null,
  });
  const world = widget('[data-world-runtime]');
  const doc = { hidden: false, hasFocus: () => true, activeElement: world };
  const event = { key: 'ArrowLeft', target: world };
  assert.equal(worldKeyboardAllowed(event, doc), true);
  for (const selector of ['input', 'textarea', 'select', '.mlv-waike-panel', '[role="textbox"]', '[role="tablist"]', '[role="dialog"]', 'button']) {
    assert.equal(worldKeyboardAllowed(event, { ...doc, activeElement: widget(selector) }), false, selector);
    assert.equal(worldKeyboardAllowed({ ...event, composedPath: () => [widget(selector), world] }, doc), false, selector);
  }
  assert.equal(worldKeyboardAllowed({ ...event, target: { ...world, isContentEditable: true } }, doc), false);
  for (const flag of ['defaultPrevented', 'isComposing', 'ctrlKey', 'altKey', 'metaKey']) {
    assert.equal(worldKeyboardAllowed({ ...event, [flag]: true }, doc), false, flag);
  }
  assert.equal(worldKeyboardAllowed({ ...event, keyCode: 229 }, doc), false);
  assert.equal(worldKeyboardAllowed(event, { ...doc, hidden: true }), false);
  assert.equal(worldKeyboardAllowed(event, { ...doc, hasFocus: () => false }), false);
});

test('focus or navigation clears held movement and a repeating key cannot replay it', () => {
  const held = new Set();
  assert.equal(trackWorldMovementKey(held, { key: 'W', repeat: false }), true);
  assert.deepEqual([...held], ['w']);
  held.clear();
  assert.equal(trackWorldMovementKey(held, { key: 'W', repeat: true }), true);
  assert.deepEqual([...held], []);
  assert.equal(trackWorldMovementKey(held, { key: ' ', repeat: false }), false);
  assert.equal(trackWorldMovementKey(held, { key: 'ArrowDown', repeat: false }), true);
  assert.deepEqual([...held], ['arrowdown']);
});

test('world runtime keeps one gamepad poll, direct routes, and reduced motion', () => {
  const runtime = readFileSync(path.join(ROOT, 'apps/mlv-web/src/world/WorldRuntime.tsx'), 'utf8');
  const prompt = readFileSync(path.join(ROOT, 'apps/mlv-web/src/world/InteractionPrompt.tsx'), 'utf8');
  const panel = readFileSync(path.join(ROOT, 'apps/mlv-web/src/campus/WaikeLearningPanel.tsx'), 'utf8');
  const pad = readFileSync(path.join(ROOT, 'apps/mlv-web/src/world/GamepadControls.ts'), 'utf8');
  assert.match(runtime, /nextGamepadFrame\(previousPad\.current, readGamepad\(\)\)/);
  assert.match(runtime, /sceneHash/);
  assert.match(runtime, /Reduced motion/);
  assert.doesNotMatch(prompt, /autoFocus/);
  assert.match(prompt, /aria-label=\{name\}/);
  assert.match(prompt, /role="status"/);
  assert.match(prompt, /minHeight: 44/);
  assert.match(panel, /useSurfaceFocus/);
  assert.match(panel, /data-surface-heading/);
  assert.match(pad, /navigator\.getGamepads/);
  const pollStart = runtime.indexOf('const step = nextGamepadFrame');
  const pollEnd = runtime.indexOf('}, []);', pollStart);
  const poll = runtime.slice(pollStart, pollEnd);
  assert.equal(poll.includes('writeDestinationHistory'), false);
  assert.equal(poll.includes('setSceneId'), false);
  assert.doesNotMatch(runtime, /promptRef/);
});
