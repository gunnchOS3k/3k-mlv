import { execFileSync } from 'node:child_process';
import { resolve, join } from 'node:path';

export const WAIKE_PLATFORM_PIN = '30539d9affe8d1ad2eccf1292e5aaacb06ed0a32';
export const WAIKE_LEGACY_CURRICULUM_PIN = '277b2e8defd445a9cf768b9f1b9bb2b73101a440';
export const WAIKE_PARTITION_CURRICULUM_PIN = 'e796ceea57aaa88bc3af25e1e1160df05c68530c';
export const WAIKE_DISPLAY_LINK_CURRICULUM_PIN = 'abc460c870c75191509d90254b065553b28b43fc';
export const WAIKE_UPS_CURRICULUM_PIN = 'ef96bf0c89cc2ecd0f2c8a9a7ad38ad048e771c2';
export const WAIKE_IMAGING_CURRICULUM_PIN = '64007174920022ab563b234c7e24212257678864';
export const WAIKE_DCO_CURRICULUM_PIN = 'de8b834a2a66e332749a5a36c5b8c5fdc4003726';
export const WAIKE_DCO_RESTORE_CURRICULUM_PIN = 'b5a20ae14aebc332a952e5e4e2f0f45c81910458';
const dcoPlatformPin = 'b031394624648ded7e9a7e9525199c27062ef5ee';
const dcoRestorePlatformPin = 'ba4dc322e094dcd9b0c6d1fa30370847b5ee8c6f';
const imagingPlatformPin = 'bda48a46ec9b55d5496aec7ad9ab29801ced2e8c';
const partitionPlatformPin = '080172a62f7623e5b5713330a7c3d52ea54800cf';
const platformPins = new Map([
  [WAIKE_PARTITION_CURRICULUM_PIN, [partitionPlatformPin, dcoPlatformPin, dcoRestorePlatformPin]],
  [WAIKE_DCO_CURRICULUM_PIN, [dcoPlatformPin, dcoRestorePlatformPin]],
  [WAIKE_DCO_RESTORE_CURRICULUM_PIN, [dcoRestorePlatformPin]],
  [WAIKE_LEGACY_CURRICULUM_PIN, [WAIKE_PLATFORM_PIN]],
  [WAIKE_DISPLAY_LINK_CURRICULUM_PIN, [
    '57549a79df3c2585fcd1560a22c012c5e578a06c',
    'e8960ad5c080d88077e48e82e6680268f571d0ee',
    partitionPlatformPin,
  ]],
  [WAIKE_UPS_CURRICULUM_PIN, ['2a9ba8ff8c6c42bdd543ba307a99abae5855ef8e', imagingPlatformPin]],
  [WAIKE_IMAGING_CURRICULUM_PIN, [imagingPlatformPin]],
]);

export function isApprovedWaikeCurriculumPin(commit) {
  return platformPins.has(commit);
}

/** Bind WAIKE's source dependency to a reviewed platform/curriculum pair. */
export function waikeSourceBinding(input, curriculumCommit = WAIKE_LEGACY_CURRICULUM_PIN) {
  if (!input) return null;
  const root = resolve(input);
  const gitOptions = { cwd: root, encoding: 'utf8', env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1' } };
  const head = execFileSync('git', ['rev-parse', 'HEAD'], gitOptions).trim();
  if (!platformPins.get(curriculumCommit)?.includes(head)) throw new Error('WAIKE platform and curriculum source pin mismatch');
  const changes = execFileSync('git', [
    'status', '--porcelain', '--untracked-files=all', '--', 'apps/client/src', 'services/hub/app',
  ], gitOptions);
  if (changes.trim()) throw new Error('WAIKE platform runtime source is dirty');
  return { root, client: join(root, 'apps/client/src/lib/hub/client.ts'),
    assessment: join(root, 'apps/client/src/components/assessment/AssessmentWorkspace.tsx'),
    instructor: join(root, 'apps/client/src/components/assessment/InstructorQueue.tsx') };
}
