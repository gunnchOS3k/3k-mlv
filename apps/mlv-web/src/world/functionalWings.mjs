/**
 * Brief-named rooms as separate walkable volumes.
 *
 * These are original planning dimensions. No measured floor plan is applied.
 * A catalog ROOM row is not one of these rooms. Gaza is a recovery network.
 * Graham Land is a polar education twin, not a WAIKE Antarctic station.
 */

export const WING_ARCHITECTURE_CLASS = 'BRIEF_COMPLIANT_ORIGINAL';

/** Walkable room interiors, meters, Y-up. The corridor is the open center. */
export const WING_INTERIORS = Object.freeze([
  Object.freeze({ slot: 'nw', minX: -5.2, maxX: -1.85, minZ: 0.12, maxZ: 3.72 }),
  Object.freeze({ slot: 'ne', minX: 1.85, maxX: 5.2, minZ: 0.12, maxZ: 3.72 }),
  Object.freeze({ slot: 'sw', minX: -5.2, maxX: -1.85, minZ: -4.72, maxZ: -0.12 }),
  Object.freeze({ slot: 'se', minX: 1.85, maxX: 5.2, minZ: -4.72, maxZ: -0.12 }),
]);

export const WING_WALL_THICKNESS = 0.16;
export const WING_DOOR_WIDTH = 1.35;
export const WING_CLEAR_HEIGHT = 2.55;
export const WING_SPAWN = Object.freeze([0, 0, 3.15]);
export const WING_RETURN = Object.freeze([0, 0, 4.42]);
export const LOBBY_WING_DOOR = Object.freeze([0, 0, 2.55]);

const CORRIDOR_FACE = 1.85;

export const FUNCTIONAL_WINGS = Object.freeze({
  gary: wing('arcade connector', '#6b5648', '#8b5a2b', [
    room('repair-bay', 'Repair bay', 'repair bay', '#57534e', '#44403c'),
    room('networking-lab', 'Networking lab', 'networking lab', '#1e293b', '#0f172a'),
    room('apprenticeship', 'Apprenticeship studio', 'apprenticeship studio', '#816a56', '#a16207'),
    room('ai-cloud', 'AI and cloud lab wing', 'AI/cloud via lab wing', '#334155', '#38bdf8'),
  ]),
  ghana: wing('covered breezeways', '#a16207', '#ca8a04', [
    room('device-bar', 'Device bar', 'device bar', '#a16207', '#fde68a'),
    room('repair-network', 'Repair and network lab', 'repair/network labs', '#57534e', '#44403c'),
    room('mentor', 'Mentor workspace', 'mentor workspace', '#78350f', '#92400e'),
    room('recording', 'Hybrid recording studio', 'hybrid recording studio', '#7c2d12', '#fdba74'),
  ]),
  guyana: wing('bridge connectors', '#155e75', '#0e7490', [
    room('climate-gis', 'Climate and GIS studio', 'climate + GIS studio', '#155e75', '#cffafe'),
    room('energy', 'Energy and logistics studio', 'energy/logistics studio', '#164e63', '#334155'),
    room('hardware', 'Hardware and network lab', 'hardware/network labs', '#334155', '#0f172a'),
    room('dashboard', 'Public dashboard', 'public dashboard', '#0f172a', '#22d3ee'),
  ]),
  geelong: wing('yard between sheds', '#9a3412', '#c2410c', [
    room('design-build', 'Design and build studio', 'design/build studio', '#a16207', '#fdba74'),
    room('manufacturing', 'Manufacturing shed', 'manufacturing shed', '#44403c', '#78716c'),
    room('health', 'Health-tech lab', 'health-tech lab', '#e2e8f0', '#0f172a'),
    room('briefing', 'Industry briefing', 'industry briefing/showcase', '#0f172a', '#f97316'),
  ]),
  germany: wing('disciplined grid aisles', '#44403c', '#7f1d1d', [
    room('twin-lab', 'Industry 4.0 twin lab', 'Industry 4.0 twin lab', '#334155', '#94a3b8'),
    room('mechatronics', 'Mechatronics bay', 'mechatronics bay', '#475569', '#cbd5e1'),
    room('cyber', 'Cyber and industrial network lab', 'cyber/industrial network lab', '#0f172a', '#38bdf8'),
    room('documentation', 'Documentation gallery', 'documentation gallery', '#e7e5e4', '#78716c'),
  ]),
  gaza: wing('module network links', '#78716c', '#a8a29e', [
    room('offline', 'Offline learning module', 'offline learning module', '#44403c', '#d6d3d1'),
    room('repair', 'Repair bench', 'repair bench', '#57534e', '#a8a29e'),
    room('documentation', 'Reconstruction documentation studio', 'reconstruction documentation studio', '#78716c', '#e7e5e4'),
    room('quiet', 'Psychosocial quiet space', 'psychosocial quiet space', '#d6d3d1', '#f5f5f4'),
  ], 'Recovery network. Not a permanent campus.'),
  'graham-land': wing('modular connectors', '#cbd5e1', '#64748b', [
    room('climate', 'Climate data lab', 'climate data lab', '#334155', '#e2e8f0'),
    room('gis', 'GIS and remote-sensing studio', 'GIS/RS studio', '#1e293b', '#38bdf8'),
    room('satcom', 'NTN and satcom', 'NTN/satcom', '#0f172a', '#94a3b8'),
    room('cyber', 'Cyber and research-data lab', 'cyber/research-data lab', '#1e293b', '#67e8f9'),
  ], 'Polar education twin. Not a WAIKE Antarctic station.'),
});

