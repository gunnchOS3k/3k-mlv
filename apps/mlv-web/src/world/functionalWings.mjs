/**
 * Per-campus walkable programs.
 *
 * Each plan is original architecture from that campus brief. The rooms are not
 * one shared 3.35 m × 3.60 m × 2.55 m box. Catalog ROOM rows are not these rooms.
 * Institution names are citations. No measured floor plan is reconstructed.
 * Gaza is a recovery network. Graham Land is a polar education twin.
 */

export const WING_ARCHITECTURE_CLASS = 'BRIEF_COMPLIANT_ORIGINAL';
export const WING_SPAWN = Object.freeze([0, 0, 3.15]);
export const WING_RETURN = Object.freeze([0, 0, 4.42]);
export const LOBBY_WING_DOOR = Object.freeze([0, 0, 2.55]);

const TH = 0.14;

function room(spec) {
  return Object.freeze({
    floorIndex: 0,
    floorY: 0.02,
    accessibility: 'level',
    doorWidth: 1.35,
    ...spec,
  });
}

function cite(institution) {
  return Object.freeze({
    institution,
    treatment: 'citation',
    measuredReconstruction: false,
  });
}

export const FUNCTIONAL_WINGS = Object.freeze({
  gary: plan({
    circulationTrace: 'project corridor spine',
    circulationKind: 'spine-and-stair',
    corridorClearWidthM: 1.9,
    floorCount: 2,
    verticalAccess: 'stair',
    floor: '#6b5648',
    wall: '#44403c',
    exterior: { id: 'steel-hall-roof', color: '#57534e', size: [10.6, 0.18, 9.4], position: [0, 4.7, -0.2] },
    truthSign: '',
    citations: [
      cite('IU Northwest Gallery for Contemporary Art / School of the Arts Gallery'),
      cite('Gary Public Library Indiana Room'),
    ],
    rooms: [
      room({ id: 'repair-bay', label: 'Repair bay', trace: 'repair bay', minX: -5.2, maxX: -1.15, minZ: -0.15, maxZ: 2.35, clearHeight: 3.8, capacity: 8, doorEdge: 'east', floor: '#57534e', furnishing: '#44403c', furnishingRole: 'repair bench' }),
      room({ id: 'networking-lab', label: 'Networking lab', trace: 'networking lab', minX: -4.85, maxX: -1.15, minZ: -4.65, maxZ: -1.7, clearHeight: 2.7, capacity: 6, doorEdge: 'east', doorWidth: 1.2, floor: '#1e293b', furnishing: '#0f172a', furnishingRole: 'rack' }),
      room({ id: 'apprenticeship', label: 'Apprenticeship studio', trace: 'apprenticeship studio', minX: 1.15, maxX: 5.15, minZ: 0.05, maxZ: 2.45, clearHeight: 3.1, capacity: 14, doorEdge: 'west', floor: '#816a56', furnishing: '#a16207', furnishingRole: 'work table' }),
      room({ id: 'ai-cloud', label: 'AI and cloud lab wing', trace: 'AI/cloud via lab wing', minX: 1.15, maxX: 5.15, minZ: -4.6, maxZ: -0.7, clearHeight: 2.9, capacity: 10, doorEdge: 'west', floor: '#334155', furnishing: '#38bdf8', furnishingRole: 'lab bench' }),
      room({ id: 'showcase-gallery', label: 'Showcase gallery', trace: 'showcase gallery', minX: 1.25, maxX: 4.9, minZ: 2.62, maxZ: 4.2, clearHeight: 4.6, capacity: 22, floorIndex: 1, floorY: 2.35, accessibility: 'stair', doorEdge: 'west', doorWidth: 1.5, floor: '#e7e5e4', furnishing: '#d6d3d1', furnishingRole: 'hanging rail' }),
    ],
  }),
  ghana: plan({
    circulationTrace: 'covered breezeways',
    circulationKind: 'courtyard-ring',
    corridorClearWidthM: 3.4,
    floorCount: 1,
    verticalAccess: 'level',
    floor: '#a16207',
    wall: '#78350f',
    exterior: { id: 'shade-canopy', color: '#ca8a04', size: [3.6, 0.08, 3.2], position: [0, 3.35, 0.4] },
    truthSign: '',
    citations: [
      cite('National Museum of Ghana'),
      cite('Nubuke Foundation'),
    ],
    rooms: [
      room({ id: 'device-bar', label: 'Device bar', trace: 'device bar', minX: -5.05, maxX: -1.9, minZ: 0.35, maxZ: 2.55, clearHeight: 3.2, capacity: 16, doorEdge: 'east', doorWidth: 1.6, floor: '#a16207', furnishing: '#fde68a', furnishingRole: 'service counter' }),
      room({ id: 'repair-network', label: 'Repair and network lab', trace: 'repair/network labs', minX: 1.9, maxX: 5.15, minZ: 0.2, maxZ: 2.45, clearHeight: 2.8, capacity: 8, doorEdge: 'west', floor: '#57534e', furnishing: '#44403c', furnishingRole: 'repair bench' }),
      room({ id: 'mentor', label: 'Mentor workspace', trace: 'mentor workspace', minX: -4.3, maxX: -1.9, minZ: -3.7, maxZ: -0.55, clearHeight: 2.6, capacity: 4, doorEdge: 'east', doorWidth: 1.2, floor: '#78350f', furnishing: '#92400e', furnishingRole: 'mentor desk' }),
      room({ id: 'recording', label: 'Hybrid recording studio', trace: 'hybrid recording studio', minX: 1.9, maxX: 4.7, minZ: -4.25, maxZ: -0.7, clearHeight: 3.4, capacity: 6, doorEdge: 'west', floor: '#7c2d12', furnishing: '#fdba74', furnishingRole: 'recording desk' }),
      room({ id: 'popup-yard', label: 'Regional pop-up yard', trace: 'regional pop-up yard', minX: -0.95, maxX: 0.95, minZ: -4.95, maxZ: -2.6, clearHeight: 2.45, capacity: 10, doorEdge: 'north', doorWidth: 1.5, floor: '#d6d3d1', furnishing: '#a16207', furnishingRole: 'stall frame' }),
    ],
  }),
  guyana: plan({
    circulationTrace: 'bridge connectors',
    circulationKind: 'ramp-and-bridge',
    corridorClearWidthM: 1.8,
    floorCount: 1,
    verticalAccess: 'ramp',
    floor: '#155e75',
    wall: '#0e7490',
    exterior: { id: 'raised-spine-deck', color: '#0f766e', size: [2.2, 0.12, 7.2], position: [0, 2.9, -1.1] },
    truthSign: '',
    citations: [
      cite('Castellani House / National Gallery of Art'),
      cite('Guyana National Museum'),
    ],
    rooms: [
      room({ id: 'climate-gis', label: 'Climate and GIS studio', trace: 'climate + GIS studio', minX: -5.25, maxX: -1.05, minZ: -0.15, maxZ: 2.05, clearHeight: 3.3, capacity: 8, floorY: 0.62, accessibility: 'ramp', doorEdge: 'east', floor: '#155e75', furnishing: '#cffafe', furnishingRole: 'map table' }),
      room({ id: 'energy', label: 'Energy and logistics studio', trace: 'energy/logistics studio', minX: 1.05, maxX: 5.35, minZ: -0.35, maxZ: 1.85, clearHeight: 3.0, capacity: 7, floorY: 0.62, accessibility: 'ramp', doorEdge: 'west', floor: '#164e63', furnishing: '#334155', furnishingRole: 'planning table' }),
      room({ id: 'hardware', label: 'Hardware and network lab', trace: 'hardware/network labs', minX: -4.7, maxX: -1.05, minZ: -4.45, maxZ: -0.7, clearHeight: 2.8, capacity: 6, floorY: 0.62, accessibility: 'ramp', doorEdge: 'east', floor: '#334155', furnishing: '#0f172a', furnishingRole: 'rack' }),
      room({ id: 'dashboard', label: 'Public dashboard', trace: 'public dashboard', minX: 1.05, maxX: 5.2, minZ: -4.55, maxZ: -0.75, clearHeight: 3.6, capacity: 18, floorY: 0.62, accessibility: 'ramp', doorEdge: 'west', doorWidth: 1.7, floor: '#0f172a', furnishing: '#22d3ee', furnishingRole: 'dashboard wall' }),
    ],
  }),
  geelong: plan({
    circulationTrace: 'yard between sheds',
    circulationKind: 'detached-sheds',
    corridorClearWidthM: 2.6,
    floorCount: 1,
    verticalAccess: 'level',
    floor: '#9a3412',
    wall: '#7c2d12',
    exterior: { id: 'sawtooth-hint', color: '#c2410c', size: [3.6, 0.7, 2.8], position: [3.4, 5.15, 1.3] },
    truthSign: '',
    citations: [
      cite('National Wool Museum'),
      cite('Geelong Gallery'),
    ],
    rooms: [
      room({ id: 'design-build', label: 'Design and build studio', trace: 'design/build studio', minX: -5.2, maxX: -1.7, minZ: 0.55, maxZ: 2.75, clearHeight: 3.2, capacity: 10, doorEdge: 'east', floor: '#a16207', furnishing: '#fdba74', furnishingRole: 'layout table' }),
      room({ id: 'manufacturing', label: 'Manufacturing shed', trace: 'manufacturing shed', minX: 1.55, maxX: 5.35, minZ: -0.15, maxZ: 2.95, clearHeight: 4.8, capacity: 6, doorEdge: 'west', doorWidth: 1.8, floor: '#44403c', furnishing: '#78716c', furnishingRole: 'machine bed' }),
      room({ id: 'health', label: 'Health-tech lab', trace: 'health-tech lab', minX: -4.45, maxX: -1.75, minZ: -4.55, maxZ: -1.65, clearHeight: 2.7, capacity: 5, doorEdge: 'east', doorWidth: 1.25, floor: '#e2e8f0', furnishing: '#0f172a', furnishingRole: 'lab bench' }),
      room({ id: 'briefing', label: 'Industry briefing', trace: 'industry briefing/showcase', minX: 1.65, maxX: 5.15, minZ: -4.65, maxZ: -1.35, clearHeight: 3.5, capacity: 20, doorEdge: 'west', doorWidth: 1.6, floor: '#0f172a', furnishing: '#f97316', furnishingRole: 'briefing rail' }),
    ],
  }),
  germany: plan({
    circulationTrace: 'disciplined grid aisles',
    circulationKind: 'grid-aisles',
    corridorClearWidthM: 1.7,
    floorCount: 1,
    verticalAccess: 'level',
    floor: '#44403c',
    wall: '#292524',
    exterior: { id: 'grid-roof-bays', color: '#7f1d1d', size: [10.8, 0.16, 7.6], position: [0, 5.3, -0.9] },
    truthSign: '',
    citations: [
      cite('Ruhr Museum at Zollverein'),
      cite('Museum Folkwang'),
    ],
    rooms: [
      room({ id: 'twin-lab', label: 'Industry 4.0 twin lab', trace: 'Industry 4.0 twin lab', minX: -5.15, maxX: -1.05, minZ: 0.95, maxZ: 2.7, clearHeight: 3.2, capacity: 8, doorEdge: 'south', floor: '#334155', furnishing: '#94a3b8', furnishingRole: 'twin console' }),
      room({ id: 'mechatronics', label: 'Mechatronics bay', trace: 'mechatronics bay', minX: 1.05, maxX: 5.25, minZ: 0.85, maxZ: 2.85, clearHeight: 5.1, capacity: 4, doorEdge: 'south', doorWidth: 1.8, floor: '#475569', furnishing: '#cbd5e1', furnishingRole: 'gantry bed' }),
      room({ id: 'cyber', label: 'Cyber and industrial network lab', trace: 'cyber/industrial network lab', minX: -4.85, maxX: -1.05, minZ: -4.55, maxZ: -0.95, clearHeight: 2.8, capacity: 6, doorEdge: 'north', floor: '#0f172a', furnishing: '#38bdf8', furnishingRole: 'rack' }),
      room({ id: 'documentation', label: 'Documentation gallery', trace: 'documentation gallery', minX: 1.05, maxX: 5.4, minZ: -4.75, maxZ: -0.95, clearHeight: 3.4, capacity: 12, doorEdge: 'north', doorWidth: 1.6, floor: '#e7e5e4', furnishing: '#78716c', furnishingRole: 'document rail' }),
    ],
  }),
  gaza: plan({
    circulationTrace: 'module network links',
    circulationKind: 'detached-modules',
    corridorClearWidthM: 2.4,
    floorCount: 1,
    verticalAccess: 'level',
    floor: '#a8a29e',
    wall: '#78716c',
    exterior: { id: 'solar-canopy', color: '#d6d3d1', size: [2.4, 0.06, 1.6], position: [0, 2.9, 0.2] },
    truthSign: 'Recovery network. Not a permanent campus.',
    citations: [cite('The Palestinian Museum')],
    rooms: [
      room({ id: 'offline', label: 'Offline learning module', trace: 'offline learning module', minX: -5.1, maxX: -1.95, minZ: 0.75, maxZ: 2.65, clearHeight: 2.5, capacity: 12, doorEdge: 'east', doorWidth: 1.4, floor: '#44403c', furnishing: '#d6d3d1', furnishingRole: 'learning table' }),
      room({ id: 'repair', label: 'Repair bench', trace: 'repair bench', minX: 1.85, maxX: 5.15, minZ: 0.45, maxZ: 2.35, clearHeight: 2.6, capacity: 3, doorEdge: 'west', doorWidth: 1.2, floor: '#57534e', furnishing: '#a8a29e', furnishingRole: 'bench' }),
      room({ id: 'documentation', label: 'Reconstruction documentation studio', trace: 'reconstruction documentation studio', minX: -4.65, maxX: -1.75, minZ: -4.35, maxZ: -1.55, clearHeight: 2.7, capacity: 5, doorEdge: 'east', floor: '#78716c', furnishing: '#e7e5e4', furnishingRole: 'document table' }),
      room({ id: 'quiet', label: 'Psychosocial quiet space', trace: 'psychosocial quiet space', minX: 2.25, maxX: 4.45, minZ: -3.65, maxZ: -1.6, clearHeight: 2.4, capacity: 2, doorEdge: 'west', doorWidth: 1.15, floor: '#d6d3d1', furnishing: '#f5f5f4', furnishingRole: 'quiet seat' }),
    ],
  }),
  'graham-land': plan({
    circulationTrace: 'modular connectors',
    circulationKind: 'compact-cluster',
    corridorClearWidthM: 1.6,
    floorCount: 1,
    verticalAccess: 'ramp',
    floor: '#cbd5e1',
    wall: '#64748b',
    exterior: { id: 'module-connector-roof', color: '#94a3b8', size: [8.4, 0.12, 7.2], position: [0, 3.45, -0.4] },
    truthSign: 'Polar education twin. Not a WAIKE Antarctic station.',
    citations: [cite('Port Lockroy Museum / UK Antarctic Heritage Trust')],
    rooms: [
      room({ id: 'climate', label: 'Climate data lab', trace: 'climate data lab', minX: -4.05, maxX: -1.05, minZ: 0.15, maxZ: 2.2, clearHeight: 3.2, capacity: 4, floorY: 0.46, accessibility: 'ramp', doorEdge: 'east', floor: '#334155', furnishing: '#e2e8f0', furnishingRole: 'data desk' }),
      room({ id: 'gis', label: 'GIS and remote-sensing studio', trace: 'GIS/RS studio', minX: 1.05, maxX: 4.05, minZ: 0.05, maxZ: 2.15, clearHeight: 2.4, capacity: 4, floorY: 0.46, accessibility: 'ramp', doorEdge: 'west', floor: '#1e293b', furnishing: '#38bdf8', furnishingRole: 'map table' }),
      room({ id: 'ops', label: 'Cross-campus ops room', trace: 'cross-campus ops room', minX: 1.15, maxX: 3.85, minZ: 2.5, maxZ: 4.2, clearHeight: 2.5, capacity: 3, floorY: 0.46, accessibility: 'ramp', doorEdge: 'west', doorWidth: 1.15, floor: '#0f172a', furnishing: '#94a3b8', furnishingRole: 'ops console' }),
      room({ id: 'satcom', label: 'NTN and satcom', trace: 'NTN/satcom', minX: -3.85, maxX: -1.05, minZ: -3.55, maxZ: -0.55, clearHeight: 2.8, capacity: 3, floorY: 0.46, accessibility: 'ramp', doorEdge: 'east', floor: '#0f172a', furnishing: '#94a3b8', furnishingRole: 'radio rack' }),
      room({ id: 'cyber', label: 'Cyber and research-data lab', trace: 'cyber/research-data lab', minX: 1.05, maxX: 3.95, minZ: -3.65, maxZ: -0.5, clearHeight: 2.7, capacity: 4, floorY: 0.46, accessibility: 'ramp', doorEdge: 'west', floor: '#1e293b', furnishing: '#67e8f9', furnishingRole: 'data rack' }),
    ],
  }),
});

