#!/usr/bin/env node
/**
 * Completes missing Campus WAIKE Chrome journey steps (system Chrome, channel: chrome).
 * Prior four lesson/review frames at commit 2267b7cb are referenced, not re-captured.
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
const prefix = `MLV-CAMPUS-CHROME-JOURNEY-${sha}`;
const priorSha = '2267b7cbc4f73146b39dcd7708d352167b391f7e';
const learnerId = process.env.MLV_CAMPUS_LEARNER_ID || 'campus-chrome-journey-learner';
const instructorId = process.env.MLV_CAMPUS_INSTRUCTOR_ID || 'campus-chrome-journey-instructor';
const strangerId = process.env.MLV_CAMPUS_STRANGER_ID || 'campus-chrome-journey-stranger';
const secret = process.env.MLV_LOCAL_LEARNING_SECRET || 'local-dev-only';
const webBase = process.env.MLV_WEB_BASE || 'http://127.0.0.1:3930';

const stepStatus = {
  campus_entry: 'prior_evidence',
  learner_auth: 'prior_evidence',
  lesson_render_w01: 'prior_evidence',
  assignment_open_draft_save_submit: 'prior_evidence',
  separate_instructor_session: 'pending',
  instructor_return: 'pending',
  learner_revise_resubmit: 'pending',
  assess_current_revision: 'pending',
  feedback_history_gradebook: 'pending',
  catalog_week_navigation_w02: 'pending',
  persistence_after_reload: 'pending',
  failed_request_surface: 'pending',
  unauthorized_denial: 'pending',
};

const logLines = [];
const shots = [];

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

function log(line) {
  const row = String(line);
  logLines.push(row);
  process.stdout.write(`${row}\n`);
}

function mark(step, status) {
  stepStatus[step] = status;
}

async function waitPanelStatusAfter(page, textPattern, beforeText, { timeout = 120_000 } = {}) {
  const status = panel(page).getByRole('status');
  const prior = beforeText || '';
  await status.filter({ hasText: textPattern }).waitFor({ timeout });
  await page.waitForFunction(
    ([selector, pattern, before]) => {
      const el = document.querySelector(selector);
      const value = el?.textContent || '';
      if (!new RegExp(pattern).test(value)) return false;
      return value !== before;
    },
    ['.mlv-waike-panel [role="status"]', textPattern.source, prior],
    { timeout },
  );
}

async function panelStatusText(page) {
  return (await panel(page).getByRole('status').textContent().catch(() => '')) || '';
}

async function signInLearner(page) {
  await panel(page).getByText('Local learning host is reachable.').waitFor({ timeout: 120_000 });
  await fillPanelInput(page, 'Local learning host dev secret', secret);
  await fillPanelInput(page, 'Learner id for local host', learnerId);
  await panel(page).getByRole('button', { name: 'Sign in learner' }).click();
  await panel(page).getByRole('status').filter({ hasText: /Learner signed in|Opened lesson/ }).waitFor({ timeout: 120_000 });
  await page.getByRole('button', { name: 'Track' }).click();
  await page.getByText('Week lessons (catalog)').waitFor({ timeout: 120_000 });
}

async function signInInstructor(page) {
  await fillPanelInput(page, 'Local learning host dev secret', secret);
  await fillPanelInput(page, 'Instructor id for local host', instructorId);
  await fillPanelInput(page, 'Learner being reviewed', learnerId);
  await panel(page).getByRole('button', { name: 'Sign in instructor' }).click();
  await panel(page).getByText('Instructor signed in').waitFor({ timeout: 120_000 });
}

async function main() {
  mkdirSync(outDir, { recursive: true });
  const journeyStoreDir = resolve(repoRoot, '.local/mlv-learning-sessions');
  for (const id of [learnerId, instructorId, strangerId]) {
    try {
      unlinkSync(join(journeyStoreDir, `${id}.json`));
    } catch {
      // journey ids may not exist yet
    }
  }
  const channel = process.env.MLV_PLAYWRIGHT_CHANNEL === 'chromium' ? undefined : 'chrome';
  if (channel === 'chrome') {
    const chromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
    try {
      execSync(`test -x ${JSON.stringify(chromePath)}`);
    } catch {
      log('real_browser_ran: false');
      log('reason: system Google Chrome not found');
      writeArtifacts(false);
      process.exit(2);
    }
  }

  const { chromium } = await import('playwright');
  const browser = await chromium.launch({
    headless: process.env.MLV_CAMPUS_HEADLESS === '1',
    ...(channel ? { channel } : {}),
  });

  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();

  try {
    await page.addInitScript(() => {
      sessionStorage.setItem('mlv.local_test_identity.active', 'true');
    });
    await page.goto(`${webBase}/#/mlv/campus/gary`, { waitUntil: 'domcontentloaded' });
    const localIdentity = page.getByRole('button', { name: 'Enter local test identity' });
    if (await localIdentity.isVisible({ timeout: 8000 }).catch(() => false)) {
      await localIdentity.click();
    }
    await page.locator('.mlv-topbar').waitFor({ state: 'visible', timeout: 120_000 });
    await page.getByRole('button', { name: 'Open WAIKE console (HARDWARE_ENGINEERING)' }).click();
    await page.locator('.mlv-waike-panel').waitFor({ state: 'visible', timeout: 120_000 });

    await signInLearner(page);
    mark('learner_auth', 'browser');
    await page.locator('.mlv-waike-panel button.mlv-chip', { hasText: /^w02$/ }).click();
    await page.getByLabel('Sanitized lesson markdown').waitFor({ state: 'visible', timeout: 120_000 });
    mark('catalog_week_navigation_w02', 'browser');
    const shotW02 = join(outDir, `${prefix}-desktop-catalog-w02-lesson.png`);
    await page.screenshot({ path: shotW02, fullPage: true });
    shots.push(shotW02);

    await panel(page).getByLabel('Open assignment view for a01').click();
    const draft = panel(page).getByLabel('Assignment draft');
    await draft.waitFor({ state: 'visible', timeout: 120_000 });
    await fillDraft(draft, 'Journey persistence and instructor assess draft.');
    let statusBefore = await panelStatusText(page);
    await panel(page).getByLabel('Save draft').click();
    await waitPanelStatusAfter(page, /Draft saved\./, statusBefore);
    statusBefore = await panelStatusText(page);
    await panel(page).getByLabel('Submit assignment').click();
    await waitPanelStatusAfter(page, /Submission recorded\./, statusBefore);

    await signInInstructor(page);
    mark('separate_instructor_session', 'browser');
    await panel(page).getByLabel('Open instructor desk').click();
    statusBefore = await panelStatusText(page);
    await panel(page).getByLabel('Post instructor feedback').click();
    await waitPanelStatusAfter(page, /Instructor feedback recorded/, statusBefore);
    statusBefore = await panelStatusText(page);
    await panel(page).getByLabel('Return assignment for revision').click();
    await waitPanelStatusAfter(page, /Assignment returned for revision\./, statusBefore);
    mark('instructor_return', 'browser');
    const shotInstructor = join(outDir, `${prefix}-desktop-instructor-return.png`);
    await page.screenshot({ path: shotInstructor, fullPage: true });
    shots.push(shotInstructor);

    await panel(page).getByRole('button', { name: 'Sign in learner' }).click();
    await panel(page).getByLabel('Open assignment view for a01').click();
    await fillDraft(draft, 'Journey revision after instructor return.');
    statusBefore = await panelStatusText(page);
    await panel(page).getByLabel('Save draft').click();
    await waitPanelStatusAfter(page, /Draft saved\./, statusBefore);
    statusBefore = await panelStatusText(page);
    await panel(page).getByLabel('Submit assignment').click();
    await waitPanelStatusAfter(page, /Submission recorded\./, statusBefore);
    mark('learner_revise_resubmit', 'browser');

    await signInInstructor(page);
    await panel(page).getByLabel('Open instructor desk').click();
    await panel(page).getByLabel('Load learner submission revision').click();
    statusBefore = await panelStatusText(page);
    await panel(page).getByLabel('Assess current submission revision').click();
    await waitPanelStatusAfter(page, /Assessment bound to current submission revision/, statusBefore);
    const assessFailed = await panel(page).getByText(/Assessment failed/).count();
    if (assessFailed > 0) {
      const detail = await panel(page).locator('.mlv-warning').last().innerText();
      throw new Error(detail);
    }
    mark('assess_current_revision', 'browser');
    const shotAssess = join(outDir, `${prefix}-desktop-instructor-assess-audit.png`);
    await page.screenshot({ path: shotAssess, fullPage: true });
    shots.push(shotAssess);

    await panel(page).getByRole('button', { name: 'Sign in learner' }).click();
    await panel(page).getByRole('status').filter({ hasText: /Learner signed in|Opened lesson/ }).waitFor({ timeout: 120_000 });
    await panel(page).getByLabel('Open learner review and gradebook').click();
    await panel(page).getByText('Revision history (server)').waitFor({ timeout: 120_000 });
    await panel(page).getByText('Instructor feedback:').waitFor({ timeout: 120_000 });
    await panel(page).getByText('Matches latest submission: true').waitFor({ timeout: 120_000 });
    mark('feedback_history_gradebook', 'browser');
    const shotReview = join(outDir, `${prefix}-desktop-learner-review-gradebook.png`);
    await page.screenshot({ path: shotReview, fullPage: true });
    shots.push(shotReview);

    await page.addInitScript(() => {
      sessionStorage.setItem('mlv.local_test_identity.active', 'true');
    });
    await page.goto(`${webBase}/#/mlv/campus/gary`, { waitUntil: 'domcontentloaded' });
    const postReloadIdentity = page.getByRole('button', { name: 'Enter local test identity' });
    if (await postReloadIdentity.isVisible({ timeout: 8000 }).catch(() => false)) {
      await postReloadIdentity.click();
    }
    await page.locator('.mlv-topbar').waitFor({ state: 'visible', timeout: 120_000 });
    await page.getByRole('button', { name: 'Open WAIKE console (HARDWARE_ENGINEERING)' }).click();
    await panel(page).waitFor({ state: 'visible', timeout: 120_000 });
    await panel(page).getByText('Local learning host is reachable.').waitFor({ timeout: 120_000 });
    await fillPanelInput(page, 'Local learning host dev secret', secret);
    await fillPanelInput(page, 'Learner id for local host', learnerId);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await panel(page).getByRole('button', { name: 'Sign in learner' }).click();
      const signedIn = await panel(page).getByRole('status').filter({ hasText: /Learner signed in|Opened lesson/ })
        .waitFor({ timeout: 30_000 })
        .then(() => true)
        .catch(() => false);
      if (signedIn) break;
      if (attempt === 2) {
        const alerts = await panel(page).locator('[role=alert]').allTextContents();
        throw new Error(`persist_learner_sign_in_failed: ${alerts.join('; ')}`);
      }
    }
    await panel(page).getByLabel('Open learner review and gradebook').click();
    await panel(page).getByText('Matches latest submission: true').waitFor({ timeout: 120_000 });
    mark('persistence_after_reload', 'browser');
    const shotPersist = join(outDir, `${prefix}-desktop-persistence-review.png`);
    await page.screenshot({ path: shotPersist, fullPage: true });
    shots.push(shotPersist);

    await fillPanelInput(page, 'Local learning host dev secret', 'wrong-secret-on-purpose');
    await fillPanelInput(page, 'Learner id for local host', 'wrong-learner');
    await panel(page).getByRole('button', { name: 'Sign in learner' }).click();
    await panel(page).getByRole('alert').filter({ hasText: /Sign-in failed/ }).waitFor({ timeout: 120_000 });
    mark('failed_request_surface', 'browser');
    const shotFailed = join(outDir, `${prefix}-desktop-sign-in-failed.png`);
    await page.screenshot({ path: shotFailed, fullPage: true });
    shots.push(shotFailed);

    await fillPanelInput(page, 'Local learning host dev secret', secret);
    await fillPanelInput(page, 'Instructor id for local host', strangerId);
    await fillPanelInput(page, 'Learner being reviewed', learnerId);
    await panel(page).getByRole('button', { name: 'Sign in instructor' }).click();
    await panel(page).getByLabel('Open instructor desk').click();
    await panel(page).getByLabel('Return assignment for revision').click();
    await panel(page).getByRole('alert').filter({ hasText: /Return failed|Instructor feedback failed|instructor_return_denied/ }).waitFor({ timeout: 120_000 });
    mark('unauthorized_denial', 'browser');
    const shotDenied = join(outDir, `${prefix}-desktop-unauthorized-denial.png`);
    await page.screenshot({ path: shotDenied, fullPage: true });
    shots.push(shotDenied);

    log('real_browser_ran: true');
    log(`channel: ${channel || 'bundled-chromium'}`);
    log(`learner_id: ${learnerId}`);
    log(`prior_four_frame_commit: ${priorSha}`);
    log(`new_screenshots: ${shots.length}`);
    writeArtifacts(true);
  } catch (error) {
    log('real_browser_ran: false');
    log(`reason: ${error.message}`);
    writeArtifacts(false);
    process.exitCode = 1;
  } finally {
    await context.close().catch(() => undefined);
    await browser.close();
  }
}

function writeArtifacts(ran) {
  const logPath = join(outDir, `${prefix}.txt`);
  const body = [
    'MLV-CAMPUS-CHROME journey completion log (automated attestations only — not HUMAN visual approval)',
    `commit ${sha}`,
    '',
    'prior_evidence_log:',
    `  v1-completion-coordination-20261103/inbox/MLV-CAMPUS-CHROME-${priorSha}.txt`,
    'prior_four_frames_not_recaptured: desktop-lesson, desktop-review, narrow-lesson, narrow-review',
    '',
    'step_attestation:',
    ...Object.entries(stepStatus).map(([step, status]) => `  ${step}: ${status}`),
    '',
    ...logLines,
    '',
    'new_screenshot_paths:',
    ...shots.map((path) => `  - ${path}`),
    '',
    'HUMAN=false RC2=false V1=false',
    'EOF',
  ].join('\n');
  writeFileSync(logPath, body);
  log(`log_path: ${logPath}`);
  log(`log_sha256: ${createHash('sha256').update(body).digest('hex')}`);
}

await main();