function room(id, label, trace, floor, furnishing) {
  return Object.freeze({ id, label, trace, floor, furnishing });
}

function wing(circulationTrace, floor, wall, rooms, truthSign = '') {
  return Object.freeze({
    circulationTrace,
    floor,
    wall,
    rooms: Object.freeze(rooms),
    truthSign,
    architectureClass: WING_ARCHITECTURE_CLASS,
    measuredReconstruction: false,
  });
}

export function wingPortalPosition(fromScene, toScene) {
  if (String(fromScene).endsWith('-wing')) return [...WING_RETURN];
  if (String(toScene).endsWith('-wing')) return [...LOBBY_WING_DOOR];
  return null;
}

export function wingProgram(campusSlug) {
  return FUNCTIONAL_WINGS[campusSlug] || null;
}

function centerOf(interior) {
  return [
    (interior.minX + interior.maxX) / 2,
    0,
    (interior.minZ + interior.maxZ) / 2,
  ];
}

function wallBox(id, minX, maxX, minZ, maxZ, color, trace) {
  const size = [maxX - minX, WING_CLEAR_HEIGHT, maxZ - minZ];
  return {
    id,
    kind: 'wall',
    position: [(minX + maxX) / 2, WING_CLEAR_HEIGHT / 2, (minZ + maxZ) / 2],
    size,
    color,
    trace,
    architectureClass: WING_ARCHITECTURE_CLASS,
  };
}

function collisionFromProp(prop) {
  const [x, y, z] = prop.position;
  const [w, h, d] = prop.size;
  return {
    id: `${prop.id}-collision`,
    min: [x - w / 2, y - h / 2, z - d / 2],
    max: [x + w / 2, y + h / 2, z + d / 2],
  };
}

function corridorSegments(interior, thickness, color, trace, id) {
  const door = WING_DOOR_WIDTH;
  const midZ = (interior.minZ + interior.maxZ) / 2;
  const gap0 = midZ - door / 2;
  const gap1 = midZ + door / 2;
  const west = interior.maxX < 0;
  const face = west ? interior.maxX : interior.minX;
  const minX = west ? face : face - thickness;
  const maxX = west ? face + thickness : face;
  const parts = [];
  if (gap0 - interior.minZ > 0.05) {
    parts.push(wallBox(`${id}-jamb-a`, minX, maxX, interior.minZ, gap0, color, trace));
  }
  if (interior.maxZ - gap1 > 0.05) {
    parts.push(wallBox(`${id}-jamb-b`, minX, maxX, gap1, interior.maxZ, color, trace));
  }
  return parts;
}

