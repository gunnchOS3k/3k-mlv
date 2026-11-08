#!/usr/bin/env node
/**
 * System Chrome walk of Home, Campus, and Gallery in the existing MLV worlds.
 * Does not download a browser, bind 3001/5173, or replay the full assess journey.
 */
import { createHash } from 'node:crypto';
import { execSync, spawn } from 'node:child_process';
import { createWriteStream, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

import { createLocalMlvLearningHost } from '../packages/shared/src/campus/localMlvLearningHost.js';
import { startLocalMlvLearningServer } from '../packages/shared/src/campus/localMlvLearningServer.js';
import { visitHomeHash } from '../apps/mlv-web/src/world/vicinityDestinations.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(repoRoot, '../../../v1-completion-coordination-20261103/inbox');
const sha = (process.env.MLV_COMMIT_SHA || execSync('git rev-parse HEAD', { cwd: repoRoot, encoding: 'utf8' })).trim();
const chromeChannel = process.env.MLV_CHROME_CHANNEL || 'chrome';
const NOW = '2026-11-01T00:00:00.000Z';
const WARDROBE_ID = 'item:mlv:private_home_note@v1';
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
  storeDir: join(repoRoot, '.local/mlv-home-campus-gallery-nav'),
  identityMode: 'server-account',
  localSecret: 'local-dev-only',
});
const learner = host.provisionServerAccount({
  role: 'learner',
  enrolledCatalogTrackId: 'HARDWARE_ENGINEERING',
  now: NOW,
});
const instructor = host.provisionServerAccount({
  role: 'instructor',
  authorizedLearnerIds: [learner.learner_id],
  now: NOW,
});
const learnerSession = host.signIn({
  accountId: learner.account_id,
  accountSecret: learner.account_secret,
  now: NOW,
});
const track = host.startLearnerTrack(learnerSession.token, {
  catalogTrackId: 'HARDWARE_ENGINEERING',
  now: NOW,
});
if (!track.ok) throw new Error(track.reason || 'track');
host.startAssignment(learnerSession.token, { assignmentId: 'a01', now: NOW });
const submitted = host.submitAssignment(learnerSession.token, {
  assignmentId: 'a01',
  draft: 'Home campus gallery navigation draft.',
  now: NOW,
});
if (!submitted.ok) throw new Error(submitted.reason || 'submit');
const instructorSession = host.signIn({
  accountId: instructor.account_id,
  accountSecret: instructor.account_secret,
  now: NOW,
});
const feedback = host.writeInstructorFeedback(instructorSession.token, {
  targetLearnerId: learner.learner_id,
  assignmentId: 'a01',
  feedback: 'Reviewed for the navigation check.',
  now: NOW,
});
if (!feedback.ok) throw new Error(feedback.reason || 'feedback');
const assessed = host.writeInstructorAssessment(instructorSession.token, {
  targetLearnerId: learner.learner_id,
  assignmentId: 'a01',
  score: 84,
  note: 'Navigation check assessment.',
  submission_revision_id: submitted.assignment_progress.submission.revision_id,
  now: NOW,
});
if (!assessed.ok) throw new Error(assessed.reason || 'assess');
host.signOut(learnerSession.token);
host.signOut(instructorSession.token);
log(`seeded_learner=${learner.learner_id}`);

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
const viteLog = createWriteStream(join(repoRoot, '.local/mlv-nav-vite.log'));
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
  const file = join(outDir, `MLV-NAV-CHROME-${sha}-${name}.png`);
  if (locator) await locator.screenshot({ path: file });
  else await page.screenshot({ path: file });
  const digest = createHash('sha256').update(readFileSync(file)).digest('hex');
  shots.push({ name, file, digest });
  log(`screenshot ${name} ${digest}`);
}