function plan(spec) {
  return Object.freeze({
    ...spec,
    rooms: Object.freeze(spec.rooms),
    citations: Object.freeze(spec.citations),
    exterior: Object.freeze(spec.exterior),
    architectureClass: WING_ARCHITECTURE_CLASS,
    measuredReconstruction: false,
  });
}

export function wingProgram(campusSlug) {
  return FUNCTIONAL_WINGS[campusSlug] || null;
}

export function wingPortalPosition(fromScene, toScene) {
  if (String(fromScene).endsWith('-wing')) return [...WING_RETURN];
  if (String(toScene).endsWith('-wing')) return [...LOBBY_WING_DOOR];
  return null;
}

function centerOf(entry) {
  return [(entry.minX + entry.maxX) / 2, entry.floorY, (entry.minZ + entry.maxZ) / 2];
}

function overlaps(a, b) {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

export function wingRoomsOverlap(campusSlug) {
  const rooms = wingProgram(campusSlug).rooms;
  for (let i = 0; i < rooms.length; i += 1) {
    for (let j = i + 1; j < rooms.length; j += 1) {
      if (overlaps(rooms[i], rooms[j])) return true;
    }
  }
  return false;
}

function wallBox(id, minX, maxX, minZ, maxZ, height, color, trace) {
  const size = [maxX - minX, height, maxZ - minZ];
  return {
    id,
    kind: 'wall',
    position: [(minX + maxX) / 2, height / 2, (minZ + maxZ) / 2],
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

function edgeSpan(entry, edge) {
  if (edge === 'west' || edge === 'east') {
    return { along0: entry.minZ, along1: entry.maxZ, at: edge === 'west' ? entry.minX : entry.maxX, axis: 'x' };
  }
  return { along0: entry.minX, along1: entry.maxX, at: edge === 'south' ? entry.minZ : entry.maxZ, axis: 'z' };
}

function doorCenter(entry) {
  const span = edgeSpan(entry, entry.doorEdge);
  return (span.along0 + span.along1) / 2;
}

function jambs(entry, height, color, trace, id) {
  const span = edgeSpan(entry, entry.doorEdge);
  const mid = doorCenter(entry);
  const gap0 = mid - entry.doorWidth / 2;
  const gap1 = mid + entry.doorWidth / 2;
  const parts = [];
  const push = (suffix, a, b) => {
    if (b - a < 0.05) return;
    if (span.axis === 'x') {
      const minX = span.at - TH / 2;
      const maxX = span.at + TH / 2;
      parts.push(wallBox(`${id}-${suffix}`, minX, maxX, a, b, height, color, trace));
    } else {
      const minZ = span.at - TH / 2;
      const maxZ = span.at + TH / 2;
      parts.push(wallBox(`${id}-${suffix}`, a, b, minZ, maxZ, height, color, trace));
    }
  };
  push('jamb-a', span.along0, gap0);
  push('jamb-b', gap1, span.along1);
  return parts;
}

function solidEdge(entry, edge, height, color, trace, id) {
  const span = edgeSpan(entry, edge);
  if (span.axis === 'x') {
    return wallBox(id, span.at - TH / 2, span.at + TH / 2, span.along0, span.along1, height, color, trace);
  }
  return wallBox(id, span.along0, span.along1, span.at - TH / 2, span.at + TH / 2, height, color, trace);
}

function furnishingPosition(entry) {
  const inset = 0.46;
  if (entry.doorEdge === 'east') return [entry.minX + inset, entry.minZ + inset];
  if (entry.doorEdge === 'west') return [entry.maxX - inset, entry.minZ + inset];
  if (entry.doorEdge === 'north') return [entry.minX + inset, entry.minZ + inset];
  return [entry.minX + inset, entry.maxZ - inset];
}

function flight(id, kind, x0, z0, x1, z1, y0, y1, width, color, trace, label) {
  const length = Math.hypot(x1 - x0, z1 - z0);
  const alongX = Math.abs(x1 - x0) >= Math.abs(z1 - z0);
  const count = Math.max(1, Math.round(length / 0.32));
  const props = [];
  for (let i = 1; i <= count; i += 1) {
    const tMid = (i - 0.5) / count;
    const tTop = i / count;
    const px = x0 + (x1 - x0) * tMid;
    const pz = z0 + (z1 - z0) * tMid;
    const py = y0 + (y1 - y0) * tTop;
    const depth = length / count + 0.08;
    props.push({
      id: `${id}-${i}`,
      kind,
      position: [Number(px.toFixed(4)), Number((py - 0.04).toFixed(4)), Number(pz.toFixed(4))],
      size: alongX
        ? [Number(depth.toFixed(4)), 0.08, width]
        : [width, 0.08, Number(depth.toFixed(4))],
      color,
      roughness: 0.86,
      trace,
      label: i === count ? label : undefined,
      architectureClass: WING_ARCHITECTURE_CLASS,
      walkable: true,
    });
  }
  return props;
}

function slab(id, kind, minX, maxX, minZ, maxZ, top, color, trace, label) {
  const thickness = 0.08;
  return {
    id,
    kind,
    position: [(minX + maxX) / 2, top - thickness / 2, (minZ + maxZ) / 2],
    size: [maxX - minX, thickness, maxZ - minZ],
    color,
    roughness: 0.9,
    trace,
    label,
    architectureClass: WING_ARCHITECTURE_CLASS,
    walkable: true,
  };
}

function verticalProps(spec, id, program) {
  if (program.verticalAccess === 'stair' && spec.campusSlug === 'gary') {
    const deck = 2.37;
    return [
      ...flight(`${id}-stair`, 'stair', 0.55, -0.2, 0.55, 2.86, 0.02, deck, 0.72, '#d6d3d1', program.circulationTrace, 'Stair to showcase gallery'),
      slab(`${id}-gallery-landing`, 'stair', 0.19, 2.15, 2.7, 3.85, deck, '#e7e5e4', program.circulationTrace, 'Gallery landing'),
    ];
  }
  if (program.verticalAccess === 'ramp' && spec.campusSlug === 'guyana') {
    const deck = 0.64;
    return [
      ...flight(`${id}-ramp`, 'ramp', 0, 3.05, 0, 1.35, 0.02, deck, 1.4, '#e7e5e4', program.circulationTrace, 'Ramp onto the raised spine'),
      slab(`${id}-raised-deck`, 'ground', -1.25, 1.25, -4.7, 1.35, deck, '#0f766e', program.circulationTrace, 'Raised spine deck'),
    ];
  }
  if (program.verticalAccess === 'ramp' && spec.campusSlug === 'graham-land') {
    const deck = 0.48;
    return [
      ...flight(`${id}-ramp-south`, 'ramp', 0, 2.45, 0, 1.5, 0.02, deck, 1.2, '#e2e8f0', program.circulationTrace, 'Level ramp into the modules'),
      slab(`${id}-module-deck`, 'ground', -1.3, 1.25, -3.9, 1.5, deck, '#cbd5e1', program.circulationTrace, 'Module deck'),
      ...flight(`${id}-ramp-ops`, 'ramp', 0.2, 3.4, 1.05, 3.4, 0.02, deck, 0.7, '#e2e8f0', program.circulationTrace, 'Level ramp into the ops module'),
    ];
  }
  return [];
}

export function functionalWingProps(spec) {
  const program = wingProgram(spec.campusSlug);
  const id = spec.id;
  const props = [
    {
      id: `${id}-floor`, kind: 'ground', position: [0, -0.08, -0.2], size: [12.4, 0.16, 11.2],
      color: program.floor, roughness: 0.94, trace: program.circulationTrace,
      architectureClass: WING_ARCHITECTURE_CLASS, walkable: true,
    },
    {
      id: `${id}-circulation`, kind: 'ground', position: [0, 0.01, 0.4], size: [program.corridorClearWidthM, 0.02, 8.4],
      color: '#d6d3d1', roughness: 0.9, trace: program.circulationTrace,
      label: program.circulationKind, architectureClass: WING_ARCHITECTURE_CLASS, walkable: true,
    },
    {
      id: `${id}-exterior-${program.exterior.id}`, kind: 'canopy',
      position: program.exterior.position, size: program.exterior.size,
      color: program.exterior.color, roughness: 0.8, trace: program.circulationTrace,
      label: program.exterior.id, architectureClass: WING_ARCHITECTURE_CLASS,
    },
  ];
  program.rooms.forEach((entry) => {
    const [cx, , cz] = centerOf(entry);
    props.push({
      id: `${id}-room-floor-${entry.id}`, kind: 'ground',
      position: [cx, entry.floorY, cz],
      size: [entry.maxX - entry.minX, 0.04, entry.maxZ - entry.minZ],
      color: entry.floor, roughness: 0.88, trace: entry.trace, label: entry.label,
      architectureClass: WING_ARCHITECTURE_CLASS,
      walkable: true,
      floorIndex: entry.floorIndex,
      clearHeight: entry.clearHeight,
      capacity: entry.capacity,
    });
    for (const edge of ['north', 'south', 'east', 'west']) {
      if (edge === entry.doorEdge) {
        props.push(...jambs(entry, entry.clearHeight, program.wall, entry.trace, `${id}-${entry.id}`));
      } else {
        props.push(solidEdge(entry, edge, entry.clearHeight, program.wall, entry.trace, `${id}-${entry.id}-${edge}`));
      }
    }
    const [fx, fz] = furnishingPosition(entry);
    props.push({
      id: `${id}-furn-${entry.id}`, kind: 'furniture',
      position: [fx, entry.floorY + 0.295, fz], size: [0.4, 0.55, 0.36],
      color: entry.furnishing, roughness: 0.7, label: entry.furnishingRole, trace: entry.trace,
      architectureClass: WING_ARCHITECTURE_CLASS,
    });
  });
  props.push(...verticalProps(spec, id, program));
  program.citations.forEach((citation, index) => {
    props.push({
      id: `${id}-citation-${index}`, kind: 'citation',
      position: [-2.15, 1.15 + index * 0.42, 3.95], size: [1.7, 0.34, 0.05],
      color: '#f8fafc', emissive: spec.accent,
      label: `${citation.institution}. Citation only. Not a measured reconstruction.`,
      architectureClass: WING_ARCHITECTURE_CLASS,
      measuredReconstruction: false,
    });
  });
  if (program.truthSign) {
    props.push({
      id: `${id}-truth-sign`, kind: 'wayfinding',
      position: [2.15, 1.45, 4.15], size: [1.8, 0.62, 0.06],
      color: '#f8fafc', emissive: spec.accent, label: program.truthSign, trace: program.circulationTrace,
      architectureClass: WING_ARCHITECTURE_CLASS,
    });
  }
  return props;
}

export function functionalWingWalkSurfaces(spec) {
  return functionalWingProps(spec).filter((prop) => prop.walkable).map((prop) => {
    const [x, y, z] = prop.position;
    const [w, h, d] = prop.size;
    return {
      id: prop.id,
      minX: x - w / 2,
      maxX: x + w / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      top: y + h / 2,
      thickness: h,
    };
  });
}

export function functionalWingCollisions(spec) {
  const solids = functionalWingProps(spec).filter((prop) => prop.kind === 'wall' || prop.kind === 'furniture');
  return solids.map(collisionFromProp);
}

export function functionalWingActions(spec) {
  const program = wingProgram(spec.campusSlug);
  const campusTitle = spec.title.split(' — ')[0];
  const actions = program.rooms.map((entry) => {
    const position = centerOf(entry);
    const access = entry.accessibility === 'level'
      ? 'Level threshold.'
      : entry.accessibility === 'stair'
        ? 'Reached by the stair. No lift is claimed.'
        : 'Reached by the ramp.';
    return {
      id: `${spec.id}-${entry.id}`,
      verb: 'INSPECT',
      capability: 'PROGRAM_BRIEF',
      destination: `${spec.campusSlug}.architecture.json#${entry.id}`,
      accessPolicy: 'PUBLIC',
      worldReturnAnchor: `${spec.id}-${entry.id}`.toUpperCase().replace(/-/g, '_'),
      loadingPolicy: 'INLINE',
      accessibilityAlternative: `${campusTitle} ${entry.label}. ${access} Original planning room from the brief phrase "${entry.trace}". Not a measured plan. Capacity ${entry.capacity}.`,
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
    accessibilityAlternative: `${campusTitle} ${program.circulationKind}. ${program.rooms.map((entry) => entry.label).join('; ')}. Not a measured plan.`,
    position: [0, 0, 2.9],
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
    circulationKind: program.circulationKind,
    truthSign: program.truthSign || '',
    floorCount: program.floorCount,
    verticalAccess: program.verticalAccess,
    corridorClearWidthM: program.corridorClearWidthM,
    citations: program.citations.map((citation) => citation.institution),
    rooms: program.rooms.map((entry) => ({
      id: entry.id,
      label: entry.label,
      trace: entry.trace,
      widthM: Number((entry.maxX - entry.minX).toFixed(2)),
      depthM: Number((entry.maxZ - entry.minZ).toFixed(2)),
      clearHeightM: entry.clearHeight,
      floorIndex: entry.floorIndex,
      capacity: entry.capacity,
      accessibility: entry.accessibility,
      doorWidthM: entry.doorWidth,
      furnishingRole: entry.furnishingRole,
    })),
  };
}
