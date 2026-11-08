#!/usr/bin/env node
/**
 * One system-Chrome check: account switch clears the previous score.
 * Does not replay the full assess journey. Uses Playwright channel chrome.
 */
import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

import { createLocalMlvLearningHost } from '../packages/shared/src/campus/localMlvLearningHost.js';
import { startLocalMlvLearningServer } from '../packages/shared/src/campus/localMlvLearningServer.js';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(repoRoot, '../../../v1-completion-coordination-20261103/inbox');
const sha = execSync('git rev-parse HEAD', { cwd: repoRoot, encoding: 'utf8' }).trim();
const NOW = '2026-11-01T00:00:00.000Z';
const webBase = process.env.MLV_WEB_BASE || 'http://127.0.0.1:3930';
const lines = [];
const log = (line) => {
  lines.push(String(line));
  process.stdout.write(`${line}\n`);
};

let listeners = '';
try {
  listeners = execSync('lsof -nP -iTCP:3001 -sTCP:LISTEN; lsof -nP -iTCP:5173 -sTCP:LISTEN; lsof -nP -iTCP:3929 -sTCP:LISTEN; lsof -nP -iTCP:3930 -sTCP:LISTEN', {
    encoding: 'utf8',
  });
} catch (error) {
  listeners = error.stdout?.toString?.() || '';
}
log(listeners.trim());
if (listeners.includes('*:3001') || listeners.includes(':3001')) {
  log('beatlink_3001_left_listening');
}
if (listeners.includes('*:5173') || listeners.includes(':5173')) {
  log('beatlink_5173_left_listening');
}

const host = createLocalMlvLearningHost({
  repoRoot,
  storeDir: join(repoRoot, '.local/mlv-account-switch-chrome'),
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
  draft: 'Account switch chrome draft.',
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
  feedback: 'Reviewed on the server account.',
  now: NOW,
});
if (!feedback.ok) throw new Error(feedback.reason || 'feedback');
const assessed = host.writeInstructorAssessment(instructorSession.token, {
  targetLearnerId: learner.learner_id,
  assignmentId: 'a01',
  score: 84,
  note: 'Server account assessment.',
  submission_revision_id: submitted.assignment_progress.submission.revision_id,
  now: NOW,
});
if (!assessed.ok) throw new Error(assessed.reason || 'assess');
host.signOut(learnerSession.token);

const started = await startLocalMlvLearningServer(host, { port: 3929, hostName: '127.0.0.1' });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext();
const page = await context.newPage();
page.on('response', (res) => {
  if (!res.url().includes(':3929')) return;
  log(`${res.status()} ${res.url().replace('http://127.0.0.1:3929', '')}`);
});
let pass = false;
try {
  await page.addInitScript(() => {
    sessionStorage.setItem('mlv.local_test_identity.active', 'true');
  });
  await page.goto(`${webBase}/#/mlv/campus/gary`, { waitUntil: 'domcontentloaded' });
  const localIdentity = page.getByRole('button', { name: 'Enter local test identity' });
  if (await localIdentity.isVisible({ timeout: 8000 }).catch(() => false)) await localIdentity.click();
  await page.getByText('Welcome back').waitFor({ timeout: 120000 });
  await page.goto(`${webBase}/#/mlv/academic/courses?campus=gary&track=HARDWARE_ENGINEERING`, {
    waitUntil: 'domcontentloaded',
  });
  const panel = page.locator('.mlv-waike-panel');
  await panel.waitFor({ state: 'visible', timeout: 120000 });
  await panel.getByText('Identity mode server-account').waitFor({ timeout: 30000 });
  await panel.getByLabel('Learner server account id').fill(learner.account_id);
  await panel.getByLabel('Learner server account secret').fill(learner.account_secret);
  await panel.getByLabel('Learner id for local host').fill('forged-learner-from-the-browser');
  const filled = await panel.locator('input').evaluateAll((els) => els.map((el) => ({
    label: el.getAttribute('aria-label'),
    length: el.value.length,
  })));
  log(`filled_inputs=${JSON.stringify(filled)}`);
  await panel.getByRole('button', { name: 'Sign in learner' }).click();
  await panel.getByText(/Server learner|Opened lesson/).first().waitFor({ timeout: 20000 });
  const typedLearnerId = await panel.getByLabel('Learner id for local host').inputValue();
  if (typedLearnerId !== 'forged-learner-from-the-browser') {
    throw new Error(`typed learner id changed to ${typedLearnerId}`);
  }
  log(`signed_in_server_learner=${learner.learner_id}`);
  log('forged_browser_learner_id_not_used=true');
  await panel.getByLabel('Open learner review and gradebook').click();
  await panel.getByText('Assessment score (server): 84').waitFor({ timeout: 120000 });
  log('score_visible_before_switch=84');
  await panel.getByLabel('Learner server account id').fill('acct_ffffffffffffffffffffffff');
  await panel.getByRole('alert').filter({ hasText: /Account changed while a session was active/ }).waitFor({ timeout: 30000 });
  await panel.getByText('Assessment score (server): 84').waitFor({ state: 'hidden', timeout: 30000 });
  log('prior_score_visible_after_account_switch=false');
  pass = true;
  log('account_switch_chrome: pass');
} catch (error) {
  const panelText = await page.locator('.mlv-waike-panel').innerText().catch(() => '');
  if (panelText) log(`panel_text=${panelText.slice(0, 1500)}`);
  log(`account_switch_chrome: fail (${error.message})`);
  process.exitCode = 1;
} finally {
  await context.close().catch(() => undefined);
  await browser.close().catch(() => undefined);
  await new Promise((resolvePromise) => started.server.close(resolvePromise));
}

const body = [
  'MLV account-switch Chrome check (not HUMAN, RC2, or V1 acceptance)',
  `commit ${sha}`,
  pass ? 'result: pass' : 'result: fail',
  'channel: chrome',
  'ports: learning host 3929, mlv-web 3930',
  'browser_download: not requested',
  ...lines,
  'HUMAN=false RC2=false V1=false full_18_accepted=false',
  '',
].join('\n');
const logPath = join(outDir, `MLV-ACCOUNT-SWITCH-CHROME-${sha}.txt`);
writeFileSync(logPath, body);
const digest = createHash('sha256').update(body).digest('hex');
process.stdout.write(`log_path: ${logPath}\n`);
process.stdout.write(`log_sha256: ${digest}\n`);
