#!/usr/bin/env node
/**
 * Focused Chrome regression: learner reaches assessed score, failed re-auth clears protected UI.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = process.env.MLV_CAMPUS_BROWSER_OUT
  || resolve(repoRoot, '../../../v1-completion-coordination-20261103/inbox');
const sha = execSync('git rev-parse HEAD', { cwd: repoRoot, encoding: 'utf8' }).trim();
const prefix = `MLV-CAMPUS-CHROME-PRIVACY-${sha}`;
const learnerId = process.env.MLV_CAMPUS_LEARNER_ID || 'campus-chrome-privacy-learner';
const instructorId = process.env.MLV_CAMPUS_INSTRUCTOR_ID || 'campus-chrome-privacy-instructor';
const secret = process.env.MLV_LOCAL_LEARNING_SECRET || 'local-dev-only';
const webBase = process.env.MLV_WEB_BASE || 'http://127.0.0.1:3930';

const logLines = [];

function log(line) {
  logLines.push(String(line));
  process.stdout.write(`${line}\n`);
}

function panel(page) {
  return page.locator('.mlv-waike-panel');
}

async function fillDraft(locator, text) {
  await locator.click();
  await locator.fill(text);
  await locator.evaluate((el, value) => {
    const prototype = el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value');
    if (descriptor?.set) descriptor.set.call(el, value);
    else el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, text);
}

async function fillPanelInput(page, label, text) {
  const input = panel(page).getByLabel(label);
  await fillDraft(input, text);
}

async function signInLearner(page) {
  await panel(page).getByText('Local learning host is reachable.').waitFor({ timeout: 120_000 });
  await fillPanelInput(page, 'Local learning host dev secret', secret);
  await fillPanelInput(page, 'Learner id for local host', learnerId);
  await panel(page).getByRole('button', { name: 'Sign in learner' }).click();
  await panel(page).getByRole('status').filter({ hasText: /Learner signed in|Opened lesson/ }).waitFor({ timeout: 120_000 });
}

async function main() {
  const journeyStoreDir = resolve(repoRoot, '.local/mlv-learning-sessions');
  for (const id of [learnerId, instructorId]) {
    try {
      unlinkSync(join(journeyStoreDir, `${id}.json`));
    } catch {
      // fresh learner store for deterministic privacy run
    }
  }
  const { chromium } = await import('playwright');
  const channel = process.env.PLAYWRIGHT_CHROME_CHANNEL || 'chrome';
  const browser = await chromium.launch({ channel, headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  const shots = [];

  try {
    await page.addInitScript(() => {
      sessionStorage.setItem('mlv.local_test_identity.active', 'true');
    });
    await page.goto(`${webBase}/#/mlv/campus/gary`, { waitUntil: 'domcontentloaded' });
    const localIdentity = page.getByRole('button', { name: 'Enter local test identity' });
    if (await localIdentity.isVisible({ timeout: 8000 }).catch(() => false)) {
      await localIdentity.click();
    }
    await page.getByText('Welcome back').waitFor({ timeout: 120_000 });
  await page.goto(`${webBase}/#/mlv/academic/courses?campus=gary&track=HARDWARE_ENGINEERING`, {
      waitUntil: 'domcontentloaded',
    });
    await page.getByRole('heading', { name: 'WAIKE Academic Center' }).waitFor({ timeout: 120_000 });
    await panel(page).waitFor({ state: 'visible', timeout: 120_000 });
    await signInLearner(page);
    await panel(page).getByRole('button', { name: 'Track' }).click();
    await panel(page).getByLabel('Open lesson w01').click();
    await panel(page).getByLabel('Open assignment view for a01').click();
    const draft = panel(page).getByLabel('Assignment draft');
    await draft.fill('Privacy regression draft for HARDWARE_ENGINEERING a01.');
    await panel(page).getByLabel('Submit assignment').click();
    await panel(page).getByRole('status').filter({ hasText: /Submission recorded/ }).waitFor({ timeout: 120_000 });

    await fillPanelInput(page, 'Instructor id for local host', instructorId);
    await fillPanelInput(page, 'Learner being reviewed', learnerId);
    await panel(page).getByRole('button', { name: 'Sign in instructor' }).click();
    await panel(page).getByRole('status').filter({ hasText: /Instructor signed in/ }).waitFor({ timeout: 120_000 });
    await panel(page).getByLabel('Open instructor desk').click();
    await panel(page).getByLabel('Post instructor feedback').click();
    await panel(page).getByLabel('Load learner submission revision').click();
    await fillPanelInput(page, 'Assessment score', '84');
    await panel(page).getByLabel('Assess current submission revision').click();
    await panel(page).getByRole('status').filter({ hasText: /Assessment bound/ }).waitFor({ timeout: 120_000 });

    await panel(page).getByRole('button', { name: 'Sign in learner' }).click();
    await panel(page).getByRole('status').filter({ hasText: /Learner signed in|Opened lesson/ }).waitFor({ timeout: 120_000 });
    await panel(page).getByLabel('Open learner review and gradebook').click();
    await panel(page).getByText('Assessment score (server): 84').waitFor({ timeout: 120_000 });

    await fillPanelInput(page, 'Local learning host dev secret', 'wrong-secret-on-purpose');
    await panel(page).getByRole('button', { name: 'Sign in learner' }).click();
    await panel(page).getByRole('alert').filter({ hasText: /Sign-in failed: invalid_local_secret/ }).waitFor({
      timeout: 120_000,
    });

    const scoreVisible = await panel(page).getByText(/Assessment score \(server\): 8\d/).count();
    const gradebookPre = await panel(page).locator('pre.mlv-waike-pre').count();
    const alertText = await panel(page).locator('[role=alert]').last().innerText();
    const shotPath = join(outDir, `${prefix}-desktop-sign-in-failed.png`);
    await page.screenshot({ path: shotPath, fullPage: true });
    shots.push(shotPath);

    log(`failed_reauth_alert: ${alertText.trim()}`);
    log(`prior_score_visible_after_failed_reauth: ${scoreVisible > 0}`);
    log(`gradebook_pre_blocks_after_failed_reauth: ${gradebookPre}`);

    if (scoreVisible > 0) {
      throw new Error('protected_assessment_score_still_visible');
    }
    if (gradebookPre > 0) {
      throw new Error('protected_gradebook_payload_still_visible');
    }

    const shotHash = createHash('sha256').update(await page.screenshot()).digest('hex');
    log(`screenshot_path: ${shotPath}`);
    log(`screenshot_sha256: ${shotHash}`);
    log('privacy_reauth_regression: pass');
    writeLog(sha, true, shots);
  } catch (error) {
    log(`privacy_reauth_regression: fail (${error.message})`);
    writeLog(sha, false, shots);
    process.exitCode = 1;
  } finally {
    await context.close().catch(() => undefined);
    await browser.close();
  }
}

function writeLog(commitSha, pass, shots) {
  const logPath = join(outDir, `${prefix}.txt`);
  const body = [
    'MLV campus Chrome privacy re-auth regression (not HUMAN acceptance)',
    `commit ${commitSha}`,
  pass ? 'result: pass' : 'result: fail',
    ...logLines,
    'screenshots:',
    ...shots.map((p) => `  - ${p}`),
    'HUMAN=false RC2=false V1=false',
  ].join('\n');
  writeFileSync(logPath, body);
  log(`log_path: ${logPath}`);
  log(`log_sha256: ${createHash('sha256').update(body).digest('hex')}`);
}

mkdirSync(outDir, { recursive: true });
await main();
