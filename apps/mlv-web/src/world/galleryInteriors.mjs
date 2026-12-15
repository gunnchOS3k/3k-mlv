/**
 * Original Gallery Pavilion design for the five programs in the MLV world
 * workspace. Distances are scene-local. Institution references remain in the
 * existing Gallery panels, and the architecture represents no real venue.
 */

const lobbyDoors = {
  commons: [0, 0, 5],
  'home-yard': [-3.4, 0, 4.7],
  transit: [3.4, 0, 4.7],
  'gallery-local': [-4.75, 0, -2],
  'gallery-institution': [0, 0, -4.55],
  'gallery-exchange': [4.75, 0, -2],
  'gallery-public': [-4.75, 0, 1.95],
  'gallery-mine': [4.75, 0, 1.95],
};

const shell = [
  ['floor', 'ground', [0, -0.08, 0], [12, 0.16, 12], '#5b5146'],
  ['back-wall', 'wall', [0, 1.6, -5.65], [12, 3.2, 0.25], '#d6cbbb'],
  ['left-wall', 'wall', [-5.88, 1.6, 0], [0.24, 3.2, 11.5], '#d6cbbb'],
  ['right-wall', 'wall', [5.88, 1.6, 0], [0.24, 3.2, 11.5], '#d6cbbb'],
];

const interiors = {
  'gallery-lobby': {
    spawn: [0, 0, 3.15],
    parts: [
      ['orientation-counter', 'fixture', [0, 0.54, -1], [2.8, 1.08, 0.85], '#7c4a33', 'Orientation counter'],
      ['orientation-backboard', 'wayfinding', [0, 1.36, -1.37], [2.5, 0.64, 0.08], '#eeddbd'],
      ['ceiling', 'canopy', [0, 3.25, -0.4], [11.4, 0.1, 10.6], '#efe6d6'],
      ['skylight', 'wayfinding', [0, 3.18, -0.6], [2.4, 0.04, 4.2], '#f8fafc'],
      ['wing-local', 'wayfinding', [-4.75, 2.62, -2], [0.08, 0.62, 1.15], '#c46b2c', 'Local Culture'],
      ['wing-institution', 'wayfinding', [0, 2.62, -4.55], [1.4, 0.62, 0.08], '#e7e5e4', 'Institutions'],
      ['wing-exchange', 'wayfinding', [4.75, 2.62, -2], [0.08, 0.62, 1.15], '#3b82c4', '7GC Exchange'],
      ['wing-public', 'wayfinding', [-4.75, 2.62, 1.95], [0.08, 0.62, 1.15], '#c4a574', 'Public Community'],
      ['wing-mine', 'wayfinding', [4.75, 2.62, 1.95], [0.08, 0.62, 1.15], '#3d4f73', 'My Gallery'],
      ['east-bench', 'furniture', [2.72, 0.24, 2.85], [1.65, 0.48, 0.62], '#b58257', 'Lobby bench'],
      ['west-bench', 'furniture', [-2.72, 0.24, 2.85], [1.65, 0.48, 0.62], '#b58257'],
      ['circulation', 'ground', [0, 0.008, 0.45], [2.2, 0.016, 10.1], '#655c53'],
    ],
  },
  'gallery-local': {
    actionPosition: [-1.85, 0, -1.95],
    parts: [
      ['reading-wall', 'wayfinding', [-1.85, 1.55, -5.45], [5.9, 1.55, 0.13], '#d28e4c', 'Local Culture source panel'],
      ['context-desk', 'fixture', [-1.85, 0.54, -3.15], [2.8, 1.08, 0.84], '#7e4f2b', 'Context desk'],
      ['community-table', 'furniture', [2.75, 0.4, -1.25], [2.3, 0.8, 1.5], '#a3623c', 'Community reading table'],
      ['east-bench', 'furniture', [3.25, 0.23, 1.65], [2.0, 0.46, 0.64], '#b98458'],
      ['west-bench', 'furniture', [-3.8, 0.23, 1.65], [1.7, 0.46, 0.64], '#b98458'],
      ['reading-court', 'ground', [-1.85, 0.008, -2.15], [4.2, 0.016, 3.5], '#8a5742'],
    ],
  },
  'gallery-institution': {
    actionPosition: [0, 0, -3.1],
    parts: [
      ['institution-panel', 'wayfinding', [0, 1.6, -5.45], [5.1, 2.2, 0.1], '#e8e3d8', 'Rotating Institution source panel'],
      ['provenance-rail', 'fixture', [0, 0.45, -4.9], [4.1, 0.9, 0.38], '#403d42', 'Source and rights rail'],
      ['left-screen', 'wall', [-3.2, 1.19, -1.9], [0.2, 2.38, 3.2], '#89848a', 'Left reading screen'],
      ['right-screen', 'wall', [3.2, 1.19, -1.9], [0.2, 2.38, 3.2], '#89848a', 'Right reading screen'],
      ['viewing-bench', 'furniture', [3.9, 0.23, 1.3], [1.65, 0.46, 0.68], '#666371', 'Viewing bench'],
      ['central-aisle', 'ground', [0, 0.008, -1.3], [2.5, 0.016, 6.8], '#77716d'],
    ],
  },
  'gallery-exchange': {
    actionPosition: [0, 0, -2.25],
    parts: [
      ['exchange-display', 'wayfinding', [0, 1.58, -5.44], [6.9, 1.64, 0.12], '#79a8c4', '7GC Exchange panel'],
      ['west-project-table', 'furniture', [-3.1, 0.46, -1.35], [2.65, 0.92, 2.45], '#315977', 'West project table'],
      ['east-project-table', 'furniture', [3.1, 0.46, -1.35], [2.65, 0.92, 2.45], '#315977', 'East project table'],
      ['west-pinboard', 'wayfinding', [-5.7, 1.62, -1.2], [0.12, 1.58, 3.4], '#7da3bb'],
      ['east-pinboard', 'wayfinding', [5.7, 1.62, -1.2], [0.12, 1.58, 3.4], '#7da3bb'],
      ['exchange-aisle', 'ground', [0, 0.008, -0.45], [2.25, 0.016, 7.3], '#466279'],
    ],
  },
  'gallery-public': {
    actionPosition: [0, 0, -2.4],
    parts: [
      ['public-display', 'wayfinding', [0, 1.42, -5.45], [7.6, 1.85, 0.12], '#c9b193', 'Public Community panel'],
      ['display-sill', 'fixture', [0, 0.38, -4.85], [6.3, 0.76, 0.48], '#755847', 'Publication display sill'],
      ['east-audience-bench', 'furniture', [2.55, 0.24, 0.05], [1.65, 0.48, 0.69], '#c08d60', 'Audience bench'],
      ['west-audience-bench', 'furniture', [-2.55, 0.24, 0.05], [1.65, 0.48, 0.69], '#c08d60'],
      ['audience-floor', 'ground', [0, 0.008, -2], [7.1, 0.016, 4.3], '#906b56'],
    ],
  },
  'gallery-mine': {
    actionPosition: [-1.6, 0, -2.05],
    parts: [
      ['private-worktable', 'furniture', [-1.6, 0.46, -3.1], [3.15, 0.92, 0.85], '#46536b', 'Private worktable'],
      ['working-board', 'wayfinding', [-1.6, 1.52, -5.44], [4.45, 1.46, 0.12], '#8390b1', 'My Gallery workspace panel'],
      ['materials-case', 'fixture', [3.95, 0.97, -3.65], [1.65, 1.94, 1.34], '#566179', 'Materials case'],
      ['side-storage', 'fixture', [4.6, 0.52, 0.6], [1.16, 1.04, 3.25], '#626d83'],
      ['reading-bench', 'furniture', [-3.7, 0.24, 0.65], [1.68, 0.48, 0.7], '#697896', 'Reading bench'],
      ['worktable-floor', 'ground', [-1.6, 0.008, -2.12], [5.2, 0.016, 3.1], '#635d74'],
    ],
  },
};

