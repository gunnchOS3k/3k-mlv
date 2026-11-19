#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const origin = process.env.MLV_PRIVACY_WEB_URL;
const output = process.env.MLV_PRIVACY_EVIDENCE_DIR;
assert.ok(output && origin.startsWith('http://127.0.0.1:'));
const backend = 'http://127.0.0.1:3953';
const authKey = 'sb-127-auth-token';
const fixedTime = '2026-01-01T00:00:00.000Z';
const accounts = {
  alice: { id: 'a0000000-0000-4000-8000-000000000001', name: 'Disposable Alice' },
  bob: { id: 'b0000000-0000-4000-8000-000000000002', name: 'Disposable Bob' },
};

function fixtureSession(key) {
  const account = accounts[key];
  return {
    token_type: 'bearer', access_token: 'software-test-' + key, refresh_token: 'refresh-' + key,
    expires_at: Math.floor(Date.now() / 1000) + 600, expires_in: 600,
    user: { id: account.id, aud: 'authenticated', role: 'authenticated',
      email: key + '@example.test', app_metadata: {}, user_metadata: { full_name: account.name } },
  };
}
function node(key, slug, id) {
  return { id, owner_id: accounts[key].id, name: slug + '.txt', mime_type: 'text/plain',
    size_bytes: 64, visibility: 'private', storage_key: accounts[key].id + '/' + slug + '.txt',
    metadata: {}, sha256: null, deleted_at: null, updated_at: fixedTime, created_at: fixedTime };
}
const aliceNote = node('alice', 'alice-private-note', 'a1000000-0000-4000-8000-000000000001');
const slowNote = node('alice', 'alice-delayed-note', 'a2000000-0000-4000-8000-000000000002');
const bobNote = node('bob', 'bob-private-note', 'b1000000-0000-4000-8000-000000000001');
const report = {
  source: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  browser: 'system Chrome', authTransport: 'mocked local Supabase HTTP and SDK auth notification transport',
  hostedAuth: false, physicalDevice: false, steps: [],
};
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const context = await browser.newContext({ reducedMotion: 'reduce' });
const page = await context.newPage();
page.setDefaultTimeout(12000);
const pageErrors = [];
page.on('pageerror', error => pageErrors.push(String(error)));
let holdList = false;
let listStarted;
let completeList;
let readStarted;
let completeRead;
const pendingList = new Promise(resolve => { listStarted = resolve; });
const releaseList = new Promise(resolve => { completeList = resolve; });
const pendingRead = new Promise(resolve => { readStarted = resolve; });
const releaseRead = new Promise(resolve => { completeRead = resolve; });
const mark = step => { report.steps.push(step); console.log(step); };

try {
  await page.route(url => url.origin === backend, async route => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = { 'access-control-allow-origin': origin, 'access-control-allow-headers': '*',
      'access-control-allow-methods': 'GET, POST, OPTIONS' };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const token = request.headers().authorization;
    const who = token?.endsWith('-alice') ? 'alice' : token?.endsWith('-bob') ? 'bob' : null;
    if (!who) return route.fulfill({ status: 401, headers, json: { message: 'Missing disposable identity' } });
    if (url.pathname === '/auth/v1/user') return route.fulfill({ headers, json: fixtureSession(who).user });
    if (url.pathname === '/rest/v1/rpc/mlv_ensure_player_instance') return route.fulfill({ headers, json: {} });
    if (url.pathname === '/rest/v1/mlv_world_placements') return route.fulfill({ headers, json: [] });
    if (url.pathname === '/rest/v1/mlv_nodes') {
      assert.equal(url.searchParams.get('owner_id'), 'eq.' + accounts[who].id);
      if (who === 'alice' && holdList) {
        listStarted();
        await releaseList;
      }
      return route.fulfill({ headers, json: who === 'alice' ? [aliceNote, slowNote] : [bobNote] });
    }
    if (url.pathname.startsWith('/storage/v1/object/')) {
      assert.ok(url.pathname.includes(accounts[who].id));
      if (url.pathname.endsWith(slowNote.name)) {
        readStarted();
        await releaseRead;
      }
      return route.fulfill({ headers, contentType: 'text/plain',
        body: who === 'alice' ? 'Alice authorized file bytes' : 'Bob authorized file bytes' });
    }
    return route.fulfill({ status: 404, headers, json: { message: 'Unexpected local test route' } });
  });
  await page.addInitScript(({ key, initial }) => localStorage.setItem(key, JSON.stringify(initial)),
    { key: authKey, initial: fixtureSession('alice') });
  const enter = async (key) => {
    await page.evaluate(({ key, session }) => {
      localStorage.setItem(key, JSON.stringify(session));
      const auth = new BroadcastChannel(key);
      auth.postMessage({ event: 'SIGNED_IN', session });
      auth.close();
    }, { key: authKey, session: fixtureSession(key) });
    await page.getByText('Welcome back, ' + accounts[key].name, { exact: true }).waitFor();
  };
  const open = candidate => page.getByRole('article').filter({ has: page.getByRole('heading', { name: candidate.name, exact: true }) })
    .getByRole('button', { name: 'Open', exact: true }).click();
  const noAliceFile = async () => {
    await page.getByRole('heading', { name: aliceNote.name, exact: true }).waitFor({ state: 'detached' });
    assert.equal(await page.getByText('Alice authorized file bytes', { exact: true }).count(), 0);
    assert.equal(await page.getByRole('heading', { name: slowNote.name, exact: true }).count(), 0);
  };
  const bounded = async (promise, label) => {
    let timer;
    try {
      await Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(label)), 12000); })]);
    } finally {
      clearTimeout(timer);
    }
  };

  await page.goto(origin + '/#/mlv/home');
  await page.getByText('Welcome back, ' + accounts.alice.name, { exact: true }).waitFor();
  await open(aliceNote);
  await page.getByRole('dialog', { name: aliceNote.name }).getByText('Alice authorized file bytes').waitFor();
  await enter('bob');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  await noAliceFile();
  await page.getByRole('heading', { name: bobNote.name }).waitFor();
  mark('Account switch immediately removed prior private viewer and file index');

  await enter('alice');
  await open(slowNote);
  await bounded(pendingRead, 'Alice delayed download did not begin');
  await enter('bob');
  await open(bobNote);
  const bobViewer = page.getByRole('dialog', { name: bobNote.name });
  await bobViewer.getByText('Bob authorized file bytes').waitFor();
  const oldDownload = page.waitForResponse(response => response.url().endsWith(slowNote.name));
  completeRead();
  await (await oldDownload).finished();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await noAliceFile();
  await bobViewer.getByText('Bob authorized file bytes').waitFor();
  mark('Delayed private download could not replace the current account viewer');

  holdList = true;
  await enter('alice');
  await bounded(pendingList, 'Alice delayed workspace listing did not begin');
  await enter('bob');
  await page.getByRole('heading', { name: bobNote.name }).waitFor();
  const oldList = page.waitForResponse(response => response.url().includes('owner_id=eq.' + accounts.alice.id));
  completeList();
  await (await oldList).finished();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await noAliceFile();
  await page.getByRole('heading', { name: bobNote.name }).waitFor();
  mark('Delayed prior-account listing did not replace the current private index');

  assert.deepEqual(pageErrors, []);
  report.result = 'PASS';
} catch (error) {
  report.result = 'FAIL';
  report.failure = error.stack;
  throw error;
} finally {
  completeList();
  completeRead();
  writeFileSync(join(output, 'workspace-privacy-journey.json'), JSON.stringify(report, null, 2) + '\n');
  await browser.close();
}
