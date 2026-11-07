#!/usr/bin/env node
/**
 * Campus WAIKE console walk using system Google Chrome (Playwright channel: chrome).
 * Does not download Playwright browser binaries.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = process.env.MLV_CAMPUS_BROWSER_OUT
  || resolve(repoRoot, '../../../v1-completion-coordination-20261103/inbox');
const sha = execSync('git rev-parse HEAD', { cwd: repoRoot, encoding: 'utf8' }).trim();
const prefix = `MLV-CAMPUS-CHROME-${sha}`;
const learnerId = process.env.MLV_CAMPUS_LEARNER_ID || 'campus-chrome-he-learner';
const instructorId = process.env.MLV_CAMPUS_INSTRUCTOR_ID || 'campus-chrome-he-instructor';
const secret = process.env.MLV_LOCAL_LEARNING_SECRET || 'local-dev-only';
const webBase = process.env.MLV_WEB_BASE || 'http://127.0.0.1:3930';

const logLines = [];

function log(line) {
  const row = String(line);
  logLines.push(row);
  process.stdout.write(`${row}\n`);
}

async function main() {
  mkdirSync(outDir, { recursive: true });
  const channel = process.env.MLV_PLAYWRIGHT_CHANNEL === 'chromium' ? undefined : 'chrome';
  if (channel === 'chrome') {
    const chromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
    try {
      execSync(`test -x ${JSON.stringify(chromePath)}`);
    } catch {
      log('real_browser_ran: false');
      log('reason: system Google Chrome not found');
      writeArtifacts(false, []);
      process.exit(2);
    }
  }

  const { chromium } = await import('playwright');
  const browser = await chromium.launch({
    headless: process.env.MLV_CAMPUS_HEADLESS === '1',
    ...(channel ? { channel } : {}),
  });

  const shots = [];
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const narrow = await browser.newContext({ viewport: { width: 390, height: 844 } });

  try {
    for (const [label, context] of [['desktop', desktop], ['narrow', narrow]]) {
      const page = await context.newPage();
      await page.addInitScript(() => {
        sessionStorage.setItem('mlv.local_test_identity.active', 'true');
      });
      await page.goto(`${webBase}/`, { waitUntil: 'domcontentloaded' });
      const localIdentity = page.getByRole('button', { name: 'Enter local test identity' });
      if (await localIdentity.isVisible({ timeout: 5000 }).catch(() => false)) {
        await localIdentity.click();
      }
      await page.locator('.mlv-topbar').waitFor({ state: 'visible', timeout: 120_000 });
      await page.goto(`${webBase}/#/mlv/campus/gary`, { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'Open WAIKE console (HARDWARE_ENGINEERING)' }).click();
      await page.locator('.mlv-waike-panel').waitFor({ state: 'visible', timeout: 120_000 });

      await page.getByLabel('Local learning host dev secret').fill(secret);
      await page.getByLabel('Learner id for local host').fill(learnerId);
      await page.getByRole('button', { name: 'Sign in learner' }).click();
      await page.getByRole('button', { name: 'Open lesson w01' }).click();
      await page.getByLabel('Sanitized lesson markdown').waitFor({ state: 'visible', timeout: 120_000 });

      await page.locator('.mlv-waike-panel').getByRole('button', { name: 'Open assignment a01', exact: true }).click();
      const draft = page.getByLabel('Assignment draft');
      await draft.waitFor({ state: 'visible', timeout: 120_000 });
      await draft.fill('Campus chrome walk draft for HARDWARE_ENGINEERING a01.');
      await page.getByRole('button', { name: 'Save draft' }).click();
      await page.getByRole('button', { name: 'Submit assignment' }).click();

      const shotLesson = join(outDir, `${prefix}-${label}-lesson.png`);
      await page.screenshot({ path: shotLesson, fullPage: true });
      shots.push(shotLesson);

      await page.getByLabel('Instructor id for local host').fill(instructorId);
      await page.getByLabel('Learner being reviewed').fill(learnerId);
      await page.getByRole('button', { name: 'Sign in instructor' }).click();
      await page.getByRole('button', { name: 'Open instructor desk' }).click();
      await page.getByRole('button', { name: 'Post instructor feedback' }).click();
      await page.getByRole('button', { name: 'Return assignment for revision' }).click();
      await page.getByRole('button', { name: 'Sign in learner' }).click();
      await page.locator('.mlv-waike-panel').getByRole('button', { name: 'Open assignment a01', exact: true }).click();
      await draft.fill('Campus chrome walk revision after instructor return.');
      await page.getByRole('button', { name: 'Save draft' }).click();
      await page.getByRole('button', { name: 'Submit assignment' }).click();

      await page.getByRole('button', { name: 'Sign in instructor' }).click();
      await page.getByRole('button', { name: 'Open instructor desk' }).click();
      await page.getByRole('button', { name: 'Load learner submission revision' }).click();
      await page.getByRole('button', { name: 'Assess current submission revision' }).click();

      await page.getByRole('button', { name: 'Open learner review and gradebook' }).click();
      const shotReview = join(outDir, `${prefix}-${label}-review.png`);
      await page.screenshot({ path: shotReview, fullPage: true });
      shots.push(shotReview);
      await context.close();
    }

    log('real_browser_ran: true');
    log(`channel: ${channel || 'bundled-chromium'}`);
    log(`learner_id: ${learnerId}`);
    log(`screenshots: ${shots.length}`);
    writeArtifacts(true, shots);
  } catch (error) {
    log('real_browser_ran: false');
    log(`reason: ${error.message}`);
    writeArtifacts(false, shots);
    process.exitCode = 1;
  } finally {
    await desktop.close().catch(() => undefined);
    await narrow.close().catch(() => undefined);
    await browser.close();
  }
}

function writeArtifacts(ran, shots) {
  const logPath = join(outDir, `${prefix}.txt`);
  const body = [
    'MLV-CAMPUS-CHROME journey log (automated attestations only — not HUMAN visual approval)',
    `commit ${sha}`,
    '',
    ...logLines,
    '',
    'screenshot_paths:',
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
