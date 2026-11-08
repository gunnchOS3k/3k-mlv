#!/usr/bin/env node
/**
 * Focused Chrome check: destination prompt focus, WAIKE focus return,
 * and one simulated gamepad press. Does not download a browser.
 */
import { createHash } from 'node:crypto';
import { execSync, spawn } from 'node:child_process';
import { createWriteStream, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

import { createLocalMlvLearningHost } from '../packages/shared/src/campus/localMlvLearningHost.js';
import { startLocalMlvLearningServer } from '../packages/shared/src/campus/localMlvLearningServer.js';
import { WORLD_GRAPH } from '../apps/mlv-web/src/world/worldGraph.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(repoRoot, '../../../v1-completion-coordination-20261103/inbox');
const sha = (process.env.MLV_COMMIT_SHA || execSync('git rev-parse HEAD', { cwd: repoRoot, encoding: 'utf8' })).trim();
const chromeChannel = process.env.MLV_CHROME_CHANNEL || 'chrome';
const dirty = execSync('git status --porcelain -- apps/mlv-web/src scripts/run_mlv_interaction_focus_chrome.mjs tests/world/interaction_focus_gamepad.test.mjs', {
  cwd: repoRoot,
  encoding: 'utf8',
}).trim();
const commitBound = dirty.length === 0;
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
  storeDir: join(repoRoot, '.local/mlv-interaction-focus'),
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
const viteLog = createWriteStream(join(repoRoot, '.local/mlv-interaction-focus-vite.log'));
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

const browser = await chromium.launch({ channel: chromeChannel, headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, hasTouch: true });
const page = await context.newPage();
page.on('pageerror', (error) => log(`pageerror ${error.message}`));
page.on('console', (msg) => {
  if (msg.type() === 'error') log(`console_error ${msg.text().slice(0, 300)}`);
});
let pass = false;

const releaseKeys = async () => {
  for (const key of ['w', 'a', 's', 'd', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'e']) {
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
    gamepad: el.getAttribute('data-gamepad-connected') || '',
  }));
}

async function historyScenes() {
  return page.evaluate(() => {
    const raw = sessionStorage.getItem('mlv.v4_2.destination_history');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((entry) => entry.sceneId).filter(Boolean) : [];
  });
}

