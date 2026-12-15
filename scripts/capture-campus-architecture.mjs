/**
 * Character-scale walkthrough stills from the shipping WorldRuntime.
 * Exterior arrival uses CampusWorld massing. Gallery and learning use
 * WorldGeometry interiors. HUMAN and PIXEL gates stay false.
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from '../apps/mlv-web/node_modules/vite/dist/node/index.js';

const out = process.env.CAMPUS_ARCH_OUT;
assert.ok(out, 'CAMPUS_ARCH_OUT is required');
assert.ok(!process.env.VITE_SUPABASE_URL && !process.env.VITE_SUPABASE_ANON_KEY);
mkdirSync(out, { recursive: true });

const slugs = ['gary', 'ghana', 'guyana', 'geelong', 'germany', 'gaza', 'graham-land'];
const views = ['arrival', 'gallery', 'learning'];
const host = '127.0.0.1';
const port = Number(process.env.CAMPUS_ARCH_PORT || 3942);
const base = `http://${host}:${port}`;
const server = await createServer({
  root: resolve('apps/mlv-web'),
  envFile: false,
  server: { host, port, strictPort: true, open: false },
  logLevel: 'error',
  cacheDir: join(out, 'vite-cache'),
});

const report = { browser: '', shots: [], errors: [], deniedNonlocalRequests: 0 };
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  report.browser = browser.version();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(25000);
  page.on('pageerror', (error) => report.errors.push(error.message));
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin === base) return route.continue();
    if (/jsdelivr\.net|gstatic\.com|googleapis\.com|fonts\.google\.com/.test(url.hostname)) return route.continue();
    report.deniedNonlocalRequests += 1;
    return route.abort();
  });
  await page.goto(base);
  await page.getByRole('button', { name: 'Enter local test identity', exact: true }).click();
  await page.locator('[data-world-runtime]').waitFor();

  async function shot(sceneId, file) {
    await page.evaluate((hash) => { window.location.hash = hash; }, `#/mlv/scene/${sceneId}`);
    await page.locator(`[data-scene-id="${sceneId}"]`).waitFor();
    await page.waitForTimeout(sceneId.endsWith('-arrival') ? 1400 : 900);
    const canvas = page.locator('.mlv-world-canvas');
    const target = join(out, file);
    await canvas.screenshot({ path: target });
    const box = await page.locator('[data-world-runtime]').evaluate((el) => ({
      scene: el.getAttribute('data-scene-id'),
      avatarY: el.getAttribute('data-avatar-y'),
    }));
    assert.equal(box.scene, sceneId);
    report.shots.push({ sceneId, file, avatarY: box.avatarY });
  }

  for (const slug of slugs) {
    for (const view of views) await shot(`${slug}-${view}`, `${slug}-${view}.png`);
  }
  await shot('home-yard', 'boundary-home-yard.png');
  await shot('home-living', 'boundary-home-living.png');
  await shot('gallery-lobby', 'boundary-gallery-lobby.png');
  writeFileSync(join(out, 'CAPTURE.json'), JSON.stringify({
    note: 'Runtime stills. Digitally verified implementation only. Artistic refinement is pending. Not a pixel pass and not human art approval.',
    digitally_verified_implementation: true,
    artistic_refinement: 'pending',
    PIXEL_7GC_CAMPUS_PASS: false,
    HUMAN_7GC_SPATIAL_FIDELITY_PASS: false,
    HUMAN_ART_APPROVED: false,
    RC2_READY: false,
    V1_0_0_RELEASE_AUTHORIZED: false,
    ...report,
  }, null, 2));
  const fatal = report.errors.filter((message) => !/Failed to fetch/i.test(message));
  if (fatal.length) {
    console.error(fatal.join('\n'));
    process.exitCode = 1;
  }
} finally {
  await browser?.close();
  await server.close();
}
