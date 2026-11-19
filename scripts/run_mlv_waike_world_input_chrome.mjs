#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const evidence = process.env.MLV_WAIKE_EVIDENCE_DIR;
const config = JSON.parse(readFileSync(process.env.MLV_INTEGRATION_CONFIG, 'utf8'));
assert.ok(evidence, 'Use the existing isolated MLV/WAIKE launcher');
const source = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const report = { source, normalLocalHub: true, physicalDevice: false, runs: [] };
const browser = await chromium.launch({
  channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  for (const touch of [false, true]) {
    const run = { mode: touch ? 'touch-emulated' : 'desktop', steps: [], errors: [] };
    report.runs.push(run);
    const context = await browser.newContext({
      viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 900 },
      isMobile: touch, hasTouch: touch, reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror', error => run.errors.push(String(error)));
    const world = page.locator('[data-world-runtime="authoritative"]');
    const canvas = world.locator('.mlv-world-canvas');
    const workspace = page.getByRole('region', { name: 'Connected My WAIKE', exact: true });
    const act = control => touch ? control.tap() : control.click();
    const button = name => page.getByRole('button', { name, exact: true });
    const mark = (name, detail = {}) => {
      run.steps.push({ name, ...detail });
      console.log(run.mode + ' ' + name);
    };
    const pose = () => world.evaluate(node => ({
      x: Number(node.dataset.avatarX), z: Number(node.dataset.avatarZ), scene: node.dataset.sceneId,
    }));
    const distance = (from, to) => Math.hypot(from.x - to.x, from.z - to.z);
    const waitForScene = async scene => {
      await world.and(page.locator('[data-scene-id="' + scene + '"]')).waitFor();
      await canvas.locator('canvas').waitFor();
    };
    async function waitForMovement(start) {
      const end = Date.now() + 5500;
      while (Date.now() < end) {
        const moved = distance(start, await pose());
        if (moved > 0.20) return Number(moved.toFixed(2));
        await page.waitForTimeout(55);
      }
      throw new Error('World controls did not move the avatar from ' + JSON.stringify(start));
    }
    async function moveWith(key, release = true) {
      await canvas.focus();
      const start = await pose();
      await page.keyboard.down(key);
      try { return await waitForMovement(start); }
      finally { if (release) await page.keyboard.up(key); }
    }
    async function remainsStill(name) {
      const start = await pose();
      await page.waitForTimeout(280);
      const end = await pose();
      assert.deepEqual(end, start, name);
    }
    async function openCourse(name) {
      await workspace.getByLabel('School site', { exact: true }).fill(config.site);
      await workspace.getByLabel('WAIKE username', { exact: true }).fill(name);
      await workspace.getByLabel('WAIKE password', { exact: true }).fill(config.password);
      await act(workspace.getByRole('button', { name: 'Sign in to WAIKE', exact: true }));
      await act(workspace.getByRole('button', { name: 'Start or resume learning', exact: true }));
      await workspace.getByRole('heading', { name: 'Lessons', exact: true }).waitFor();
    }
    try {
      await page.goto('http://127.0.0.1:3943/');
      await act(button('Enter local test identity'));
      await act(button('Go to Home'));
      await waitForScene('home-yard');
      if (touch) {
        const stick = world.getByRole('slider', { name: 'Move avatar', exact: true });
        await stick.scrollIntoViewIfNeeded();
        const box = await stick.boundingBox();
        assert.ok(box);
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        const cdp = await context.newCDPSession(page);
        const start = await pose();
        try {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 32, y }] });
          mark('Home touch stick moved avatar', { distanceMeters: await waitForMovement(start) });
        } finally {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
          await cdp.detach();
        }
        await remainsStill('touch release stops movement');
        await act(button('Go to Campus'));
      } else {
        mark('Home keyboard moved avatar', { distanceMeters: await moveWith('w', false) });
        const watchBlur = await page.evaluateHandle(() => {
          const observed = { fired: false };
          addEventListener('blur', () => { observed.fired = true; }, { once: true });
          return observed;
        });
        const other = await context.newPage();
        await other.bringToFront();
        await other.waitForTimeout(220);
        const native = await watchBlur.evaluate(event => event.fired);
        await other.close();
        await page.bringToFront();
        if (!native) await page.evaluate(() => window.dispatchEvent(new Event('blur')));
        await canvas.focus();
        await remainsStill('blur cleared a held key');
        await page.keyboard.down('w');
        await remainsStill('OS repeat did not re-arm a held key after blur');
        await page.keyboard.up('w');
        mark('Blur and restore cleared held movement', { nativeBrowserBlur: native, newMovementMeters: await moveWith('s') });

        await moveWith('w', false);
        await act(button('Phone'));
        const phone = page.getByRole('dialog', { name: 'Phone', exact: true });
        await phone.waitFor();
        await page.keyboard.down('d');
        await remainsStill('modal suppresses newly pressed world keys');
        await page.keyboard.up('d');
        await phone.getByRole('button', { name: '×', exact: true }).click();
        await phone.waitFor({ state: 'detached' });
        await canvas.focus();
        await page.keyboard.down('w');
        await remainsStill('modal close did not replay a held key');
        await page.keyboard.up('w');
        mark('Phone modal suspended movement and resumed on fresh press');

        await moveWith('s', false);
        await page.keyboard.press('c');
        await waitForScene('transit');
        await canvas.focus();
        await page.keyboard.down('s');
        await remainsStill('route transition cleared the old direction');
        await page.keyboard.up('s');
        mark('Keyboard route to Campus cleared held movement');
      }
      await waitForScene('transit');
      await act(button('Open WAIKE console'));
      const username = workspace.getByLabel('WAIKE username', { exact: true });
      await username.fill('asd');
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.down('w');
      await remainsStill('WAIKE sign-in field did not move the avatar');
      await page.keyboard.up('w');
      assert.equal(await username.inputValue(), 'aswd');
      await page.keyboard.press('Space');
      assert.equal(await username.inputValue(), 'asw d');
      mark('WAIKE native text, arrows and Space retained their behavior');

      await openCourse(touch ? 'learner-mobile' : 'learner');
      assert.equal(await workspace.getByRole('button', { name: 'Instructor review', exact: true }).count(), 0);
      await act(workspace.getByRole('button', { name: 'Assignments', exact: true }));
      await workspace.getByLabel('Available assignment', { exact: true }).selectOption('ISH-4505');
      const draft = workspace.getByLabel('Your case response (JSON)', { exact: true });
      await draft.press('Home');
      const before = await draft.inputValue();
      const observedInput = await draft.evaluateHandle(element => {
        const observed = { down: false, prevented: false, input: false, typed: false };
        element.addEventListener('keydown', event => {
          observed.down = event.key === 'a';
          setTimeout(() => { observed.prevented = event.defaultPrevented; }, 0);
        }, { once: true });
        element.addEventListener('input', event => {
          observed.input = true;
          observed.typed = event.data === 'a';
        }, { once: true });
        return observed;
      });
      await page.keyboard.down('a');
      await remainsStill('authenticated assessment editor did not move the avatar');
      await page.keyboard.up('a');
      run.assessmentInput = await observedInput.jsonValue();
      assert.equal(run.assessmentInput.prevented, false);
      assert.ok(run.assessmentInput.input, 'Native assessment input event was not delivered');
      assert.equal((await draft.inputValue()).length, before.length + 1, 'Assessment draft did not retain this character');
      mark('Authenticated learner assessment kept keyboard input');
      mark('Fresh world key worked after leaving the input in the same scene', {
        distanceMeters: await moveWith('w'),
      });
      page.once('dialog', dialog => dialog.accept());
      await act(workspace.getByRole('button', { name: 'Sign out of WAIKE', exact: true }));
      await openCourse('teacher');
      await act(workspace.getByRole('button', { name: 'Instructor review', exact: true }));
      const assignment = workspace.getByLabel('Assignment to review', { exact: true });
      await assignment.focus();
      await page.keyboard.down('ArrowDown');
      await remainsStill('instructor select kept arrow navigation out of the world');
      await page.keyboard.up('ArrowDown');
      await page.keyboard.press('Escape');
      mark('Authenticated instructor queue controls kept keyboard focus');
      await page.screenshot({ path: join(evidence, run.mode + '-waike-focus.png') });

      await act(button('Go to Home'));
      await waitForScene('home-yard');
      const fresh = await moveWith('w');
      await act(button('Go to Gallery'));
      await waitForScene('gallery-lobby');
      await page.screenshot({ path: join(evidence, run.mode + '-gallery-return.png') });
      mark('Home and Gallery return preserved world movement', { newMovementMeters: fresh });
      assert.deepEqual(run.errors, []);
      run.result = 'PASS';
    } catch (error) {
      run.result = 'FAIL';
      run.failure = error.stack;
      await page.screenshot({ path: join(evidence, run.mode + '-navigation-failure.png') }).catch(() => {});
    } finally {
      await context.close();
      writeFileSync(join(evidence, 'world-input-journeys.json'), JSON.stringify(report, null, 2) + '\n');
    }
  }
} finally {
  await browser.close();
}
process.exitCode = report.runs.every(run => run.result === 'PASS') ? 0 : 1;
