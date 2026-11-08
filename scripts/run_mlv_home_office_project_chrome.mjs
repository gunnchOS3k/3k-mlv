#!/usr/bin/env node
/**
 * System Chrome pass for the Home office private project.
 * Creates a project, reopens it, and checks another home does not show it.
 * Does not download a browser, bind 3001/5173, or recapture door journeys.
 */
import { createHash } from 'node:crypto';
import { execSync, spawn } from 'node:child_process';
import { createWriteStream, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

import { createLocalMlvLearningHost } from '../packages/shared/src/campus/localMlvLearningHost.js';
import { startLocalMlvLearningServer } from '../packages/shared/src/campus/localMlvLearningServer.js';
import { visitHomeHash } from '../apps/mlv-web/src/world/vicinityDestinations.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(repoRoot, '../../../v1-completion-coordination-20261103/inbox');
const sha = (process.env.MLV_COMMIT_SHA || execSync('git rev-parse HEAD', { cwd: repoRoot, encoding: 'utf8' })).trim();
const preCommit = process.env.MLV_CHROME_PRE_COMMIT === '1';
const chromeChannel = process.env.MLV_CHROME_CHANNEL || 'chrome';
const NOW = '2026-11-08T18:10:00.000Z';
const TITLE = 'Office bench daylight';
const NOTE = 'A short private note kept on the office workbench.';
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

function availableBytes() {
  try {
    const text = execSync('df -k /System/Volumes/Data', { encoding: 'utf8' });
    const row = text.trim().split('\n').at(-1) || '';
    const availableKb = Number(row.trim().split(/\s+/)[3]);
    return Number.isFinite(availableKb) ? availableKb * 1024 : null;
  } catch {
    return null;
  }
}

const freeBytes = availableBytes();
log(`data_volume_available_bytes=${freeBytes ?? 'unknown'}`);
log('godot_launched=false');
log('blender_launched=false');
log('heavy_runtime_blocked_only=true');

for (const port of [3001, 5173, 3929, 3930]) {
  const text = listenersFor(port).trim();
  log(text ? `listen ${port}: ${text.replace(/\s+/g, ' ').slice(0, 240)}` : `listen ${port}: free`);
}
if (!portFree(3001)) log('port_3001_left_listening');
if (!portFree(5173)) log('port_5173_left_listening');

let hostPort = null;
let webPort = null;
if (portFree(3929) && portFree(3930)) {
  hostPort = 3929;
  webPort = 3930;
} else {
  for (let port = 3931; port < 3998; port += 2) {
    if (port === 3001 || port + 1 === 3001 || port === 5173 || port + 1 === 5173) continue;
    if (portFree(port) && portFree(port + 1)) {
      hostPort = port;
      webPort = port + 1;
      break;
    }
  }
}
if (!hostPort) throw new Error('no free port pair away from 3001 and 5173');
log(`selected_ports learning=${hostPort} mlv-web=${webPort}`);

const host = createLocalMlvLearningHost({
  repoRoot,
  storeDir: join(repoRoot, '.local/mlv-office-private-project'),
  identityMode: 'server-account',
  localSecret: 'local-dev-only',
});
const owner = host.provisionServerAccount({
  role: 'learner',
  enrolledCatalogTrackId: 'HARDWARE_ENGINEERING',
  now: NOW,
});
const other = host.provisionServerAccount({
  role: 'learner',
  enrolledCatalogTrackId: 'HARDWARE_ENGINEERING',
  now: NOW,
});
if (!owner.ok || !other.ok) throw new Error('account provision failed');
log(`seeded_owner_learner=${owner.learner_id}`);
log(`seeded_other_learner=${other.learner_id}`);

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
const viteLog = createWriteStream(join(repoRoot, '.local/mlv-office-vite.log'));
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

async function signInOffice(page, account) {
  const panel = page.locator('#home-office-workbench');
  await panel.getByLabel('Office server account id').fill(account.account_id);
  await panel.getByLabel('Office server account secret').fill(account.account_secret);
  await panel.getByRole('button', { name: 'Sign in to office' }).click();
  await panel.getByRole('button', { name: 'Create private project' }).waitFor({ timeout: 30000 });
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
  await page.goto(`${webBase}/#/mlv/scene/home-office`, { waitUntil: 'domcontentloaded' });
  const localIdentity = page.getByRole('button', { name: 'Enter local test identity' });
  if (await localIdentity.isVisible({ timeout: 8000 }).catch(() => false)) await localIdentity.click();
  await page.getByText('Welcome back').waitFor({ timeout: 120000 });
  await page.locator('[data-scene-id="home-office"]').waitFor({ timeout: 30000 });
  await page.getByRole('button', { name: 'LIST', exact: true }).click();
  await page.getByRole('button', { name: /Private file workbench/ }).click();
  await page.getByText('Opened the owner-private workspace. Nothing was published.').waitFor({ timeout: 10000 });
  const panel = page.locator('#home-office-workbench');
  await panel.waitFor();
  await panel.getByText(/Identity mode server-account/).waitFor({ timeout: 30000 });
  log('office_workbench_open=true');

  await signInOffice(page, owner);
  log('owner_signed_in=true');
  await panel.getByLabel('Private project title').fill(TITLE);
  await panel.getByLabel('Private project note').fill(NOTE);
  await panel.getByRole('button', { name: 'Create private project' }).click();
  await panel.locator('[data-project-body]').getByText(NOTE).waitFor({ timeout: 30000 });
  log('private_project_created=true');

  await page.getByRole('button', { name: 'Enter Living room', exact: true }).click();
  await page.locator('[data-scene-id="home-living"]').waitFor({ timeout: 30000 });
  await page.getByRole('button', { name: 'Enter Office', exact: true }).click();
  await page.locator('[data-scene-id="home-office"]').waitFor({ timeout: 30000 });
  await panel.getByRole('button', { name: `Reopen ${TITLE}` }).click();
  await panel.locator('[data-project-body]').getByText(NOTE).waitFor({ timeout: 30000 });
  log('reopened_after_leaving_office=true');

  await page.reload({ waitUntil: 'domcontentloaded' });
  if (await localIdentity.isVisible({ timeout: 8000 }).catch(() => false)) await localIdentity.click();
  await page.getByText('Welcome back').waitFor({ timeout: 120000 });
  await page.locator('[data-scene-id="home-office"]').waitFor({ timeout: 30000 });
  await panel.getByText(/Identity mode server-account/).waitFor({ timeout: 30000 });
  await signInOffice(page, owner);
  await panel.getByRole('button', { name: `Reopen ${TITLE}` }).click();
  await panel.locator('[data-project-body]').getByText(NOTE).waitFor({ timeout: 30000 });
  log('reopened_after_page_reload=true');

  await page.goto(`${webBase}/${visitHomeHash('other-home-visitor')}`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-home-privacy="other"]').waitFor({ timeout: 30000 });
  await page.locator('[data-home-files="hidden"]').waitFor();
  await page.getByRole('button', { name: 'Enter Office', exact: true }).click();
  await page.locator('[data-scene-id="home-office"]').waitFor({ timeout: 30000 });
  const otherHomeText = await page.locator('body').innerText();
  const workbenchCount = await page.locator('#home-office-workbench').count();
  if (workbenchCount !== 0 || otherHomeText.includes(TITLE) || otherHomeText.includes(NOTE)) {
    throw new Error('other home showed the private office project');
  }
  log('other_home_hides_private_project=true');

  await page.goto(`${webBase}/#/mlv/scene/home-office`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-scene-id="home-office"]').waitFor({ timeout: 30000 });
  await panel.getByText(/Identity mode server-account/).waitFor({ timeout: 30000 });
  await signInOffice(page, other);
  await panel.getByText('No private projects on this account yet.').waitFor({ timeout: 30000 });
  const otherAccountText = await panel.innerText();
  if (otherAccountText.includes(TITLE) || otherAccountText.includes(NOTE)) {
    throw new Error('other account office showed the private project');
  }
  log('other_account_office_hides_private_project=true');
  log('capsule_avatar_replaced=false');
  log('registry_edited=false');
  pass = true;
  log('home_office_private_project_chrome: pass');
} catch (error) {
  const scene = await page.locator('[data-scene-id]').first().getAttribute('data-scene-id').catch(() => '');
  log(`scene=${scene || 'none'} url=${page.url()}`);
  const body = await page.locator('body').innerText().catch(() => '');
  if (body) log(`body=${body.replace(/\s+/g, ' ').slice(0, 800)}`);
  log(`home_office_private_project_chrome: fail (${error.message})`);
  process.exitCode = 1;
} finally {
  await context.close().catch(() => undefined);
  await browser.close().catch(() => undefined);
  if (!vite.killed) vite.kill('SIGTERM');
  await new Promise((resolvePromise) => started.server.close(resolvePromise));
}

const label = preCommit ? `pre-commit ${sha}` : `commit ${sha}`;
const body = [
  'MLV Home office private project Chrome check',
  label,
  pass ? 'result: pass' : 'result: fail',
  preCommit ? 'matches_commit: false' : 'matches_commit: true',
  'channel: chrome',
  `ports: learning host ${hostPort}, mlv-web ${webPort}`,
  'browser_download: not requested',
  'door_journeys_recaptured: false',
  'godot_launched: false',
  'blender_launched: false',
  'capsule_avatar_replaced: false',
  'registry_edited: false',
  ...lines,
  'HUMAN=false RC2=false V1=false full_18_accepted=false',
  '',
].join('\n');
const logName = preCommit
  ? `MLV-OFFICE-PROJECT-CHROME-PRECOMMIT-${sha}.txt`
  : `MLV-OFFICE-PROJECT-CHROME-${sha}.txt`;
const logPath = join(outDir, logName);
writeFileSync(logPath, body);
const digest = createHash('sha256').update(body).digest('hex');
process.stdout.write(`log_path: ${logPath}\n`);
process.stdout.write(`log_sha256: ${digest}\n`);
