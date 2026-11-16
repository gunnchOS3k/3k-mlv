import { execFileSync } from 'node:child_process';
import { resolve, join } from 'node:path';

export const WAIKE_PLATFORM_PIN = '6979791068f8aedf7785fe5b0ec10bef68175242';
/** Opt-in source dependency, never a package install or a fallback LMS. */
export function waikeSourceBinding(input) {
  if (!input) return null;
  const root = resolve(input);
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  if (head !== WAIKE_PLATFORM_PIN) throw new Error('WAIKE platform source pin mismatch');
  execFileSync('git', ['diff', '--quiet', 'HEAD', '--', 'apps/client/src'], { cwd: root });
  return { root, client: join(root, 'apps/client/src/lib/hub/client.ts'),
    assessment: join(root, 'apps/client/src/components/assessment/AssessmentWorkspace.tsx'),
    instructor: join(root, 'apps/client/src/components/assessment/InstructorQueue.tsx') };
}
