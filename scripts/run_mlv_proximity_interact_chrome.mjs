#!/usr/bin/env node
/**
 * In-world proximity walk for Home, Campus, and Gallery.
 * System Chrome only. Does not download a browser, bind 3001/5173, or launch Godot.
 * Pre-commit: the log name includes the running SHA and is not a commit-bound acceptance log.
 */
import { createHash } from 'node:crypto';
import { execSync, spawn } from 'node:child_process';
import { createWriteStream, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

import { createLocalMlvLearningHost } from '../packages/shared/src/campus/localMlvLearningHost.js';
import { startLocalMlvLearningServer } from '../packages/shared/src/campus/localMlvLearningServer.js';
import { WORLD_GRAPH } from '../apps/mlv-web/src/world/worldGraph.mjs';
import { visitHomeHash } from '../apps/mlv-web/src/world/vicinityDestinations.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(repoRoot, '../../../v1-completion-coordination-20261103/inbox');
const sha = (process.env.MLV_COMMIT_SHA || execSync('git rev-parse HEAD', { cwd: repoRoot, encoding: 'utf8' })).trim();
const chromeChannel = process.env.MLV_CHROME_CHANNEL || 'chrome';
const commitBound = process.env.MLV_PROXIMITY_COMMIT_BOUND === '1';
const evidenceTag = commitBound ? sha : `${sha}-precommit`;
const lines = [];
const log = (line) => {
  lines.push(String(line));
  process.stdout.write(`${line}\n`);
};

function listenersFor(port) {
  try {
    return execSync(`lsof -nP -iTCP:${port} -sTCP:LISTEN`, { encoding: 'utf8' });
  } catch (error) {
    return error.stdout?.toString?.() || '';
  }
}

function portFree(port) {
  return listenersFor(port).trim() === '';
}

function goalIn(sceneId, predicate) {
  const item = WORLD_GRAPH[sceneId].interactables.find(predicate);
  if (!item) throw new Error(`missing interactable in ${sceneId}`);
  return item;
}

const watched = [3001, 5173, 3929, 3930, 3931, 3932];
for (const port of watched) {
  const text = listenersFor(port).trim();
  log(text ? `listen ${port}: ${text.replace(/\s+/g, ' ').slice(0, 240)}` : `listen ${port}: free`);
}
if (!portFree(3001)) log('beatlink_3001_left_listening');
if (!portFree(5173)) log('beatlink_5173_left_listening');

let dfText = '';
try {
  dfText = execSync('df -k /System/Volumes/Data', { encoding: 'utf8' }).trim();
} catch (error) {
  dfText = `df_failed ${error.message}`;
}
log(`df_k ${dfText.replace(/\s+/g, ' ')}`);
const dfAvailKb = Number((dfText.split('\n').at(-1) || '').trim().split(/\s+/)[3]);
const dfAvailBytes = Number.isFinite(dfAvailKb) ? dfAvailKb * 1024 : null;
log(`df_avail_bytes ${dfAvailBytes ?? 'unknown'}`);
log('godot_launched false');
log('godot_reason web_runtime_already_moves_avatar_and_detects_proximity');

let hostPort = null;
let webPort = null;
for (let port = 3929; port < 3998; port += 2) {
  if (port === 3001 || port + 1 === 3001 || port === 5173 || port + 1 === 5173) continue;
  if (portFree(port) && portFree(port + 1)) {
    hostPort = port;
    webPort = port + 1;
    break;
  }
}
if (!hostPort) throw new Error('no free 39xx port pair');
log(`selected_ports learning=${hostPort} mlv-web=${webPort}`);

const host = createLocalMlvLearningHost({
  repoRoot,
  storeDir: join(repoRoot, '.local/mlv-proximity-interact'),
  identityMode: 'server-account',
  localSecret: 'local-dev-only',
});
const started = await startLocalMlvLearningServer(host, { port: hostPort, hostName: '127.0.0.1' });
const vite = spawn('pnpm', ['--filter', 'mlv-web', 'dev', '--', '--host', '127.0.0.1', '--port', String(webPort), '--strictPort'], {
  cwd: repoRoot,
  env: {
    ...process.env,
    VITE_MLV_WEB_PORT: String(webPort),
    VITE_LOCAL_MLV_LEARNING_URL: `http://127.0.0.1:${hostPort}`,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
const viteLog = createWriteStream(join(repoRoot, '.local/mlv-proximity-vite.log'));
vite.stdout.pipe(viteLog);
vite.stderr.pipe(viteLog);

const webBase = `http://127.0.0.1:${webPort}`;
async function waitForWeb() {
  const deadline = Date.now() + 90000;
  let last = 'not-started';
  while (Date.now() < deadline) {
    try {
      const res = await fetch(webBase);
      if (res.ok) return;
      last = String(res.status);
    } catch (error) {
      last = error.message;
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 400));
  }
  throw new Error(`mlv-web did not answer on ${webPort}: ${last}`);
}
await waitForWeb();
log(`mlv-web_ready ${webBase}`);

const shots = [];
async function shoot(page, name, locator) {
  const file = join(outDir, `MLV-PROXIMITY-CHROME-${evidenceTag}-${name}.png`);
  if (locator) await locator.screenshot({ path: file });
  else await page.screenshot({ path: file });
  const digest = createHash('sha256').update(readFileSync(file)).digest('hex');
  shots.push({ name, file, digest });
  log(`screenshot ${name} ${digest}`);
}

const browser = await chromium.launch({ channel: chromeChannel, headless: true });
const context = await browser.newContext({
  viewport: { width: 1280, height: 900 },
  hasTouch: true,
});
const page = await context.newPage();
page.on('pageerror', (error) => log(`pageerror ${error.message}`));
page.on('console', (msg) => {
  if (msg.type() === 'error') log(`console_error ${msg.text().slice(0, 300)}`);
});
let pass = false;
const releaseKeys = async () => {
  for (const key of ['w', 'a', 's', 'd', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
    await page.keyboard.up(key).catch(() => undefined);
  }
};

async function readPose() {
  return page.locator('[data-world-runtime="authoritative"]').evaluate((el) => ({
    scene: el.getAttribute('data-scene-id') || '',
    x: Number(el.getAttribute('data-avatar-x')),
    z: Number(el.getAttribute('data-avatar-z')),
    near: el.getAttribute('data-proximity') || '',
    capability: el.getAttribute('data-proximity-capability') || '',
  }));
}

async function blur() {
  await page.evaluate(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
  });
}

async function walkTo(sceneId, predicate, label) {
  const goal = goalIn(sceneId, predicate);
  const started = await readPose();
  const began = Date.now();
  let pose = started;
  while (Date.now() - began < 16000) {
    pose = await readPose();
    if (pose.scene === sceneId && predicate({ id: pose.near, capability: pose.capability, targetScene: pose.near })) {
      const moved = Math.hypot(pose.x - started.x, pose.z - started.z);
      if (moved < 0.35) throw new Error(`${label} reported proximity without avatar movement (${moved.toFixed(2)})`);
      log(`avatar_moved ${label} near=${pose.near} x=${pose.x} z=${pose.z} from_x=${started.x} from_z=${started.z}`);
      return pose;
    }
    const keys = [];
    if (goal.position[0] - pose.x > 0.28) keys.push('d');
    else if (pose.x - goal.position[0] > 0.28) keys.push('a');
    if (goal.position[2] - pose.z > 0.28) keys.push('s');
    else if (pose.z - goal.position[2] > 0.28) keys.push('w');
    if (!keys.length) keys.push('w');
    for (const key of keys) await page.keyboard.down(key);
    await page.waitForTimeout(140);
    for (const key of keys) await page.keyboard.up(key);
  }
  throw new Error(`${label} not in range scene=${pose.scene} near=${pose.near} x=${pose.x} z=${pose.z}`);
}

async function settle() {
  await releaseKeys();
  await page.waitForTimeout(220);
  return readPose();
}

try {
  await page.addInitScript(() => {
    sessionStorage.setItem('mlv.local_test_identity.active', 'true');
    sessionStorage.setItem('mlv.campus.active_room_catalog_track', 'HARDWARE_ENGINEERING');
  });
  await page.goto(`${webBase}/#/mlv/scene/home-yard`, { waitUntil: 'domcontentloaded' });
  const localIdentity = page.getByRole('button', { name: 'Enter local test identity' });
  if (await localIdentity.isVisible({ timeout: 8000 }).catch(() => false)) await localIdentity.click();
  await page.getByText('Welcome back').waitFor({ timeout: 120000 });
  await page.locator('[data-scene-id="home-yard"]').waitFor({ timeout: 30000 });
  await blur();

  const livingGoal = (item) => item.targetScene === 'home-living' || item.id === 'portal-home-yard-to-home-living';
  const yardReturn = (item) => item.targetScene === 'home-yard' || item.id === 'portal-home-living-to-home-yard';
  const homeNear = await walkTo('home-yard', livingGoal, 'home-living-door');
  await settle();
  const homePrompt = await page.locator('[data-interact-prompt]').innerText();
  log(`home_prompt ${homePrompt.replace(/\s+/g, ' ')}`);
  await shoot(page, 'home-door-prompt', page.locator('.mlv-world-canvas'));
  const departed = await settle();
  await page.keyboard.press('e');
  await page.locator('[data-scene-id="home-living"]').waitFor({ timeout: 10000 });
  const enteredLiving = await readPose();
  log(`interact_fired method=keyboard key=E from=${homeNear.scene} near=${homeNear.near} to=${enteredLiving.scene}`);
  await shoot(page, 'home-living', page.locator('.mlv-world-canvas'));
  await blur();
  await walkTo('home-living', yardReturn, 'home-return-door');
  await settle();
  await page.keyboard.press('e');
  await page.locator('[data-scene-id="home-yard"]').waitFor({ timeout: 10000 });
  await page.waitForTimeout(200);
  const returnedHome = await readPose();
  const homeDx = Math.abs(returnedHome.x - departed.x);
  const homeDz = Math.abs(returnedHome.z - departed.z);
  log(`home_return x=${returnedHome.x} z=${returnedHome.z} departed_x=${departed.x} departed_z=${departed.z} dx=${homeDx.toFixed(2)} dz=${homeDz.toFixed(2)}`);
  if (returnedHome.scene !== 'home-yard') throw new Error(`home return scene ${returnedHome.scene}`);
  if (homeDx > 0.25 || homeDz > 0.25) throw new Error('home return did not restore the doorway position');
  await shoot(page, 'home-returned', page.locator('.mlv-world-canvas'));
  const ownText = await page.locator('[data-home-privacy="own"]').innerText();
  if (!ownText.includes('item:mlv:private_home_note@v1')) throw new Error('own home did not show the wardrobe record before the other-home check');
  log('own_home_wardrobe_visible=true');

  await page.goto(`${webBase}/#/mlv/scene/transit`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-scene-id="transit"]').waitFor({ timeout: 30000 });
  await blur();
  await walkTo('transit', (item) => item.targetScene === 'gary-arrival' || item.id === 'portal-transit-to-gary-arrival', 'transit-gary-door');
  await settle();
  await page.keyboard.press('e');
  await page.locator('[data-scene-id="gary-arrival"]').waitFor({ timeout: 10000 });
  log('interact_fired method=keyboard key=E to=gary-arrival');
  await blur();
  await walkTo('gary-arrival', (item) => item.targetScene === 'gary-lobby' || item.id === 'portal-gary-arrival-to-gary-lobby', 'arrival-lobby-door');
  await settle();
  await page.keyboard.press('e');
  await page.locator('[data-scene-id="gary-lobby"]').waitFor({ timeout: 10000 });
  log('interact_fired method=keyboard key=E to=gary-lobby');
  await blur();
  await walkTo('gary-lobby', (item) => item.targetScene === 'gary-learning' || item.id === 'portal-gary-lobby-to-gary-learning', 'lobby-learning-door');
  await settle();
  await page.keyboard.press('e');
  await page.locator('[data-scene-id="gary-learning"]').waitFor({ timeout: 10000 });
  log('interact_fired method=keyboard key=E to=gary-learning');
  await blur();
  const waikeNear = await walkTo('gary-learning', (item) => item.capability === 'WAIKE_LEARNER' || item.id === 'gary-waike', 'waike-console');
  const waikePose = await settle();
  await shoot(page, 'campus-waike-prompt', page.locator('.mlv-world-canvas'));
  await page.locator('[data-interact-prompt] button').click();
  await page.getByRole('region', { name: 'WAIKE Academic Center' }).waitFor({ timeout: 30000 });
  const duringConsole = await readPose();
  if (duringConsole.scene !== 'gary-learning') throw new Error(`console replaced the learning scene with ${duringConsole.scene}`);
  const panelText = await page.locator('.mlv-waike-panel').innerText();
  if (!panelText.includes('HARDWARE_ENGINEERING')) throw new Error('WAIKE console lost the persisted catalog track');
  if (!panelText.includes('server-account')) throw new Error('WAIKE console was not the server-account panel');
  log(`interact_fired method=pointer click=prompt near=${waikeNear.near} scene_during_console=${duringConsole.scene} x=${duringConsole.x} z=${duringConsole.z}`);
  await shoot(page, 'campus-waike-console', page.getByRole('region', { name: 'WAIKE Academic Center' }));
  await page.getByRole('link', { name: 'Return to the saved world location' }).click();
  await page.locator('[data-scene-id="gary-learning"]').waitFor({ timeout: 10000 });
  await page.waitForTimeout(250);
  const afterWaike = await readPose();
  const waikeDx = Math.abs(afterWaike.x - waikePose.x);
  const waikeDz = Math.abs(afterWaike.z - waikePose.z);
  log(`campus_return x=${afterWaike.x} z=${afterWaike.z} dx=${waikeDx.toFixed(2)} dz=${waikeDz.toFixed(2)}`);
  if (afterWaike.scene !== 'gary-learning' || waikeDx > 0.25 || waikeDz > 0.25) {
    throw new Error('campus return lost the learning-studio position');
  }
  const trackAfter = await page.evaluate(() => sessionStorage.getItem('mlv.campus.active_room_catalog_track'));
  if (trackAfter !== 'HARDWARE_ENGINEERING') throw new Error(`track session changed to ${trackAfter}`);
  log('learner_track_persisted=HARDWARE_ENGINEERING');
  log('learner_token_persisted=false in-memory token was not minted');
  const keyboardLearningReturn = afterWaike;

  async function touchInteract(label) {
    const button = page.getByRole('button', { name: 'INTERACT', exact: true });
    const box = await button.boundingBox();
    if (!box) throw new Error(`${label} INTERACT control missing`);
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  }

  await page.goto(`${webBase}/#/mlv/scene/transit`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-scene-id="transit"]').waitFor({ timeout: 30000 });
  await blur();
  const beforeCampusStick = await readPose();
  const campusStick = page.getByRole('slider', { name: 'Move avatar' });
  const campusStickBox = await campusStick.boundingBox();
  if (!campusStickBox) throw new Error('campus move stick missing');
  const campusTouchClient = await page.context().newCDPSession(page);
  const campusTouchX = campusStickBox.x + campusStickBox.width / 2;
  const campusTouchY = campusStickBox.y + 12;
  let campusTouchMoved = 0;
  try {
    await campusTouchClient.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: campusTouchX, y: campusTouchY }],
    });
    for (let step = 0; step < 12; step += 1) {
      await campusTouchClient.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: campusTouchX, y: campusTouchY }],
      });
      await page.waitForTimeout(80);
    }
    await campusTouchClient.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const afterCampusStick = await readPose();
    campusTouchMoved = Math.hypot(afterCampusStick.x - beforeCampusStick.x, afterCampusStick.z - beforeCampusStick.z);
  } catch (error) {
    log(`campus_touch_stick_error ${error.message}`);
  } finally {
    await campusTouchClient.detach().catch(() => undefined);
  }
  log(`campus_touch_stick_delta ${campusTouchMoved.toFixed(2)}`);

  await walkTo('transit', (item) => item.targetScene === 'gary-arrival' || item.id === 'portal-transit-to-gary-arrival', 'touch-transit-door');
  const touchTransitDeparted = await settle();
  await touchInteract('transit-arrival');
  await page.locator('[data-scene-id="gary-arrival"]').waitFor({ timeout: 10000 });
  log('interact_fired method=touch control=INTERACT to=gary-arrival');
  await blur();
  await walkTo('gary-arrival', (item) => item.targetScene === 'gary-lobby' || item.id === 'portal-gary-arrival-to-gary-lobby', 'touch-arrival-lobby');
  await settle();
  await touchInteract('arrival-lobby');
  await page.locator('[data-scene-id="gary-lobby"]').waitFor({ timeout: 10000 });
  log('interact_fired method=touch control=INTERACT to=gary-lobby');
  await blur();
  await walkTo('gary-lobby', (item) => item.targetScene === 'gary-learning' || item.id === 'portal-gary-lobby-to-gary-learning', 'touch-lobby-learning');
  await settle();
  await touchInteract('lobby-learning');
  await page.locator('[data-scene-id="gary-learning"]').waitFor({ timeout: 10000 });
  log('interact_fired method=touch control=INTERACT to=gary-learning');
  await blur();
  const waikeGoal = (item) => item.capability === 'WAIKE_LEARNER' || item.id === 'gary-waike';
  const arrivedLearning = await readPose();
  const touchWaikeNear = arrivedLearning.scene === 'gary-learning' && waikeGoal({ id: arrivedLearning.near, capability: arrivedLearning.capability, targetScene: arrivedLearning.near })
    ? arrivedLearning
    : await walkTo('gary-learning', waikeGoal, 'touch-waike-console');
  if (touchWaikeNear === arrivedLearning) {
    log(`touch_waike_already_in_range near=${arrivedLearning.near} x=${arrivedLearning.x} z=${arrivedLearning.z} saved_learner_pose=true`);
  }
  const touchWaikePose = await settle();
  await touchInteract('waike-console');
  await page.getByRole('region', { name: 'WAIKE Academic Center' }).waitFor({ timeout: 30000 });
  const touchDuringConsole = await readPose();
  if (touchDuringConsole.scene !== 'gary-learning') {
    throw new Error(`touch console replaced the learning scene with ${touchDuringConsole.scene}`);
  }
  const touchPanel = await page.locator('.mlv-waike-panel').innerText();
  if (!touchPanel.includes('HARDWARE_ENGINEERING')) throw new Error('touch WAIKE console lost the persisted catalog track');
  if (!touchPanel.includes('server-account')) throw new Error('touch WAIKE console was not the server-account panel');
  log(`interact_fired method=touch control=INTERACT to=waike near=${touchWaikeNear.near} scene_during_console=${touchDuringConsole.scene} x=${touchDuringConsole.x} z=${touchDuringConsole.z}`);
  await page.getByRole('link', { name: 'Return to the saved world location' }).click();
  await page.locator('[data-scene-id="gary-learning"]').waitFor({ timeout: 10000 });
  await page.waitForTimeout(250);
  const touchAfterWaike = await readPose();
  const touchWaikeDx = Math.abs(touchAfterWaike.x - touchWaikePose.x);
  const touchWaikeDz = Math.abs(touchAfterWaike.z - touchWaikePose.z);
  log(`campus_touch_learning_return x=${touchAfterWaike.x} z=${touchAfterWaike.z} departed_x=${touchWaikePose.x} departed_z=${touchWaikePose.z} dx=${touchWaikeDx.toFixed(2)} dz=${touchWaikeDz.toFixed(2)}`);
  if (touchAfterWaike.scene !== 'gary-learning' || touchWaikeDx > 0.25 || touchWaikeDz > 0.25) {
    throw new Error('touch campus return lost the learning-studio position');
  }
  const touchTrack = await page.evaluate(() => sessionStorage.getItem('mlv.campus.active_room_catalog_track'));
  if (touchTrack !== 'HARDWARE_ENGINEERING') throw new Error(`touch journey track changed to ${touchTrack}`);
  const learningMatchDx = Math.abs(touchAfterWaike.x - keyboardLearningReturn.x);
  const learningMatchDz = Math.abs(touchAfterWaike.z - keyboardLearningReturn.z);
  log(`campus_touch_vs_keyboard_learning dx=${learningMatchDx.toFixed(2)} dz=${learningMatchDz.toFixed(2)} touch_x=${touchAfterWaike.x} touch_z=${touchAfterWaike.z} keyboard_x=${keyboardLearningReturn.x} keyboard_z=${keyboardLearningReturn.z} touch_near=${touchWaikePose.near} keyboard_near=${waikePose.near}`);
  if (touchWaikePose.near !== waikePose.near || touchWaikePose.near !== 'gary-waike') {
    throw new Error(`touch and keyboard learning returns were not the same console (${touchWaikePose.near} vs ${waikePose.near})`);
  }
  log('campus_touch_learning_return_matches_keyboard=true');

  await blur();
  await walkTo('gary-learning', (item) => item.targetScene === 'gary-lobby' || item.id === 'portal-gary-learning-to-gary-lobby', 'touch-learning-return');
  await settle();
  await touchInteract('learning-lobby');
  await page.locator('[data-scene-id="gary-lobby"]').waitFor({ timeout: 10000 });
  await blur();
  await walkTo('gary-lobby', (item) => item.targetScene === 'gary-arrival' || item.id === 'portal-gary-lobby-to-gary-arrival', 'touch-lobby-return');
  await settle();
  await touchInteract('lobby-arrival');
  await page.locator('[data-scene-id="gary-arrival"]').waitFor({ timeout: 10000 });
  await blur();
  await walkTo('gary-arrival', (item) => item.targetScene === 'transit' || item.id === 'portal-gary-arrival-to-transit', 'touch-arrival-return');
  await settle();
  await touchInteract('arrival-transit');
  await page.locator('[data-scene-id="transit"]').waitFor({ timeout: 10000 });
  await page.waitForTimeout(200);
  const touchTransitBack = await readPose();
  const transitDx = Math.abs(touchTransitBack.x - touchTransitDeparted.x);
  const transitDz = Math.abs(touchTransitBack.z - touchTransitDeparted.z);
  log(`campus_transit_return x=${touchTransitBack.x} z=${touchTransitBack.z} departed_x=${touchTransitDeparted.x} departed_z=${touchTransitDeparted.z} dx=${transitDx.toFixed(2)} dz=${transitDz.toFixed(2)}`);
  if (touchTransitBack.scene !== 'transit' || transitDx > 0.25 || transitDz > 0.25) {
    throw new Error('touch campus return did not restore the transit departure pose');
  }
  const trackAfterTransit = await page.evaluate(() => sessionStorage.getItem('mlv.campus.active_room_catalog_track'));
  if (trackAfterTransit !== 'HARDWARE_ENGINEERING') throw new Error(`track lost on transit return: ${trackAfterTransit}`);
  log('campus_touch_transit_return_matches_departure=true');
  log('learner_track_after_touch_return=HARDWARE_ENGINEERING');
  if (campusTouchMoved < 0.2) log('campus_touch_movement untested_stick_did_not_move_avatar; campus transitions used the INTERACT control');
  else log('campus_touch_movement verified_on_move_stick');

  await page.goto(`${webBase}/#/mlv/home`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-scene-id="home-yard"]').waitFor({ timeout: 30000 });
  await page.goto(`${webBase}/#/mlv/academic/courses?campus=gary`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-scene-id="gary-learning"]').waitFor({ timeout: 30000 });
  await page.getByRole('region', { name: 'WAIKE Academic Center' }).waitFor({ timeout: 30000 });
  const direct = await readPose();
  const directDx = Math.abs(direct.x - waikePose.x);
  const directDz = Math.abs(direct.z - waikePose.z);
  const directTrack = await page.locator('.mlv-waike-panel').innerText();
  log(`direct_hash scene=${direct.scene} x=${direct.x} z=${direct.z} dx=${directDx.toFixed(2)} dz=${directDz.toFixed(2)}`);
  if (direct.scene !== 'gary-learning' || directDx > 0.25 || directDz > 0.25) {
    throw new Error('direct academic hash did not land in the same learning pose');
  }
  if (!directTrack.includes('HARDWARE_ENGINEERING')) throw new Error('direct hash lost the catalog track');
  log('direct_hash_matches_in_world=true');

  await page.goto(`${webBase}/#/mlv/scene/gallery-lobby`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-scene-id="gallery-lobby"]').waitFor({ timeout: 30000 });
  await blur();
  const beforeTouch = await readPose();
  const stick = page.getByRole('slider', { name: 'Move avatar' });
  const box = await stick.boundingBox();
  if (!box) throw new Error('move stick missing');
  const touchClient = await page.context().newCDPSession(page);
  const touchX = box.x + box.width / 2;
  const touchY = box.y + 12;
  let touchMoved = 0;
  try {
    await touchClient.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: touchX, y: touchY }],
    });
    for (let step = 0; step < 12; step += 1) {
      await touchClient.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: touchX, y: touchY }],
      });
      await page.waitForTimeout(80);
    }
    await touchClient.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const afterTouchNudge = await readPose();
    touchMoved = Math.hypot(afterTouchNudge.x - beforeTouch.x, afterTouchNudge.z - beforeTouch.z);
  } catch (error) {
    log(`touch_stick_error ${error.message}`);
  } finally {
    await touchClient.detach().catch(() => undefined);
  }
  log(`touch_stick_delta ${touchMoved.toFixed(2)}`);
  await walkTo('gallery-lobby', (item) => item.targetScene === 'gallery-local' || item.id === 'portal-gallery-lobby-to-gallery-local', 'gallery-wing-door');
  const galleryDepartedLobby = await settle();
  await shoot(page, 'gallery-wing-prompt', page.locator('.mlv-world-canvas'));
  const interactButton = page.getByRole('button', { name: 'INTERACT', exact: true });
  const interactBox = await interactButton.boundingBox();
  if (!interactBox) throw new Error('INTERACT control missing');
  await page.touchscreen.tap(interactBox.x + interactBox.width / 2, interactBox.y + interactBox.height / 2);
  await page.locator('[data-scene-id="gallery-local"]').waitFor({ timeout: 10000 });
  log(`interact_fired method=touch control=INTERACT to=gallery-local touch_stick_moved=${touchMoved >= 0.2}`);
  await shoot(page, 'gallery-local', page.locator('.mlv-world-canvas'));
  await blur();
  await walkTo('gallery-local', (item) => item.targetScene === 'gallery-lobby' || item.id === 'portal-gallery-local-to-gallery-lobby', 'gallery-return-door');
  await settle();
  const returnButton = page.getByRole('button', { name: 'INTERACT', exact: true });
  const returnBox = await returnButton.boundingBox();
  if (!returnBox) throw new Error('return INTERACT control missing');
  await page.touchscreen.tap(returnBox.x + returnBox.width / 2, returnBox.y + returnBox.height / 2);
  await page.locator('[data-scene-id="gallery-lobby"]').waitFor({ timeout: 10000 });
  await page.waitForTimeout(200);
  const galleryBack = await readPose();
  const galleryDx = Math.abs(galleryBack.x - galleryDepartedLobby.x);
  const galleryDz = Math.abs(galleryBack.z - galleryDepartedLobby.z);
  log(`gallery_return x=${galleryBack.x} z=${galleryBack.z} lobby_x=${galleryDepartedLobby.x} lobby_z=${galleryDepartedLobby.z} dx=${galleryDx.toFixed(2)} dz=${galleryDz.toFixed(2)}`);
  if (galleryBack.scene !== 'gallery-lobby' || galleryDx > 0.25 || galleryDz > 0.25) {
    throw new Error('gallery return did not restore the lobby doorway position');
  }
  if (touchMoved < 0.2) log('touch_movement untested_stick_did_not_move_avatar; touch interact used the INTERACT control');
  else log('touch_movement verified_on_move_stick');

  await blur();
  const galleryDoor = (item) => item.targetScene === 'gallery-local' || item.id === 'portal-gallery-lobby-to-gallery-local';
  const atGalleryDoor = await readPose();
  if (!(atGalleryDoor.scene === 'gallery-lobby' && galleryDoor({ id: atGalleryDoor.near, capability: atGalleryDoor.capability, targetScene: atGalleryDoor.near }))) {
    await walkTo('gallery-lobby', galleryDoor, 'gallery-keyboard-door');
  } else {
    log(`gallery_keyboard_already_at_touch_return near=${atGalleryDoor.near} x=${atGalleryDoor.x} z=${atGalleryDoor.z}`);
  }
  const keyboardGalleryDeparted = await settle();
  await page.keyboard.press('e');
  await page.locator('[data-scene-id="gallery-local"]').waitFor({ timeout: 10000 });
  log('interact_fired method=keyboard key=E to=gallery-local');
  await blur();
  await walkTo('gallery-local', (item) => item.targetScene === 'gallery-lobby' || item.id === 'portal-gallery-local-to-gallery-lobby', 'gallery-keyboard-return');
  await settle();
  await page.keyboard.press('e');
  await page.locator('[data-scene-id="gallery-lobby"]').waitFor({ timeout: 10000 });
  await page.waitForTimeout(200);
  const keyboardGalleryBack = await readPose();
  const keyboardGalleryDx = Math.abs(keyboardGalleryBack.x - keyboardGalleryDeparted.x);
  const keyboardGalleryDz = Math.abs(keyboardGalleryBack.z - keyboardGalleryDeparted.z);
  log(`gallery_keyboard_return x=${keyboardGalleryBack.x} z=${keyboardGalleryBack.z} departed_x=${keyboardGalleryDeparted.x} departed_z=${keyboardGalleryDeparted.z} dx=${keyboardGalleryDx.toFixed(2)} dz=${keyboardGalleryDz.toFixed(2)}`);
  if (keyboardGalleryBack.scene !== 'gallery-lobby' || keyboardGalleryDx > 0.25 || keyboardGalleryDz > 0.25) {
    throw new Error('keyboard gallery return did not restore the lobby doorway position');
  }
  const galleryMatchDx = Math.abs(galleryBack.x - keyboardGalleryBack.x);
  const galleryMatchDz = Math.abs(galleryBack.z - keyboardGalleryBack.z);
  log(`gallery_touch_vs_keyboard dx=${galleryMatchDx.toFixed(2)} dz=${galleryMatchDz.toFixed(2)} touch_x=${galleryBack.x} touch_z=${galleryBack.z} keyboard_x=${keyboardGalleryBack.x} keyboard_z=${keyboardGalleryBack.z} touch_near=${galleryDepartedLobby.near} keyboard_near=${keyboardGalleryDeparted.near}`);
  if (!galleryDepartedLobby.near || galleryDepartedLobby.near !== keyboardGalleryDeparted.near) {
    throw new Error(`touch and keyboard gallery returns were not the same doorway (${galleryDepartedLobby.near} vs ${keyboardGalleryDeparted.near})`);
  }
  log('gallery_touch_return_matches_keyboard=true');

  await page.goto(`${webBase}/${visitHomeHash('other-home-visitor')}`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-home-privacy="other"]').waitFor({ timeout: 30000 });
  await page.locator('[data-home-files="hidden"]').waitFor();
  await blur();
  await walkTo('home-yard', livingGoal, 'other-home-living-door');
  await settle();
  await page.keyboard.press('e');
  await page.locator('[data-scene-id="home-living"]').waitFor({ timeout: 10000 });
  await page.locator('[data-home-privacy="other"]').waitFor({ timeout: 10000 });
  const otherUrl = page.url();
  const otherText = await page.locator('body').innerText();
  if (!otherUrl.includes('homeOwner=other-home-visitor')) throw new Error(`door dropped the other-home owner: ${otherUrl}`);
  if (otherText.includes('item:mlv:private_home_note@v1') || otherText.includes('Private WAIKE score')) {
    throw new Error('other home revealed the signed-in wardrobe or WAIKE score after a door');
  }
  await shoot(page, 'other-home-living', page.locator('[data-home-privacy="other"]'));
  log('other_home_door_hides_private_records=true');
  log('controller untested');
  log('route_list_used_for_these_journeys false');
  pass = true;
  log('proximity_interact_chrome: pass');
} catch (error) {
  const scene = await page.locator('[data-scene-id]').first().getAttribute('data-scene-id').catch(() => '');
  log(`scene=${scene || 'none'} url=${page.url()}`);
  const body = await page.locator('body').innerText().catch(() => '');
  if (body) log(`body=${body.replace(/\s+/g, ' ').slice(0, 1200)}`);
  log(`proximity_interact_chrome: fail (${error.message})`);
  process.exitCode = 1;
} finally {
  await releaseKeys();
  await context.close().catch(() => undefined);
  await browser.close().catch(() => undefined);
  if (vite.pid && !vite.killed) vite.kill('SIGTERM');
  await new Promise((resolvePromise) => started.server.close(resolvePromise));
}

const body = [
  commitBound
    ? 'MLV campus and gallery touch journey Chrome check (commit-bound)'
    : 'MLV campus and gallery touch journey Chrome check (pre-commit, not commit-bound)',
  `running_sha ${sha}`,
  commitBound ? `commit_binding: ${sha}` : 'commit_binding: pre-commit',
  pass ? 'result: pass' : 'result: fail',
  'channel: chrome',
  `ports: learning host ${hostPort}, mlv-web ${webPort}`,
  'browser_download: not requested',
  'beatlink_restarted: false',
  'godot_launched: false',
  'route_list_chrome_run: not this result',
  'HUMAN=false RC2=false V1=false full_18_accepted=false',
  ...lines,
  ...shots.map((shot) => `screenshot_path ${shot.file}`),
  '',
].join('\n');
const logPath = join(outDir, `MLV-TOUCH-JOURNEY-CHROME-${evidenceTag}.txt`);
writeFileSync(logPath, body);
const digest = createHash('sha256').update(body).digest('hex');
process.stdout.write(`log_path: ${logPath}\n`);
process.stdout.write(`log_sha256: ${digest}\n`);