const solidKinds = new Set(['column', 'fixture', 'furniture', 'wall']);

export function galleryPortalPosition(sceneId, targetScene) {
  if (sceneId === 'gallery-lobby') return lobbyDoors[targetScene];
  if (Object.hasOwn(interiors, sceneId) && targetScene === 'gallery-lobby') return [0, 0, 4.65];
  return undefined;
}

export function galleryInteriorFor(sceneId, portals) {
  const plan = Object.hasOwn(interiors, sceneId) ? interiors[sceneId] : null;
  if (!plan) return null;

  const doors = portals.flatMap((portal) => {
    const [x, , z] = portal.position;
    const side = Math.abs(x) > 4;
    const postSize = [0.24, 2.24, 0.24];
    const color = portal.to === 'gallery-mine' || sceneId === 'gallery-mine' ? '#596c94' : '#916a4d';
    return [
      ...[-1.05, 1.05].map((offset) => [
        portal.id + (offset < 0 ? '-post-a' : '-post-b'), 'column',
        side ? [x, 1.12, z + offset] : [x + offset, 1.12, z], postSize, color,
      ]),
      [portal.id + '-lintel', 'wayfinding', [x, 2.24, z],
        side ? [0.26, 0.2, 2.34] : [2.34, 0.2, 0.26], color, portal.label],
    ];
  });

  const props = [...shell, ...plan.parts, ...doors].map(([id, kind, position, size, color, label]) => ({
    id: `${sceneId}-${id}`, kind, position, size, color, ...(label ? { label } : {}),
  }));
  const collisions = props.filter(({ kind }) => solidKinds.has(kind)).map(({ id, position, size }) => ({
    id: id + '-collision',
    min: position.map((value, axis) => value - size[axis] / 2),
    max: position.map((value, axis) => value + size[axis] / 2),
  }));
  return { props, collisions, spawn: plan.spawn || [0, 0, 3.15], actionPosition: plan.actionPosition };
}

/**
 * @param {{ sceneId: string, spawn: [number, number, number],
 *   collisions: { min: number[], max: number[] }[] }} scene
 * @param {[number, number, number]} position
 * @param {number} radius
 * @returns {[number, number, number]}
 */
export function restoreGalleryPosition(scene, position, radius) {
  if (!Object.hasOwn(interiors, scene.sceneId)) return position;
  const [x, y, z] = position;
  if (!position.every(Number.isFinite) || Math.abs(x) > 6 - radius || Math.abs(z) > 6 - radius
    || scene.collisions.some(({ min, max }) => (
      x >= min[0] - radius && x <= max[0] + radius
        && z >= min[2] - radius && z <= max[2] + radius && y < max[1]
    ))) return scene.spawn;
  return position;
}

const galleryPanels = {
  'gallery-exchange': 'wing-exchange',
  'gallery-public': 'wing-public',
  'my-gallery': 'wing-mine',
};

export function galleryPanelId(destination) {
  return Object.hasOwn(galleryPanels, destination) ? galleryPanels[destination] : null;
}
