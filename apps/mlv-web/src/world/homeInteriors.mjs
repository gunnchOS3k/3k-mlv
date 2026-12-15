/**
 * Original Home interiors for the private workspace program in
 * docs/architecture/WORLD_WORKSPACE_ARCHITECTURE.md. The rooms share a scale
 * and doorway convention. Each layout fits its own everyday use.
 */

const plans = {
  'home-living': {
    floor: '#725540', walls: '#e6d6bd',
    doors: {
      'home-yard': [0, 0, 4.55],
      'home-media': [-4.85, 0, -1],
      'home-office': [4.85, 0, -1],
      'home-bedroom': [0, 0, -4.55],
    },
    parts: [
      ['reading-sofa', 'furniture', [-3.05, 0.45, 2.15], [2.3, 0.9, 0.95], '#728074', 'Reading sofa'],
      ['low-table', 'furniture', [-2.65, 0.24, 0.65], [1.4, 0.48, 0.58], '#a67a51', 'Living room table'],
      ['bookcase', 'fixture', [3.85, 0.98, -4.78], [2.2, 1.96, 0.48], '#79543b', 'Bookshelves'],
      ['shoe-bench', 'furniture', [3.05, 0.25, 3.1], [1.85, 0.5, 0.65], '#aa7954', 'Entry bench'],
      ['garden-window', 'window', [-5.7, 1.65, 1.4], [0.08, 1.15, 1.6], '#9fd6d2', 'Living room window'],
      ['floor-lamp', 'wayfinding', [-1.15, 0.8, 2.7], [0.22, 1.55, 0.42], '#f5e6c8', 'Reading lamp'],
      ['rug', 'ground', [-2.85, 0.008, 1.3], [3.4, 0.016, 3.1], '#977662'],
    ],
  },
  'home-media': {
    floor: '#524963', walls: '#c9becf',
    actions: {
      'home-media-first-party-dock': [-2.75, 0, -2.65],
      'home-media-private-shelf': [2.45, 0, -2.65],
    },
    parts: [
      ['arcade-cabinet', 'fixture', [-2.75, 0.94, -4.25], [1.22, 1.88, 0.9], '#50366e', 'First-party arcade cabinet'],
      ['arcade-screen', 'wayfinding', [-2.75, 1.42, -3.78], [0.92, 0.58, 0.08], '#7fa7a4'],
      ['media-console', 'fixture', [2.45, 0.53, -4.32], [2.95, 1.06, 0.9], '#74533c', 'Private media console'],
      ['media-screen', 'wayfinding', [2.45, 1.72, -4.49], [2.45, 1.26, 0.12], '#4d6474'],
      ['listening-seat', 'furniture', [2.45, 0.43, 0.1], [2.5, 0.86, 0.92], '#81728e', 'Listening seat'],
      ['media-rug', 'ground', [2.35, 0.008, -1.85], [3.5, 0.016, 3.45], '#665475'],
    ],
  },
  'home-office': {
    floor: '#63584d', walls: '#d6ddcf',
    actions: { 'home-private-workbench': [1.65, 0, -2.45] },
    parts: [
      ['project-desk', 'furniture', [1.65, 0.48, -3.7], [3.2, 0.96, 1.02], '#8b6747', 'Private project desk'],
      ['task-board', 'wayfinding', [1.65, 1.73, -5.4], [3.15, 1.2, 0.12], '#6c9589'],
      ['file-cabinet', 'fixture', [-4.35, 0.74, -3.65], [1.34, 1.48, 0.9], '#687b79', 'Reference storage'],
      ['reference-table', 'furniture', [-3.45, 0.43, 0.4], [2.1, 0.86, 1.22], '#967859', 'Reference table'],
      ['desk-runner', 'ground', [1.65, 0.008, -2.1], [3.8, 0.016, 3.2], '#7c8b78'],
    ],
  },
  'home-bedroom': {
    floor: '#65606e', walls: '#d8d4e3',
    actions: { 'home-bedroom-logoff': [2.5, 0, -0.8] },
    parts: [
      ['bed-base', 'furniture', [-2.75, 0.28, -2.65], [2.5, 0.56, 3.45], '#856b62', 'Bed'],
      ['bed-cover', 'furniture', [-2.75, 0.6, -2.52], [2.5, 0.18, 3.18], '#aba1be'],
      ['headboard', 'fixture', [-2.75, 0.8, -4.33], [2.72, 1.6, 0.18], '#66556d'],
      ['session-console', 'fixture', [3.74, 0.52, -0.8], [0.84, 1.04, 1.4], '#695976', 'Sign-out console'],
      ['bench', 'furniture', [-2.75, 0.22, -0.18], [1.8, 0.44, 0.68], '#8b7893', 'Bedside bench'],
      ['bedside-runner', 'ground', [-0.72, 0.008, -2.55], [1.38, 0.016, 3.45], '#857890'],
    ],
  },
};

