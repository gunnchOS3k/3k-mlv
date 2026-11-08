import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { LocalMlvLearningClient } from '../../packages/shared/src/campus/localMlvLearningClient.js';
import { createLocalMlvLearningHost } from '../../packages/shared/src/campus/localMlvLearningHost.js';
import { startLocalMlvLearningServer } from '../../packages/shared/src/campus/localMlvLearningServer.js';

const NOW = '2026-11-08T18:05:00.000Z';
const TITLE = 'Office bench daylight';
const NOTE = 'A short private note kept on the office workbench.';

function hostAt(storeDir, identityMode) {
  return createLocalMlvLearningHost({
    storeDir,
    identityMode,
    localSecret: 'local-dev-only',
    accessTokenVerifier: { available: false, missing: ['SUPABASE_JWT_SECRET'] },
  });
}

async function closeServer(server) {
  if (!server) return;
  await new Promise((resolvePromise) => server.close(resolvePromise));
}

describe('home office private projects', () => {
  it('creates, survives a learning-host restart, reopens, and shares one authorized recipient', async () => {
    const storeDir = mkdtempSync(join(tmpdir(), 'mlv-office-project-'));
    let server;
    try {
      const first = hostAt(storeDir, 'development-only');
      const started = await startLocalMlvLearningServer(first, { port: 0 });
      server = started.server;
      const client = new LocalMlvLearningClient(started.baseUrl);
      const owner = await client.signIn({ learnerId: 'office-owner', localSecret: 'local-dev-only', now: NOW });
      assert.equal(owner.ok, true, owner.body.reason);
      assert.equal(owner.body.production_ownership, false);
      const other = await client.signIn({ learnerId: 'office-other', localSecret: 'local-dev-only', now: NOW });
      assert.equal(other.ok, true, other.body.reason);
      assert.equal(other.body.production_ownership, false);

      const created = await client.createPrivateProject(owner.body.token, { title: TITLE, body: NOTE, now: NOW });
      assert.equal(created.ok, true, created.body.reason);
      assert.equal(created.body.production_ownership, false);
      assert.equal(created.body.project.visibility, 'private');
      assert.equal(created.body.project.default_private, true);
      assert.deepEqual(created.body.project.shared_with, []);
      assert.equal(created.body.project.body, NOTE);
      const projectId = created.body.project.id;

      const listed = await client.listPrivateProjects(owner.body.token);
      assert.equal(listed.ok, true);
      assert.equal(listed.body.projects.some((project) => project.id === projectId && project.body === undefined), true);

      const denied = await client.readPrivateProject(other.body.token, projectId);
      assert.equal(denied.ok, false);
      assert.equal(denied.body.reason, 'private_project_denied');
      assert.equal(denied.body.production_ownership, false);
      assert.equal(JSON.stringify(denied.body).includes(TITLE), false);
      assert.equal(JSON.stringify(denied.body).includes(NOTE), false);

      const byUrl = await fetch(`${client.baseUrl}/api/v1/mlv/local-learning/home/office/projects?projectId=${projectId}&learnerId=office-owner`, {
        headers: { authorization: `Bearer ${other.body.token}` },
      });
      const byUrlBody = await byUrl.json();
      assert.equal(byUrl.status, 403);
      assert.equal(byUrlBody.reason, 'forged_learner_id');
      assert.equal(JSON.stringify(byUrlBody).includes(NOTE), false);

      const byHome = await fetch(`${client.baseUrl}/api/v1/mlv/local-learning/home/office/projects?projectId=${projectId}&homeOwner=office-owner`, {
        headers: { authorization: `Bearer ${other.body.token}` },
      });
      const byHomeBody = await byHome.json();
      assert.equal(byHome.status, 403);
      assert.equal(byHomeBody.reason, 'private_project_denied');
      assert.equal(byHomeBody.project, null);
      assert.equal(JSON.stringify(byHomeBody).includes(TITLE), false);

      const anon = await fetch(`${client.baseUrl}/api/v1/mlv/local-learning/home/office/projects?projectId=${projectId}`);
      const anonBody = await anon.json();
      assert.equal(anon.status, 401);
      assert.equal(anonBody.reason, 'auth_required');
      assert.equal(anonBody.production_ownership, false);

      await closeServer(server);
      server = null;
      const restartedHost = hostAt(storeDir, 'development-only');
      const restartedServer = await startLocalMlvLearningServer(restartedHost, { port: 0 });
      server = restartedServer.server;
      const restarted = new LocalMlvLearningClient(restartedServer.baseUrl);
      const ownerAgain = await restarted.signIn({ learnerId: 'office-owner', localSecret: 'local-dev-only', now: NOW });
      assert.equal(ownerAgain.ok, true, ownerAgain.body.reason);
      assert.equal(ownerAgain.body.production_ownership, false);
      const reopened = await restarted.readPrivateProject(ownerAgain.body.token, projectId);
      assert.equal(reopened.ok, true, reopened.body.reason);
      assert.equal(reopened.body.project.title, TITLE);
      assert.equal(reopened.body.project.body, NOTE);
      assert.equal(reopened.body.project.visibility, 'private');
      assert.equal(reopened.body.production_ownership, false);

      const shared = await restarted.sharePrivateProject(ownerAgain.body.token, {
        projectId,
        recipientLearnerId: 'office-other',
        now: NOW,
      });
      assert.equal(shared.ok, true, shared.body.reason);
      assert.equal(shared.body.production_ownership, false);
      assert.equal(shared.body.project.visibility, 'shared');
      assert.deepEqual(shared.body.project.shared_with, ['office-other']);

      const otherAgain = await restarted.signIn({ learnerId: 'office-other', localSecret: 'local-dev-only', now: NOW });
      const received = await restarted.readPrivateProject(otherAgain.body.token, projectId);
      assert.equal(received.ok, true, received.body.reason);
      assert.equal(received.body.access, 'shared');
      assert.equal(received.body.project.body, NOTE);
      assert.equal(received.body.production_ownership, false);

      const stranger = await restarted.signIn({ learnerId: 'office-stranger', localSecret: 'local-dev-only', now: NOW });
      const stillPrivate = await restarted.readPrivateProject(stranger.body.token, projectId);
      assert.equal(stillPrivate.body.reason, 'private_project_denied');
      assert.equal(JSON.stringify(stillPrivate.body).includes(NOTE), false);

      const disk = JSON.parse(readFileSync(join(storeDir, 'office-owner.json'), 'utf8'));
      assert.equal(disk.learner_id, 'office-owner');
      assert.equal(disk.private_projects.length, 1);
      assert.equal(disk.private_projects[0].title, TITLE);
      assert.equal(disk.private_projects[0].body, NOTE);
      assert.equal(disk.private_projects[0].visibility, 'shared');
    } finally {
      await closeServer(server);
    }
  });

  it('keeps production sign-in fail-closed and hides a private project from another account', async () => {
    const storeDir = mkdtempSync(join(tmpdir(), 'mlv-office-account-'));
    const host = hostAt(storeDir, 'server-account');
    const typed = host.signIn({ learnerId: 'lrn_aaaaaaaaaaaaaaaaaaaaaaaa', localSecret: 'local-dev-only', now: NOW });
    assert.equal(typed.ok, false);
    assert.equal(typed.production_ownership, false);
    const unverified = host.signIn({ accessToken: 'not-a-verified-supabase-token', now: NOW });
    assert.equal(unverified.ok, false);
    assert.equal(unverified.production_ownership, false);

    const ownerAccount = host.provisionServerAccount({
      role: 'learner',
      enrolledCatalogTrackId: 'HARDWARE_ENGINEERING',
      now: NOW,
    });
    const otherAccount = host.provisionServerAccount({
      role: 'learner',
      enrolledCatalogTrackId: 'HARDWARE_ENGINEERING',
      now: NOW,
    });
    const strangerAccount = host.provisionServerAccount({
      role: 'learner',
      enrolledCatalogTrackId: 'HARDWARE_ENGINEERING',
      now: NOW,
    });
    assert.equal(ownerAccount.production_ownership, false);
    let server;
    try {
      const started = await startLocalMlvLearningServer(host, { port: 0 });
      server = started.server;
      const client = new LocalMlvLearningClient(started.baseUrl);
      const owner = await client.signIn({
        accountId: ownerAccount.account_id,
        accountSecret: ownerAccount.account_secret,
        now: NOW,
      });
      assert.equal(owner.ok, true, owner.body.reason);
      const created = await client.createPrivateProject(owner.body.token, { title: TITLE, body: NOTE, now: NOW });
      assert.equal(created.ok, true, created.body.reason);
      assert.equal(created.body.project.owner_learner_id, ownerAccount.learner_id);
      assert.equal(created.body.project.visibility, 'private');
      const projectId = created.body.project.id;

      const other = await client.signIn({
        accountId: otherAccount.account_id,
        accountSecret: otherAccount.account_secret,
        now: NOW,
      });
      const hidden = await client.readPrivateProject(other.body.token, projectId);
      assert.equal(hidden.body.reason, 'private_project_denied');
      assert.equal(hidden.body.project, null);
      assert.equal(JSON.stringify(hidden.body).includes(NOTE), false);
      const otherList = await client.listPrivateProjects(other.body.token);
      assert.equal(otherList.body.projects.some((project) => project.id === projectId), false);

      const forged = await fetch(`${client.baseUrl}/api/v1/mlv/local-learning/home/office/projects?projectId=${projectId}&learnerId=${ownerAccount.learner_id}`, {
        headers: { authorization: `Bearer ${other.body.token}` },
      });
      const forgedBody = await forged.json();
      assert.equal(forged.status, 403);
      assert.equal(forgedBody.reason, 'forged_learner_id');
      assert.equal(JSON.stringify(forgedBody).includes(TITLE), false);

      const shared = await client.sharePrivateProject(owner.body.token, {
        projectId,
        recipientLearnerId: otherAccount.learner_id,
        now: NOW,
      });
      assert.equal(shared.ok, true, shared.body.reason);
      assert.deepEqual(shared.body.shared_with, [otherAccount.learner_id]);
      const received = await client.readPrivateProject(other.body.token, projectId);
      assert.equal(received.ok, true, received.body.reason);
      assert.equal(received.body.project.body, NOTE);

      const stranger = await client.signIn({
        accountId: strangerAccount.account_id,
        accountSecret: strangerAccount.account_secret,
        now: NOW,
      });
      const strangerRead = await client.readPrivateProject(stranger.body.token, projectId);
      assert.equal(strangerRead.body.reason, 'private_project_denied');
      assert.equal(JSON.stringify(strangerRead.body).includes(NOTE), false);

      const disk = JSON.parse(readFileSync(join(storeDir, `${ownerAccount.learner_id}.json`), 'utf8'));
      assert.equal(disk.private_projects[0].owner_learner_id, ownerAccount.learner_id);
      assert.equal(disk.private_projects[0].visibility, 'shared');
    } finally {
      await closeServer(server);
    }
  });
});
