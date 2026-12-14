// One local MLV learning server process for restart tests. The parent sends
// { repoRoot, storeDir, secret } and receives the loopback base URL.
import { once } from 'node:events';
import { join } from 'node:path';

const [config] = await once(process, 'message');
const campus = await import(join(config.repoRoot, 'packages/shared/src/campus/index.js'));
const host = campus.createLocalMlvLearningHost({
  repoRoot: config.repoRoot,
  storeDir: config.storeDir,
  identityMode: 'server-account',
  localSecret: config.secret,
  accessTokenVerifier: null,
});
const { baseUrl, server } = await campus.startLocalMlvLearningServer(host, { port: 0 });
process.send(baseUrl);
process.once('disconnect', () => {
  server.closeAllConnections?.();
  server.close();
});