const solidKinds = new Set(['column', 'fixture', 'furniture', 'wall']);
const halfExtent = 6;

function homePlan(sceneId) {
  return Object.hasOwn(plans, sceneId) ? plans[sceneId] : undefined;
}

export function homePortalPosition(sceneId, targetScene) {
  const plan = homePlan(sceneId);
  if (!plan) return undefined;
  return plan.doors?.[targetScene] ?? [0, 0, 4.55];
}

export function homeActionPosition(sceneId, actionId) {
  return homePlan(sceneId)?.actions?.[actionId];
}

export function homeInteriorFor(sceneId, portals) {
  const plan = homePlan(sceneId);
  if (!plan) return null;

  // A low front sill confines movement while leaving the room clear for the
  // third-person camera. The doors activate before reaching the outer walls.
  const shell = [
    ['floor', 'ground', [0, -0.08, 0], [12, 0.16, 12], plan.floor],
    ['back-wall', 'wall', [0, 1.5, -5.85], [12, 3, 0.3], plan.walls],
    ['left-wall', 'wall', [-5.85, 1.5, 0], [0.3, 3, 11.4], plan.walls],
    ['right-wall', 'wall', [5.85, 1.5, 0], [0.3, 3, 11.4], plan.walls],
    ['front-sill', 'wall', [0, 0.25, 5.85], [12, 0.5, 0.3], plan.walls],
  ];
  const frames = portals.flatMap(({ id, label, position: [x, , z] }) => {
    const side = Math.abs(x) > 4;
    return [
      ...[-0.98, 0.98].map((offset, index) => [
        id + '-post-' + index, 'column', side ? [x, 1.08, z + offset] : [x + offset, 1.08, z],
        [0.22, 2.16, 0.22], '#896d58',
      ]),
      [id + '-lintel', 'wayfinding', [x, 2.16, z], side ? [0.24, 0.16, 2.18] : [2.18, 0.16, 0.24], '#896d58', label],
    ];
  });
  const props = [...shell, ...plan.parts, ...frames].map(([id, kind, position, size, color, label]) => ({
    id: sceneId + '-' + id, kind, position, size, color, ...(label ? { label } : {}),
  }));
  const collisions = props.filter(({ kind }) => solidKinds.has(kind)).map(({ id, position, size }) => ({
    id: id + '-collision',
    min: position.map((value, axis) => value - size[axis] / 2),
    max: position.map((value, axis) => value + size[axis] / 2),
  }));
  return { props, collisions, spawn: [0, 0, 2.65] };
}

/**
 * @param {import('./types').WorldDefinition} scene
 * @param {import('./types').Vec3} position
 * @param {number} radius
 * @returns {import('./types').Vec3}
 */
export function restoreHomePosition(scene, position, radius) {
  if (!homePlan(scene.sceneId)) return position;
  const [x, y, z] = position;
  if (!position.every(Number.isFinite) || y !== 0 || Math.abs(x) > halfExtent - radius || Math.abs(z) > halfExtent - radius
    || scene.collisions.some(({ min, max }) => (
      x >= min[0] - radius && x <= max[0] + radius
        && z >= min[2] - radius && z <= max[2] + radius && y < max[1]
    ))) return scene.spawn;
  return position;
}

/**
 * @param {string} sceneId
 * @param {import('./types').WorldInteractable[]} items
 * @param {boolean} privateCreationsVisible
 */
export function visibleHomeInteractions(sceneId, items, privateCreationsVisible) {
  if (!homePlan(sceneId) || privateCreationsVisible) return items;
  return items.filter(({ capability }) => capability !== 'PRIVATE_FILE');
}

/**
 * @param {import('../../../../packages/shared/src/types').MlvNode[]} nodes
 * @param {string | null | undefined} actorId
 * @param {boolean} privateCreationsVisible
 */
export function privateHomeMedia(nodes, actorId, privateCreationsVisible) {
  if (!actorId || !privateCreationsVisible) return [];
  return nodes.filter((node) => node.owner_id === actorId && node.kind === 'file'
    && node.visibility === 'private' && !node.deleted_at && /^(audio|image|video)\//i.test(node.mime_type || ''));
}
