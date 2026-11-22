import { execFileSync } from 'node:child_process';
import { resolve, join } from 'node:path';

export const WAIKE_PLATFORM_PIN = '30539d9affe8d1ad2eccf1292e5aaacb06ed0a32';
/** Opt-in source dependency, never a package install or a fallback LMS. */
export function waikeSourceBinding(input) {
  if (!input) return null;
  const root = resolve(input);
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  if (head !== WAIKE_PLATFORM_PIN) throw new Error('WAIKE platform source pin mismatch');
  const changes = execFileSync('git', [
    'status', '--porcelain', '--untracked-files=all', '--', 'apps/client/src', 'services/hub/app',
  ], { cwd: root, encoding: 'utf8' });
  if (changes.trim()) throw new Error('WAIKE platform runtime source is dirty');
  return { root, client: join(root, 'apps/client/src/lib/hub/client.ts'),
    assessment: join(root, 'apps/client/src/components/assessment/AssessmentWorkspace.tsx'),
    instructor: join(root, 'apps/client/src/components/assessment/InstructorQueue.tsx') };
}