async function walkTo(sceneId, predicate, label) {
  const goal = goalIn(sceneId, predicate);
  const started = await readPose();
  const began = Date.now();
  while (Date.now() - began < 16000) {
    const pose = await readPose();
    if (pose.scene === sceneId && predicate({ id: pose.near, capability: pose.capability, targetScene: pose.near })) {
      const moved = Math.hypot(pose.x - started.x, pose.z - started.z);
      if (moved < 0.35 && label !== 'already-near') {
        throw new Error(`${label} reported proximity without avatar movement (${moved.toFixed(2)})`);
      }
      log(`avatar_moved ${label} near=${pose.near} x=${pose.x} z=${pose.z}`);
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
  const pose = await readPose();
  throw new Error(`${label} not in range scene=${pose.scene} near=${pose.near} x=${pose.x} z=${pose.z}`);
}

async function promptState() {
  return page.evaluate(() => {
    const root = document.querySelector('[data-interact-prompt]');
    const button = root?.querySelector('button');
    const live = document.querySelector('[data-interact-announcement]');
    const active = document.activeElement;
    return {
      present: Boolean(root),
      name: button?.getAttribute('aria-label') || '',
      text: button?.textContent?.replace(/\s+/g, ' ').trim() || '',
      focused: Boolean(button && (active === button || button.contains(active))),
      activeTag: active?.tagName || '',
      count: live?.getAttribute('data-announcement-count') || '',
      live: live?.textContent?.replace(/\s+/g, ' ').trim() || '',
      controller: root?.getAttribute('data-controller-prompt') || '',
      autofocus: root?.getAttribute('data-autofocus') || '',
    };
  });
}

async function installSimulatedGamepad() {
  return page.evaluate(() => {
    const pads = [null, null, null, null];
    const button = (pressed) => ({ pressed, touched: pressed, value: pressed ? 1 : 0 });
    const make = (interact) => ({
      id: 'Simulated Standard Gamepad (mlv-test)',
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, (_, index) => button(index === 0 && interact)),
      timestamp: performance.now(),
    });
    const getter = () => pads;
    let installed = 'navigator';
    try {
      Object.defineProperty(Navigator.prototype, 'getGamepads', { configurable: true, value: getter });
    } catch {
      Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: getter });
      installed = 'instance';
    }
    window.__mlvSimulatedGamepad = {
      source: 'navigator.getGamepads',
      installed,
      hardware: false,
      connectNeutral() { pads[0] = make(false); },
      holdInteract() { pads[0] = make(true); },
      release() { pads[0] = make(false); },
      disconnect() { pads[0] = null; },
      readId() { return navigator.getGamepads()?.[0]?.id || ''; },
    };
    return installed;
  });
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
  await page.getByRole('button', { name: /Reduced motion/ }).waitFor();
  log('reduced_motion_control=present');

  const livingGoal = (item) => item.targetScene === 'home-living' || item.id === 'portal-home-yard-to-home-living';
  const yardReturn = (item) => item.targetScene === 'home-yard' || item.id === 'portal-home-living-to-home-yard';
  const departed = await walkTo('home-yard', livingGoal, 'home-living-door');
  await releaseKeys();
  await page.waitForTimeout(250);
  const appeared = await promptState();
  log(`prompt_on_proximity name=${appeared.name} focused=${appeared.focused} active=${appeared.activeTag} autofocus=${appeared.autofocus} controller=${appeared.controller || 'none'} announcement_count=${appeared.count} live=${appeared.live}`);
  if (!appeared.present) throw new Error('prompt missing at the living-room door');
  if (!appeared.name.includes('Enter the Living Room')) throw new Error(`prompt name missing destination: ${appeared.name}`);
  if (appeared.name.toLowerCase() === 'interact') throw new Error('prompt name is generic interact');
  if (appeared.focused) throw new Error('prompt took focus when the destination became available');
  if (appeared.controller) throw new Error('controller prompt visible without a gamepad');
  if (appeared.autofocus !== 'false') throw new Error('prompt is marked for autofocus');
  const countAtRest = appeared.count;
  await page.waitForTimeout(450);
  const still = await promptState();
  log(`prompt_announcement_stable count=${still.count} was=${countAtRest}`);
  if (still.count !== countAtRest) throw new Error('prompt announced again while the same destination stayed available');

  const beforeMove = await readPose();
  await page.locator('[data-interact-prompt] button').focus();
  await page.keyboard.down('d');
  await page.waitForTimeout(180);
  await page.keyboard.up('d');
  const afterMove = await readPose();
  const moved = Math.hypot(afterMove.x - beforeMove.x, afterMove.z - beforeMove.z);
  log(`movement_while_prompt_focused delta=${moved.toFixed(2)} scene=${afterMove.scene}`);
  if (afterMove.scene !== 'home-yard' || moved < 0.15) throw new Error('movement keys did not move the avatar while the prompt was focused');

  if (!livingGoal({ id: afterMove.near, capability: afterMove.capability, targetScene: afterMove.near })) {
    await walkTo('home-yard', livingGoal, 'home-living-door-again');
    await releaseKeys();
  }
  await page.waitForTimeout(200);
  const leftYard = await readPose();
  await page.evaluate(() => {
    const el = document.querySelector('[data-world-runtime="authoritative"]');
    window.__mlvSceneObserver?.disconnect();
    window.__mlvScenes = [el?.getAttribute('data-scene-id') || ''];
    window.__mlvSceneObserver = new MutationObserver(() => {
      window.__mlvScenes.push(el.getAttribute('data-scene-id') || '');
    });
    window.__mlvSceneObserver.observe(el, { attributes: true, attributeFilter: ['data-scene-id'] });
  });
  await page.keyboard.press('e');
  await page.locator('[data-scene-id="home-living"]').waitFor({ timeout: 10000 });
  await page.waitForTimeout(700);
  const livingScenes = await page.evaluate(() => window.__mlvScenes || []);
  const entered = await readPose();
  log(`keyboard_activate key=E from=${departed.scene} to=${entered.scene} scene_changes=${livingScenes.join('>')}`);
  if (entered.scene !== 'home-living') throw new Error(`E did not enter the living room: ${entered.scene}`);
  if (livingScenes.filter((scene) => scene === 'home-yard').length > 1) throw new Error('one E press bounced back to the yard');

  await walkTo('home-living', yardReturn, 'home-return-door');
  await releaseKeys();
  await page.keyboard.press('e');
  await page.locator('[data-scene-id="home-yard"]').waitFor({ timeout: 10000 });
  await page.waitForTimeout(250);
  const returned = await readPose();
  const dx = Math.abs(returned.x - leftYard.x);
  const dz = Math.abs(returned.z - leftYard.z);
  log(`home_return dx=${dx.toFixed(2)} dz=${dz.toFixed(2)} scene=${returned.scene}`);
  if (returned.scene !== 'home-yard' || dx > 0.25 || dz > 0.25) throw new Error('home return did not restore the doorway');

  await page.goto(`${webBase}/#/mlv/scene/gary-learning`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-scene-id="gary-learning"]').waitFor({ timeout: 30000 });
  log('direct_hash gary-learning=loaded');
  const waikeNear = await walkTo('gary-learning', (item) => item.capability === 'WAIKE_LEARNER' || item.id === 'gary-waike', 'waike-console');
  await releaseKeys();
  await page.waitForTimeout(200);
  const beforeConsole = await promptState();
  log(`waike_prompt focused=${beforeConsole.focused} name=${beforeConsole.name}`);
  if (beforeConsole.focused) throw new Error('WAIKE prompt took focus on approach');
  await page.keyboard.press('e');
  await page.getByRole('region', { name: 'WAIKE learning console' }).waitFor({ timeout: 30000 });
  await page.waitForFunction(() => {
    const panel = document.querySelector('.mlv-waike-panel');
    const active = document.activeElement;
    return Boolean(panel && active && panel.contains(active));
  }, { timeout: 5000 });
  const focusIn = await page.evaluate(() => {
    const active = document.activeElement;
    return {
      tag: active?.tagName || '',
      text: active?.textContent?.replace(/\s+/g, ' ').trim().slice(0, 80) || '',
      inside: Boolean(document.querySelector('.mlv-waike-panel')?.contains(active)),
    };
  });
  log(`waike_focus_in tag=${focusIn.tag} inside=${focusIn.inside} text=${focusIn.text}`);
  if (!focusIn.inside) throw new Error('opening WAIKE did not move focus into the console');
  const during = await readPose();
  if (during.scene !== 'gary-learning') throw new Error(`console replaced the learning scene with ${during.scene}`);
  log(`waike_scene_during_console=${during.scene} near=${waikeNear.near}`);

  const returnInfo = await page.evaluate(() => {
    const link = [...document.querySelectorAll('a')].find((anchor) => anchor.textContent?.includes('Return to the saved world location'));
    let zone = 'missing';
    let world = 'missing';
    try {
      const raw = sessionStorage.getItem('mlv.v4_2.return_context') || localStorage.getItem('mlv.v4_2.return_context');
      if (raw) {
        const parsed = JSON.parse(raw);
        zone = String(parsed.zone || 'blank');
        world = String(parsed.world || 'blank');
      }
    } catch {
      zone = 'unreadable';
    }
    return { href: link?.getAttribute('href') || '', zone, world };
  });
  log(`waike_return_href ${returnInfo.href} world=${returnInfo.world} zone=${returnInfo.zone}`);
  await page.getByRole('link', { name: 'Return to the saved world location' }).click();
  await page.waitForFunction(() => !window.location.hash.includes('/mlv/academic/'), { timeout: 10000 });
  await page.waitForTimeout(250);
  const focusBack = await page.evaluate(() => {
    const active = document.activeElement;
    const prompt = document.querySelector('[data-interact-prompt] button');
    const heading = document.querySelector('.mlv-world-heading');
    const academic = window.location.hash.includes('/mlv/academic/');
    return {
      onPrompt: active === prompt,
      onHeading: active === heading,
      promptPresent: Boolean(prompt),
      academic,
      insidePanel: Boolean(active?.closest?.('.mlv-waike-panel')),
      tag: active?.tagName || '',
    };
  });
  const afterWaike = await readPose();
  log(`waike_focus_return onPrompt=${focusBack.onPrompt} onHeading=${focusBack.onHeading} promptPresent=${focusBack.promptPresent} academic=${focusBack.academic} insidePanel=${focusBack.insidePanel} tag=${focusBack.tag} scene=${afterWaike.scene} x=${afterWaike.x} z=${afterWaike.z} near=${afterWaike.near || 'none'}`);
  if (focusBack.academic) throw new Error('WAIKE academic console stayed open after return');
  if (focusBack.insidePanel) throw new Error('focus stayed inside the learning console after return');
  if (afterWaike.scene !== 'gary-learning') throw new Error(`WAIKE return left ${afterWaike.scene}`);
  if (afterWaike.near && !focusBack.onPrompt) throw new Error('prompt stayed in range but did not receive focus');
  if (!afterWaike.near && !focusBack.onHeading && !focusBack.onPrompt) throw new Error('focus did not return to the world heading');
  await page.waitForTimeout(400);
  const academicAgain = await page.evaluate(() => window.location.hash.includes('/mlv/academic/'));
  log(`waike_focus_loop academic=${academicAgain}`);
  if (academicAgain) throw new Error('closing the console focused something that reopened it');

  await page.goto(`${webBase}/#/mlv/scene/gallery-lobby`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-scene-id="gallery-lobby"]').waitFor({ timeout: 30000 });
  log('direct_hash gallery-lobby=loaded');
  await walkTo('gallery-lobby', (item) => item.targetScene === 'gallery-local' || item.id === 'portal-gallery-lobby-to-gallery-local', 'gallery-local-door');
  await releaseKeys();
  await page.waitForTimeout(200);
  const install = await installSimulatedGamepad();
  await page.evaluate(() => window.__mlvSimulatedGamepad.connectNeutral());
  await page.locator('[data-gamepad-connected="true"]').waitFor({ timeout: 3000 });
  const simulatedId = await page.evaluate(() => window.__mlvSimulatedGamepad.readId());
  const controllerPrompt = await promptState();
  log(`controller=simulated source=navigator.getGamepads install=${install} id=${simulatedId} prompt=${controllerPrompt.controller} hardware=false`);
  if (simulatedId !== 'Simulated Standard Gamepad (mlv-test)') throw new Error(`simulated gamepad was not read: ${simulatedId}`);
  if (controllerPrompt.controller !== 'A') throw new Error('connected gamepad did not show the controller prompt');
  await page.evaluate(() => {
    const el = document.querySelector('[data-world-runtime="authoritative"]');
    window.__mlvSceneObserver?.disconnect();
    window.__mlvScenes = [el?.getAttribute('data-scene-id') || ''];
    window.__mlvSceneObserver = new MutationObserver(() => {
      window.__mlvScenes.push(el.getAttribute('data-scene-id') || '');
    });
    window.__mlvSceneObserver.observe(el, { attributes: true, attributeFilter: ['data-scene-id'] });
  });
  await page.evaluate(() => window.__mlvSimulatedGamepad.holdInteract());
  await page.locator('[data-scene-id="gallery-local"]').waitFor({ timeout: 10000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__mlvSimulatedGamepad.release());
  const padScenes = await page.evaluate(() => window.__mlvScenes || []);
  const padPose = await readPose();
  log(`gamepad_press=simulated held=true scene=${padPose.scene} changes=${padScenes.join('>')}`);
  if (padPose.scene !== 'gallery-local') throw new Error(`simulated press did not enter Local Culture: ${padPose.scene}`);
  const padSteps = padScenes.filter((scene, index) => index === 0 || scene !== padScenes[index - 1]);
  if (padSteps.join('>') !== 'gallery-lobby>gallery-local') {
    throw new Error(`held simulated button changed scenes more than once: ${padScenes.join('>')}`);
  }
  const historyBefore = await historyScenes();
  await page.evaluate(() => window.__mlvSimulatedGamepad.disconnect());
  await page.locator('[data-gamepad-connected="false"]').waitFor({ timeout: 3000 });
  const disconnectedScene = await readPose();
  await page.evaluate(() => window.__mlvSimulatedGamepad.connectNeutral());
  await page.locator('[data-gamepad-connected="true"]').waitFor({ timeout: 3000 });
  await page.waitForTimeout(250);
  const reconnectedScene = await readPose();
  const historyAfter = await historyScenes();
  log(`gamepad_reconnect=simulated scene_before=${disconnectedScene.scene} scene_after=${reconnectedScene.scene} history_before=${historyBefore.join(',')} history_after=${historyAfter.join(',')}`);
  if (disconnectedScene.scene !== 'gallery-local' || reconnectedScene.scene !== 'gallery-local') {
    throw new Error('gamepad disconnect or reconnect cleared the room');
  }
  if (historyAfter.join(',') !== historyBefore.join(',')) throw new Error('gamepad reconnect changed destination history');
  await page.evaluate(() => window.__mlvSimulatedGamepad.disconnect());
  const keyboardNear = await readPose();
  if (!keyboardNear.near) await walkTo('gallery-local', (item) => item.targetScene === 'gallery-lobby' || item.id === 'portal-gallery-local-to-gallery-lobby', 'gallery-return-door');
  await releaseKeys();
  await page.keyboard.press('e');
  await page.locator('[data-scene-id="gallery-lobby"]').waitFor({ timeout: 10000 });
  log('keyboard_fallback_after_simulated_gamepad to=gallery-lobby');
  log('physical_controller=not_attached');
  log('physical_controller_acceptance=open');
  log('touch_journey=not_rerun');
  log('campus_transit_chain=not_rerun');
  pass = true;
  log('interaction_focus_chrome: pass');
} catch (error) {
  const scene = await page.locator('[data-scene-id]').first().getAttribute('data-scene-id').catch(() => '');
  log(`scene=${scene || 'none'} url=${page.url()}`);
  log(`interaction_focus_chrome: fail (${error.message})`);
  process.exitCode = 1;
} finally {
  await releaseKeys();
  await context.close().catch(() => undefined);
  await browser.close().catch(() => undefined);
  if (vite.pid && !vite.killed) vite.kill('SIGTERM');
  await new Promise((resolvePromise) => started.server.close(resolvePromise));
}

const evidenceTag = commitBound ? sha : `${sha}-precommit`;
const body = [
  commitBound
    ? 'MLV interaction focus and simulated gamepad Chrome check (commit-bound)'
    : 'MLV interaction focus and simulated gamepad Chrome check (pre-commit, not commit-bound)',
  `running_sha ${sha}`,
  commitBound ? `commit_binding: ${sha}` : 'commit_binding: pre-commit',
  pass ? 'result: pass' : 'result: fail',
  `channel: ${chromeChannel}`,
  `ports: learning host ${hostPort}, mlv-web ${webPort}`,
  'browser_download: not requested',
  'controller: simulated',
  'physical_controller: not attached',
  'beatlink_restarted: false',
  'godot_launched: false',
  'HUMAN=false RC2=false V1=false full_18_accepted=false',
  ...lines,
  '',
].join('\n');
const logPath = join(outDir, `MLV-FOCUS-CHROME-${evidenceTag}.txt`);
writeFileSync(logPath, body);
const digest = createHash('sha256').update(body).digest('hex');
process.stdout.write(`log_path: ${logPath}\n`);
process.stdout.write(`log_sha256: ${digest}\n`);
