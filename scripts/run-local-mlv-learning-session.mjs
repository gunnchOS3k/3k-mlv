#!/usr/bin/env node
/**
 * Start the local MLV/WAIKE learning session HTTP host.
 *
 * Usage:
 *   node scripts/run-local-mlv-learning-session.mjs
 *   MLV_WAIKE_OPS_ROOT=/path/to/waike-research-ops node scripts/run-local-mlv-learning-session.mjs
 */

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  LOCAL_MLV_LEARNING_DEFAULT_PORT,
  createLocalMlvLearningHost,
} from '../packages/shared/src/campus/localMlvLearningHost.js';
import { createWaikeHubContent } from '../packages/shared/src/campus/waikeHubContent.js';
import { readFileSync } from 'node:fs';
import { startLocalMlvLearningServer } from '../packages/shared/src/campus/localMlvLearningServer.js';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.MLV_LOCAL_LEARNING_PORT || LOCAL_MLV_LEARNING_DEFAULT_PORT);
const storeDir = process.env.MLV_LOCAL_LEARNING_STORE_DIR
  || join(repoRoot, '.local/mlv-learning-sessions');

const host = createLocalMlvLearningHost({
  repoRoot,
  storeDir,
  waikeOpsRoot: process.env.MLV_WAIKE_OPS_ROOT,
});

if (process.env.MLV_WAIKE_HUB_URL) {
  // Operator-supplied source/package binding; never derived from a typed learner
  // or a browser course title. This adapter reads content, not grades or saves.
  host.waikeHubContent = createWaikeHubContent({
    hubUrl: process.env.MLV_WAIKE_HUB_URL,
    curriculumRoot: process.env.MLV_WAIKE_CURRICULUM_ROOT,
    curriculumCommit: process.env.MLV_WAIKE_CURRICULUM_COMMIT,
    sectionBindings: JSON.parse(readFileSync(process.env.MLV_WAIKE_SECTION_BINDINGS, 'utf8')),
  });
  host.waikeHubAllowedOrigins = (process.env.MLV_WAIKE_WORKSPACE_ORIGINS || '').split(',').filter(Boolean);
}

const { baseUrl } = await startLocalMlvLearningServer(host, { port, hostName: '127.0.0.1' });

process.stdout.write(
  `${JSON.stringify({
    ok: true,
    host_id: 'mlv.local.learning_host',
    baseUrl,
    storeDir,
    waike_ops_root: host.waikeOpsRoot,
    waike_source_tip: '0c348cf',
    sign_in: `POST ${baseUrl}/api/v1/mlv/local-learning/sign-in`,
    health: `GET ${baseUrl}/health`,
    deployed: false,
    HUMAN: false,
    RC2: false,
    V1: false,
  })}\n`,
);