export function functionalWingProps(spec) {
  const program = wingProgram(spec.campusSlug);
  const id = spec.id;
  const props = [
    {
      id: `${id}-floor`, kind: 'ground', position: [0, -0.08, 0], size: [12, 0.16, 12],
      color: program.floor, roughness: 0.94, trace: program.circulationTrace,
      architectureClass: WING_ARCHITECTURE_CLASS,
    },
    {
      id: `${id}-corridor`, kind: 'ground', position: [0, 0.012, -0.2], size: [3.05, 0.02, 9.3],
      color: '#d6d3d1', roughness: 0.9, trace: program.circulationTrace,
      label: 'Circulation', architectureClass: WING_ARCHITECTURE_CLASS,
    },
    wallBox(`${id}-back-wall`, -6, 6, -5.72, -5.48, spec.accent, program.circulationTrace),
    wallBox(`${id}-front-wall`, -6, 6, 5.05, 5.21, program.wall, program.circulationTrace),
    wallBox(`${id}-left-wall`, -6.02, -5.78, -5.7, 5.2, program.wall, program.circulationTrace),
    wallBox(`${id}-right-wall`, 5.78, 6.02, -5.7, 5.2, program.wall, program.circulationTrace),
    wallBox(`${id}-divider-west`, -5.7, -CORRIDOR_FACE, -0.1, 0.1, program.wall, program.circulationTrace),
    wallBox(`${id}-divider-east`, CORRIDOR_FACE, 5.7, -0.1, 0.1, program.wall, program.circulationTrace),
  ];
  WING_INTERIORS.forEach((interior, index) => {
    const entry = program.rooms[index];
    const [cx, , cz] = centerOf(interior);
    const west = interior.maxX < 0;
    const front = interior.minZ > 0;
    props.push({
      id: `${id}-room-floor-${entry.id}`, kind: 'ground',
      position: [cx, 0.02, cz],
      size: [interior.maxX - interior.minX, 0.03, interior.maxZ - interior.minZ],
      color: entry.floor, roughness: 0.88, trace: entry.trace, label: entry.label,
      architectureClass: WING_ARCHITECTURE_CLASS,
    });
    props.push(...corridorSegments(interior, WING_WALL_THICKNESS, program.wall, entry.trace, `${id}-${entry.id}`));
    if (front) {
      props.push(wallBox(`${id}-${entry.id}-cap`, west ? -5.7 : CORRIDOR_FACE, west ? -CORRIDOR_FACE : 5.7, interior.maxZ, interior.maxZ + WING_WALL_THICKNESS, program.wall, entry.trace));
    } else {
      props.push(wallBox(`${id}-${entry.id}-cap`, west ? -5.7 : CORRIDOR_FACE, west ? -CORRIDOR_FACE : 5.7, interior.minZ - WING_WALL_THICKNESS, interior.minZ, program.wall, entry.trace));
    }
    const furnX = west ? interior.minX + 0.48 : interior.maxX - 0.48;
    props.push({
      id: `${id}-furn-${entry.id}`, kind: 'furniture',
      position: [furnX, 0.42, cz], size: [0.62, 0.84, 0.5],
      color: entry.furnishing, roughness: 0.7, label: entry.label, trace: entry.trace,
      architectureClass: WING_ARCHITECTURE_CLASS,
    });
    props.push({
      id: `${id}-lamp-${entry.id}`, kind: 'fixture',
      position: [cx, 2.15, cz], size: [0.28, 0.08, 0.28],
      color: '#f8fafc', emissive: entry.furnishing, label: `${entry.label} light`, trace: entry.trace,
      architectureClass: WING_ARCHITECTURE_CLASS,
    });
  });
  if (program.truthSign) {
    props.push({
      id: `${id}-truth-sign`, kind: 'wayfinding',
      position: [-2.35, 1.45, 4.35], size: [1.7, 0.62, 0.06],
      color: '#f8fafc', emissive: spec.accent, label: program.truthSign, trace: program.circulationTrace,
      architectureClass: WING_ARCHITECTURE_CLASS,
    });
  }
  return props;
}

export function functionalWingCollisions(spec) {
  const solids = functionalWingProps(spec).filter((prop) => prop.kind === 'wall' || prop.kind === 'furniture');
  return [
    ...solids.map(collisionFromProp),
  ];
}

export function functionalWingActions(spec) {
  const program = wingProgram(spec.campusSlug);
  const campusTitle = spec.title.split(' — ')[0];
  const actions = WING_INTERIORS.map((interior, index) => {
    const entry = program.rooms[index];
    const position = centerOf(interior);
    return {
      id: `${spec.id}-${entry.id}`,
      verb: 'INSPECT',
      capability: 'PROGRAM_BRIEF',
      destination: `${spec.campusSlug}.architecture.json#${entry.id}`,
      accessPolicy: 'PUBLIC',
      worldReturnAnchor: `${spec.id}-${entry.id}`.toUpperCase().replace(/-/g, '_'),
      loadingPolicy: 'INLINE',
      accessibilityAlternative: `${campusTitle} ${entry.label}. Original planning room from the brief phrase "${entry.trace}". Not a measured plan.`,
      position,
      label: entry.label,
    };
  });
  actions.push({
    id: `${spec.id}-program-brief`,
    verb: 'INSPECT',
    capability: 'PROGRAM_BRIEF',
    destination: `${spec.campusSlug}.architecture.json`,
    accessPolicy: 'PUBLIC',
    worldReturnAnchor: `${spec.id}-PROGRAM`.toUpperCase().replace(/-/g, '_'),
    loadingPolicy: 'INLINE',
    accessibilityAlternative: `${campusTitle} functional wing (authored planning twin, not a measured plan): ${program.rooms.map((entry) => entry.label).join('; ')}`,
    position: [0, 0, 1.35],
    label: 'Room program',
  });
  return actions;
}

export function wingMeasurements(campusSlug) {
  const program = wingProgram(campusSlug);
  return {
    campus: campusSlug,
    architectureClass: WING_ARCHITECTURE_CLASS,
    measuredReconstruction: false,
    circulationTrace: program.circulationTrace,
    truthSign: program.truthSign || '',
    clearHeightM: WING_CLEAR_HEIGHT,
    doorWidthM: WING_DOOR_WIDTH,
    corridorClearWidthM: Number((CORRIDOR_FACE * 2 - WING_WALL_THICKNESS * 2).toFixed(2)),
    rooms: WING_INTERIORS.map((interior, index) => {
      const entry = program.rooms[index];
      return {
        id: entry.id,
        label: entry.label,
        trace: entry.trace,
        slot: interior.slot,
        widthM: Number((interior.maxX - interior.minX).toFixed(2)),
        depthM: Number((interior.maxZ - interior.minZ).toFixed(2)),
        clearHeightM: WING_CLEAR_HEIGHT,
      };
    }),
  };
}