const browser = await chromium.launch({ channel: chromeChannel, headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
page.on('response', (res) => {
  if (!res.url().includes(`:${hostPort}`)) return;
  log(`${res.status()} ${res.url().replace(`http://127.0.0.1:${hostPort}`, '')}`);
});
let pass = false;
try {
  await page.addInitScript(() => {
    sessionStorage.setItem('mlv.local_test_identity.active', 'true');
  });
  await page.goto(`${webBase}/#/mlv/scene/home-yard`, { waitUntil: 'domcontentloaded' });
  const localIdentity = page.getByRole('button', { name: 'Enter local test identity' });
  if (await localIdentity.isVisible({ timeout: 8000 }).catch(() => false)) await localIdentity.click();
  await page.getByText('Welcome back').waitFor({ timeout: 120000 });
  await page.locator('[data-scene-id="home-yard"]').waitFor({ timeout: 30000 });
  await page.getByRole('navigation', { name: 'Home Campus Gallery routes' }).waitFor();
  await page.locator('[data-unavailable="wardrobe"]').waitFor();
  await shoot(page, 'home', page.locator('.mlv-vicinity'));
  log('unavailable_wardrobe_visible=true');

  await page.getByRole('button', { name: 'Go to Campus', exact: true }).click();
  await page.locator('[data-scene-id="transit"]').waitFor({ timeout: 30000 });
  await page.getByRole('heading', { name: 'Campus Transit' }).waitFor();
  await shoot(page, 'campus', page.locator('.mlv-vicinity'));
  log('home_to_campus=transit');

  await page.getByRole('button', { name: 'Open WAIKE console', exact: true }).click();
  await page.getByRole('region', { name: 'WAIKE Academic Center' }).waitFor({ timeout: 30000 });
  const panel = page.locator('.mlv-waike-panel');
  await panel.waitFor({ timeout: 30000 });
  await panel.getByText(/Identity mode server-account/).waitFor({ timeout: 30000 });
  await shoot(page, 'waike-console', page.getByRole('region', { name: 'WAIKE Academic Center' }));
  log('waike_console_open=true');

  await panel.getByLabel('Learner server account id').fill(learner.account_id);
  await panel.getByLabel('Learner server account secret').fill(learner.account_secret);
  await panel.getByRole('button', { name: 'Sign in learner' }).click();
  await panel.getByText(/Server learner|Opened lesson|Opened assignment/).first().waitFor({ timeout: 30000 });
  log('learner_signed_in=true');
  await page.getByRole('button', { name: 'Open WAIKE assignments', exact: true }).click();
  await panel.getByLabel('Assignment draft').waitFor({ timeout: 30000 });
  await shoot(page, 'assignments', panel.getByLabel('Sanitized assignment brief'));
  log('assignments_reached=true');

  await panel.getByRole('button', { name: 'Open instructor desk' }).click();
  await panel.getByText('Sign in as instructor to view the instructor desk.').waitFor({ timeout: 10000 });
  await panel.getByLabel('Instructor server account id').fill(instructor.account_id);
  await panel.getByLabel('Instructor server account secret').fill(instructor.account_secret);
  await panel.getByRole('button', { name: 'Sign in instructor' }).click();
  await panel.getByText('Instructor signed in (in-memory token).').waitFor({ timeout: 30000 });
  await panel.getByRole('button', { name: 'Post instructor feedback' }).waitFor({ timeout: 30000 });
  await shoot(page, 'instructor-desk', panel.getByRole('button', { name: 'Post instructor feedback' }));
  log('instructor_desk_reached=true');

  await panel.getByRole('button', { name: 'Open learner review and gradebook' }).click();
  await panel.getByText('Assessment score (server): 84').waitFor({ timeout: 30000 });
  log('private_score_visible_in_waike=84');

  await page.getByRole('button', { name: 'Go to Home', exact: true }).click();
  await page.locator('[data-scene-id="home-yard"]').waitFor({ timeout: 30000 });
  await page.locator('[data-home-privacy="own"]').getByText('Private WAIKE score: 84').waitFor({ timeout: 10000 });
  await page.locator('[data-home-privacy="own"]').getByText(WARDROBE_ID).waitFor();
  await shoot(page, 'home-private', page.locator('[data-home-privacy="own"]'));
  log('returned_home_with_private_record=true');

  await page.getByRole('button', { name: 'Go to Gallery', exact: true }).click();
  await page.locator('[data-scene-id="gallery-lobby"]').waitFor({ timeout: 30000 });
  await page.locator('.mlv-vicinity').getByText('not sourced').first().waitFor();
  await page.getByRole('link', { name: 'https://www.garypubliclibrary.org/indiana-room' }).waitFor();
  await shoot(page, 'gallery', page.locator('.mlv-vicinity'));
  log('home_to_gallery=gallery-lobby');

  await page.evaluate(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
  });
  await page.keyboard.press('h');
  await page.locator('[data-scene-id="home-yard"]').waitFor({ timeout: 30000 });
  log('keyboard_h_returned_home=true');

  await page.getByRole('button', { name: 'Go to Gallery', exact: true }).click();
  await page.locator('[data-scene-id="gallery-lobby"]').waitFor({ timeout: 30000 });
  await page.goBack();
  await page.locator('[data-scene-id="home-yard"]').waitFor({ timeout: 30000 });
  const backText = await page.locator('body').innerText();
  if (!backText.includes('My Home — Yard') || backText.trim().length < 40) {
    throw new Error('browser back did not restore Home');
  }
  log('browser_back_restored_home=true');

  await page.goto(`${webBase}/#/mlv/campus/gary`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: /Gary/ }).first().waitFor({ timeout: 30000 });
  await page.locator('[data-scene-id="gary-arrival"]').waitFor({ timeout: 30000 });
  await shoot(page, 'direct-campus', page.locator('[data-scene-id="gary-arrival"] h2'));
  log('direct_campus=gary-arrival');
  await page.goto(`${webBase}/#/mlv/academic/courses?campus=gary`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('region', { name: 'WAIKE Academic Center' }).waitFor({ timeout: 30000 });
  log('direct_waike=academic-courses');
  await page.goBack();
  await page.locator('[data-scene-id="gary-arrival"]').waitFor({ timeout: 30000 });
  const afterDirectBack = await page.locator('h2').first().innerText();
  if (!afterDirectBack.trim()) throw new Error('browser back left a blank heading');
  log(`browser_back_after_direct_waike=${afterDirectBack}`);

  await page.goto(`${webBase}/${visitHomeHash('other-home-visitor')}`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-home-privacy="other"]').waitFor({ timeout: 30000 });
  await page.locator('[data-home-files="hidden"]').waitFor();
  const otherText = await page.locator('body').innerText();
  if (otherText.includes(WARDROBE_ID) || otherText.includes('Private WAIKE score')) {
    throw new Error('other home showed the signed-in private wardrobe or WAIKE score');
  }
  await shoot(page, 'other-home', page.locator('[data-home-privacy="other"]'));
  log('other_home_hides_private_score_and_wardrobe=true');
  pass = true;
  log('home_campus_gallery_nav_chrome: pass');
} catch (error) {
  const scene = await page.locator('[data-scene-id]').first().getAttribute('data-scene-id').catch(() => '');
  log(`scene=${scene || 'none'} url=${page.url()}`);
  const body = await page.locator('body').innerText().catch(() => '');
  if (body) log(`body=${body.replace(/\s+/g, ' ').slice(0, 1200)}`);
  log(`home_campus_gallery_nav_chrome: fail (${error.message})`);
  process.exitCode = 1;
} finally {
  await context.close().catch(() => undefined);
  await browser.close().catch(() => undefined);
  if (!vite.killed) vite.kill('SIGTERM');
  await new Promise((resolvePromise) => started.server.close(resolvePromise));
}

const body = [
  'MLV Home Campus Gallery navigation Chrome check (not HUMAN, RC2, or V1 acceptance)',
  `commit ${sha}`,
  pass ? 'result: pass' : 'result: fail',
  'channel: chrome',
  `ports: learning host ${hostPort}, mlv-web ${webPort}`,
  'browser_download: not requested',
  'beatlink_restarted: false',
  '3d_walk: not driven; route used the world runtime and hash history, not a Godot walk',
  ...lines,
  ...shots.map((shot) => `screenshot_path ${shot.file}`),
  'HUMAN=false RC2=false V1=false full_18_accepted=false',
  '',
].join('\n');
const logPath = join(outDir, `MLV-NAV-CHROME-${sha}.txt`);
writeFileSync(logPath, body);
const digest = createHash('sha256').update(body).digest('hex');
process.stdout.write(`log_path: ${logPath}\n`);
process.stdout.write(`log_sha256: ${digest}\n`);
