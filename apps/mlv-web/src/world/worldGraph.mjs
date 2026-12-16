/**
 * Authoritative V1 world graph.
 *
 * This module is deliberately plain JavaScript so the browser runtime and the
 * Node acceptance suite validate the exact same graph.  It contains authored
 * scene data only; React rendering and browser side effects live elsewhere.
 */

import { campusInteriorFor, GHANA_NUBUKE_STUDY } from './campusInteriors.mjs';
import { functionalWingActions, functionalWingCollisions, functionalWingProps, functionalWingWalkSurfaces, wingPortalPosition, WING_ARCHITECTURE_CLASS, WING_SPAWN } from './functionalWings.mjs';
import { galleryInteriorFor, galleryPortalPosition } from './galleryInteriors.mjs';
import { homeActionPosition, homeInteriorFor, homePortalPosition } from './homeInteriors.mjs';

export const CANONICAL_CAMPUS_SLUGS = Object.freeze([
  'gary',
  'ghana',
  'guyana',
  'geelong',
  'germany',
  'gaza',
  'graham-land',
]);

export const CAMPUS_SPECS = Object.freeze([
  {
    slug: 'gary',
    worldId: 'GARY',
    title: 'Gary',
    identity: 'civic technology and workforce learning campus',
    focus: 'civic resilience, apprenticeship, public dashboards, and device labs',
    accent: '#a16207',
    source: 'docs/campus/7GC_CAMPUS_SOURCE_REQUIREMENTS.md#waike-gary-upnow',
  },
  {
    slug: 'ghana',
    worldId: 'GHANA',
    title: 'Ghana',
    identity: 'shaded courtyard and learning pavilion',
    focus: 'repair, mentoring, community learning, and climate-responsive gathering',
    accent: '#b45309',
    source: 'docs/campus/7GC_CAMPUS_SOURCE_REQUIREMENTS.md#waike-ghana-upnow',
  },
  {
    slug: 'guyana',
    worldId: 'GUYANA',
    title: 'Guyana',
    identity: 'raised climate-resilience learning spine',
    focus: 'climate and GIS data, energy, logistics, and resilient hardware',
    accent: '#0e7490',
    source: 'docs/campus/7GC_CAMPUS_SOURCE_REQUIREMENTS.md#waike-guyana-upnow',
  },
  {
    slug: 'geelong',
    worldId: 'GEELONG',
    title: 'Geelong',
    identity: 'workshop and maker-yard campus',
    focus: 'design-build, robotics, clean energy, and health technology',
    accent: '#9a3412',
    source: 'docs/campus/7GC_CAMPUS_SOURCE_REQUIREMENTS.md#waike-geelong-upnow',
  },
  {
    slug: 'germany',
    worldId: 'GERMANY',
    title: 'Ruhr',
    identity: 'apprenticeship and Industry 4.0 learning hall',
    focus: 'industrial digital twins, standards, cyber, and logistics',
    accent: '#475569',
    source: 'docs/campus/7GC_CAMPUS_SOURCE_REQUIREMENTS.md#waike-germany-upnow',
  },
  {
    slug: 'gaza',
    worldId: 'GAZA',
    title: 'Gaza',
    identity: 'distributed recovery-learning network',
    focus: 'offline learning, repair, solar power, secure storage, and reconstruction documentation',
    accent: '#78716c',
    source: 'docs/campus/7GC_CAMPUS_SOURCE_REQUIREMENTS.md#waike-gaza-upnow',
    truthNote: 'Distributed proposal only; no permanent-campus claim and no precise or sensitive coordinates.',
  },
  {
    slug: 'graham-land',
    worldId: 'GRAHAM_LAND',
    title: 'Graham Land',
    identity: 'remote polar research-education twin',
    focus: 'climate data, GIS, sensors, NTN communications, cyber, and field safety',
    accent: '#64748b',
    source: 'docs/campus/7GC_CAMPUS_SOURCE_REQUIREMENTS.md#waike-graham-land-upnow',
    truthNote: 'Remote simulation and partner-reference surface; no WAIKE-owned or gunnchOS Antarctic facility claim.',
  },
]);

export const CAMPUS_ALIASES = Object.freeze({
  ruhr: 'germany',
  germany: 'germany',
});

export function canonicalCampusSlug(value) {
  const slug = String(value || '').trim().toLowerCase();
  if (slug === 'ruhr') return 'germany';
  return CANONICAL_CAMPUS_SLUGS.includes(slug) ? slug : null;
}

const CORE_SCENES = [
  { id: 'commons', worldId: 'COMMONS', kind: 'commons', title: '3k MLV Commons', identity: 'walkable neighborhood commons', accent: '#3f6212', description: 'A shared neighborhood with My Home, the Gallery Pavilion, and Campus Transit.' },
  { id: 'transit', worldId: 'TRANSIT', kind: 'transit', title: 'Campus Transit', identity: 'seven-destination travel hall', accent: '#0369a1', description: 'An accessible travel concourse for all seven campus planning twins.' },
  { id: 'home-yard', worldId: 'HOME', kind: 'home-yard', title: 'My Home — Yard', identity: 'private residence threshold', accent: '#4d7c0f', description: 'A porch, garden path, mailbox, and explicit private-home threshold.' },
  { id: 'home-living', worldId: 'HOME', kind: 'home-room', title: 'My Home — Living Room', identity: 'home orientation and shared living', accent: '#92400e', description: 'A warm front room connecting every functional Home space.' },
  { id: 'home-media', worldId: 'HOME', kind: 'home-room', title: 'My Home — Media Room', identity: 'rights-aware first-party media dock', accent: '#7c3aed', description: 'A private media dock for first-party experiences and user-owned media.' },
  { id: 'home-office', worldId: 'HOME', kind: 'home-room', title: 'My Home — Office / Workbench', identity: 'private work and file surface', accent: '#0f766e', description: 'A private-by-default workbench for files, drafts, and explicit sharing.' },
  { id: 'home-bedroom', worldId: 'HOME', kind: 'home-room', title: 'My Home — Bedroom', identity: 'rest and authenticated exit', accent: '#4338ca', description: 'A quiet private room with the real account logoff action.' },
  { id: 'gallery-lobby', worldId: 'GALLERY', kind: 'gallery-lobby', title: 'Gallery Pavilion — Lobby', identity: 'five-wing cultural and community gallery', accent: '#7c2d12', description: 'The orientation lobby for five distinct rights-aware gallery wings.' },
  { id: 'gallery-local', worldId: 'GALLERY', kind: 'gallery-wing', title: 'Gallery — Local Culture', identity: 'community-authored local culture', accent: '#b45309', description: 'Original and public-domain community stories; no scraped institution media.' },
  { id: 'gallery-institution', worldId: 'GALLERY', kind: 'gallery-wing', title: 'Gallery — Rotating Institution', identity: 'source-backed metadata rotation', accent: '#57534e', description: 'Metadata-only external references with affiliation_claim=false.' },
  { id: 'gallery-exchange', worldId: 'GALLERY', kind: 'gallery-wing', title: 'Gallery — 7GC Exchange', identity: 'explicit cross-campus showcase', accent: '#1d4ed8', description: 'Explicitly published work shared across the seven campus communities.' },
  { id: 'gallery-public', worldId: 'GALLERY', kind: 'gallery-wing', title: 'Gallery — Public Community', identity: 'confirmed public discovery', accent: '#ca8a04', description: 'Only assets whose owners explicitly confirmed public publishing.' },
  { id: 'gallery-mine', worldId: 'GALLERY', kind: 'gallery-wing', title: 'Gallery — My Gallery', identity: 'owner-private gallery workspace', accent: '#1e3a8a', description: 'Private working copies and drafts; publishing is always a separate confirmation.' },
];

const CAMPUS_SCENE_KINDS = Object.freeze(['arrival', 'lobby', 'learning', 'research', 'gallery', 'community', 'wing']);
const CAMPUS_ZONE_COPY = Object.freeze({
  arrival: ['Arrival / Exterior', 'truthful planning-twin threshold'],
  lobby: ['Civic Hall / Orientation', 'local context, provenance, and accessible wayfinding'],
  learning: ['Learning Studio', 'WAIKE source-of-record learning handoff'],
  research: ['Project / Research Lab', 'simulation and prototype research handoff'],
  gallery: ['Culture / Archive', 'source-backed local and partner-reference material'],
  community: ['Showcase / Community', 'explicitly public campus showcase and gathering'],
  wing: ['Functional rooms', 'separate brief-named rooms on a circulation spine; original planning geometry, not a surveyed building'],
});

const CAMPUS_SCENES = CAMPUS_SPECS.flatMap((campus) =>
  CAMPUS_SCENE_KINDS.map((sceneKind) => {
    const [zoneTitle, purpose] = CAMPUS_ZONE_COPY[sceneKind];
    return {
      id: `${campus.slug}-${sceneKind}`,
      worldId: campus.worldId,
      kind: `campus-${sceneKind}`,
      campusSlug: campus.slug,
      title: `${campus.title} — ${zoneTitle}`,
      identity: `${campus.identity}; ${purpose}`,
      accent: campus.accent,
      description: `${campus.focus}. ${campus.truthNote || 'Authored proposal/digital twin; not evidence of deployed physical infrastructure.'}`,
      source: campus.source,
    };
  }),
);

const SCENE_SPECS = [...CORE_SCENES, ...CAMPUS_SCENES];

const EDGES = [
  ['commons', 'home-yard', 'Enter My Home', 'Return to Commons'],
  ['commons', 'gallery-lobby', 'Enter Gallery Pavilion', 'Return to Commons'],
  ['commons', 'transit', 'Enter Campus Transit', 'Return to Commons'],
  ['home-yard', 'gallery-lobby', 'Enter Gallery', 'Return to Home'],
  ['home-yard', 'transit', 'Enter Campus', 'Return to Home'],
  ['gallery-lobby', 'transit', 'Enter Campus', 'Return to Gallery'],
  ['home-yard', 'home-living', 'Enter the Living Room', 'Step into the Yard'],
  ['home-living', 'home-media', 'Enter Media Room', 'Return to Living Room'],
  ['home-living', 'home-office', 'Enter Office / Workbench', 'Return to Living Room'],
  ['home-living', 'home-bedroom', 'Enter Bedroom', 'Return to Living Room'],
  ['gallery-lobby', 'gallery-local', 'Enter Local Culture', 'Return to Gallery Lobby'],
  ['gallery-lobby', 'gallery-institution', 'Enter Rotating Institution', 'Return to Gallery Lobby'],
  ['gallery-lobby', 'gallery-exchange', 'Enter 7GC Exchange', 'Return to Gallery Lobby'],
  ['gallery-lobby', 'gallery-public', 'Enter Public Community', 'Return to Gallery Lobby'],
  ['gallery-lobby', 'gallery-mine', 'Enter My Gallery', 'Return to Gallery Lobby'],
  ...CAMPUS_SPECS.flatMap((campus) => {
    const arrival = `${campus.slug}-arrival`;
    const lobby = `${campus.slug}-lobby`;
    return [
      ['transit', arrival, `Travel to ${campus.title}`, 'Return to Campus Transit'],
      [arrival, lobby, `Enter ${campus.title} orientation`, 'Return to arrival'],
      [lobby, `${campus.slug}-learning`, 'Enter Learning Studio', 'Return to orientation'],
      [lobby, `${campus.slug}-research`, 'Enter Research Lab', 'Return to orientation'],
      [lobby, `${campus.slug}-gallery`, 'Enter Culture / Archive', 'Return to orientation'],
      [lobby, `${campus.slug}-community`, 'Enter Community Showcase', 'Return to orientation'],
      [lobby, `${campus.slug}-wing`, 'Enter functional rooms', 'Return to orientation'],
    ];
  }),
];

function safeId(value) {
  return value.replace(/[^a-z0-9-]/gi, '-').toLowerCase();
}

function portalPosition(index, count, outdoor) {
  // Outdoor landmarks occupy the far side of the approach. Doors sit on the
  // walkable near side, clear of the canopy, so proximity can reach them.
  const columns = outdoor
    ? [-2.4, -1.2, 0, 1.2, 2.4, 3.6, 4.8]
    : [-4.2, -2.8, -1.4, 0, 1.4, 2.8, 4.2];
  const baseZ = outdoor ? 0.35 : -3.7;
  const rowStep = outdoor ? 1.15 : 1.3;
  if (count <= columns.length) {
    return [columns[index + Math.floor((columns.length - count) / 2)], 0, baseZ];
  }
  const row = Math.floor(index / columns.length);
  return [columns[index % columns.length], 0, baseZ + row * rowStep];
}

function portalRecord(sceneId, edge, index, count, outdoor) {
  const [from, to, forward, reverse] = edge;
  const outbound = from === sceneId;
  const target = outbound ? to : from;
  return {
    id: `portal-${safeId(sceneId)}-to-${safeId(target)}`,
    from: sceneId,
    to: target,
    reciprocalId: `portal-${safeId(target)}-to-${safeId(sceneId)}`,
    label: outbound ? forward : reverse,
    position: wingPortalPosition(sceneId, target)
      ?? galleryPortalPosition(sceneId, target)
      ?? homePortalPosition(sceneId, target)
      ?? portalPosition(index, count, outdoor),
    accessPolicy: sceneId.startsWith('home-') ? 'PRIVATE' : 'PUBLIC',
    worldReturnAnchor: `${sceneId}:${target}`,
  };
}

function portalsFor(sceneId) {
  const spec = SCENE_SPECS.find((scene) => scene.id === sceneId);
  const outdoor = ['commons', 'transit', 'home-yard', 'campus-arrival'].includes(spec?.kind);
  const related = EDGES.filter(([from, to]) => from === sceneId || to === sceneId);
  const wingEdge = (edge) => String(edge[0]).endsWith('-wing') || String(edge[1]).endsWith('-wing');
  const stable = related.filter((edge) => !wingEdge(edge));
  const wings = related.filter(wingEdge);
  return [
    ...stable.map((edge, index) => portalRecord(sceneId, edge, index, stable.length, outdoor)),
    ...wings.map((edge) => portalRecord(sceneId, edge, 0, 1, outdoor)),
  ];
}

function homeYardProps(spec) {
  return [
    { id: 'home-yard-ground', kind: 'ground', position: [0, -0.08, 0], size: [18, 0.16, 18], color: '#3d6b3a', roughness: 1 },
    { id: 'home-yard-path', kind: 'ground', position: [0, 0.03, 2.15], size: [1.55, 0.05, 6.4], color: '#d6d3d1', roughness: 0.95 },
    { id: 'home-yard-house', kind: 'landmark', position: [0, 1.28, -2.05], size: [4.4, 2.55, 2.3], color: '#d7c4a8', roughness: 0.84 },
    { id: 'home-yard-roof', kind: 'canopy', shape: 'gable', position: [0, 3.05, -2.05], size: [3.3, 1.05, 3.3], color: '#6b3f24', rotationY: Math.PI / 4, roughness: 0.72 },
    { id: 'home-yard-porch', kind: 'canopy', position: [0, 2.35, -0.55], size: [3.3, 0.1, 1.2], color: '#8a5a32', roughness: 0.75 },
    { id: 'home-yard-porch-post-l', kind: 'column', position: [-1.4, 1.15, -0.12], size: [0.14, 2.3, 0.14], color: '#5c4033' },
    { id: 'home-yard-porch-post-r', kind: 'column', position: [1.4, 1.15, -0.12], size: [0.14, 2.3, 0.14], color: '#5c4033' },
    { id: 'home-yard-door', kind: 'fixture', position: [0, 1.05, -0.88], size: [0.86, 2.05, 0.08], color: '#6b2d1a', label: 'Living room door' },
    { id: 'home-yard-window-l', kind: 'window', position: [-1.35, 1.55, -0.9], size: [0.8, 0.85, 0.06], color: '#9fd6d2' },
    { id: 'home-yard-window-r', kind: 'window', position: [1.35, 1.55, -0.9], size: [0.8, 0.85, 0.06], color: '#9fd6d2' },
    { id: 'home-yard-sill', kind: 'fixture', position: [0, 0.22, -0.7], size: [2.2, 0.12, 0.35], color: '#c4b5a0' },
    { id: 'home-yard-mailbox', kind: 'fixture', position: [3.2, 0.65, 1.85], size: [0.36, 1.15, 0.32], color: '#1e3a5f', label: 'Mailbox' },
    { id: 'home-yard-sign', kind: 'wayfinding', position: [-3.5, 1.15, 1.7], size: [1.2, 0.55, 0.08], color: '#f8fafc', emissive: spec.accent, label: 'My Home' },
    { id: 'home-yard-plant-a', kind: 'planting', shape: 'cylinder', position: [-3.15, 0.5, -0.2], size: [0.7, 1.05, 0.7], color: '#166534' },
    { id: 'home-yard-plant-b', kind: 'planting', shape: 'cylinder', position: [3.35, 0.75, -1.4], size: [0.95, 1.5, 0.95], color: '#14532d' },
    { id: 'home-yard-hedge', kind: 'planting', position: [6.2, 0.4, 1.2], size: [0.45, 0.8, 5.5], color: '#1f6b3a' },
  ];
}

function authoredProps(spec) {
  if (spec.kind === 'campus-wing') return functionalWingProps(spec);
  const outdoor = ['commons', 'transit', 'home-yard', 'campus-arrival'].includes(spec.kind);
  const slugSeed = [...spec.id].reduce((total, char) => total + char.charCodeAt(0), 0);
  const offset = ((slugSeed % 5) - 2) * 0.35;
  if (spec.id === 'home-yard') return homeYardProps(spec);
  if (outdoor) {
    return [
      { id: `${spec.id}-ground`, kind: 'ground', position: [0, -0.08, 0], size: [18, 0.16, 18], color: spec.kind === 'transit' ? '#334155' : '#4d7c0f', roughness: 1 },
      { id: `${spec.id}-landmark`, kind: 'landmark', position: [offset, 1.5, -2], size: [4.5, 3, 2.2], color: spec.accent, roughness: 0.72 },
      { id: `${spec.id}-canopy`, kind: 'canopy', position: [-4.8, 2.2, 1], size: [3.2, 0.22, 4], color: '#d6d3d1', roughness: 0.8 },
      { id: `${spec.id}-sign`, kind: 'wayfinding', position: [4.5, 1.25, 2.2], size: [2.5, 1.4, 0.18], color: '#f8fafc', emissive: spec.accent },
      { id: `${spec.id}-plant-a`, kind: 'planting', shape: 'cylinder', position: [-6, 0.7, -4], size: [1.1, 1.4, 1.1], color: '#166534' },
      { id: `${spec.id}-plant-b`, kind: 'planting', shape: 'cylinder', position: [6, 0.7, -4], size: [1.1, 1.4, 1.1], color: '#166534' },
    ];
  }
  const interior = interiorFor(spec);
  const campusRoom = typeof spec.kind === 'string' && spec.kind.startsWith('campus-');
  const props = [
    { id: `${spec.id}-floor`, kind: 'ground', position: [0, -0.08, 0], size: [12, 0.16, 12], color: interior?.floor || '#57534e', roughness: 0.92 },
    { id: `${spec.id}-back-wall`, kind: 'wall', position: [0, 1.6, -5.6], size: [12, 3.2, 0.24], color: spec.accent, roughness: 0.85 },
    { id: `${spec.id}-left-wall`, kind: 'wall', position: [-5.9, 1.6, 0], size: [0.24, 3.2, 11.4], color: interior?.wall || '#a8a29e', roughness: 0.9 },
    { id: `${spec.id}-right-wall`, kind: 'wall', position: [5.9, 1.6, 0], size: [0.24, 3.2, 11.4], color: interior?.wall || '#a8a29e', roughness: 0.9 },
    { id: `${spec.id}-feature`, kind: spec.kind === 'gallery-wing' ? 'art' : 'furniture', position: [offset, 0.75, -1.3], size: [3.4, 1.5, 1], color: spec.accent, roughness: 0.55 },
    { id: `${spec.id}-console`, kind: 'fixture', position: [3.7, 0.8, -3.7], size: [1.4, 1.6, 0.7], color: '#0f172a', emissive: spec.accent },
    { id: `${spec.id}-sign`, kind: 'wayfinding', position: [-3.7, 1.35, -5.4], size: [2.4, 0.8, 0.08], color: '#f8fafc', emissive: spec.accent },
  ];
  if (!interior) return props;
  const furnished = campusRoom
    ? props.filter(({ id }) => id !== `${spec.id}-feature` && id !== `${spec.id}-console`)
    : props;
  return [
    ...furnished,
    ...(spec.id === 'ghana-gallery' ? [GHANA_NUBUKE_STUDY.desk, ...GHANA_NUBUKE_STUDY.model] : []),
    ...interior.shell.map((item) => ({
      id: `${spec.id}-shell-${item.id}`, kind: item.kind, position: item.position, size: item.size,
      color: item.color, trace: item.trace, ...(item.kind === 'window' ? { opacity: 0.5 } : {}),
    })),
    ...interior.fixtures.map((item, index) => ({
      id: `${spec.id}-program-${index}`, kind: 'furniture', position: item.position, size: item.size,
      color: item.color, roughness: 0.7, label: item.label, trace: item.trace,
    })),
    ...(spec.kind === 'campus-lobby' ? [{
      id: `${spec.id}-wing-door-sign`, kind: 'wayfinding', position: [0, 1.7, 2.55], size: [1.5, 0.36, 0.06],
      color: '#f8fafc', emissive: spec.accent, label: 'Functional rooms',
    }] : []),
  ];
}

function interiorFor(spec) {
  if (!spec.campusSlug || spec.kind === 'campus-arrival') return null;
  return campusInteriorFor(spec.campusSlug, spec.kind.replace(/^campus-/, ''));
}

function fixtureCollision(sceneId, item, index) {
  const [x, , z] = item.position;
  const [w, h, d] = item.size;
  return { id: `${sceneId}-program-${index}-collision`, min: [x - w / 2, 0, z - d / 2], max: [x + w / 2, h, z + d / 2] };
}

function collisionsFor(spec) {
  if (spec.kind === 'campus-wing') return functionalWingCollisions(spec);
  if (spec.id === 'home-yard') {
    return [
      { id: 'home-yard-house-collision', min: [-2.2, 0, -3.2], max: [2.2, 2.7, -0.9] },
      { id: 'home-yard-mailbox-collision', min: [3.02, 0, 1.69], max: [3.38, 1.23, 2.01] },
    ];
  }
  if (['commons', 'transit', 'home-yard', 'campus-arrival'].includes(spec.kind)) {
    return [
      { id: `${spec.id}-landmark-collision`, min: [-2.3, 0, -3.2], max: [2.3, 3.2, -0.8] },
      { id: `${spec.id}-canopy-collision`, min: [-6.5, 0, -1], max: [-3.2, 2.5, 3] },
    ];
  }
  return [
    { id: `${spec.id}-back-collision`, min: [-6, 0, -5.8], max: [6, 3.2, -5.4] },
    { id: `${spec.id}-left-collision`, min: [-6.1, 0, -5.8], max: [-5.7, 3.2, 5.8] },
    { id: `${spec.id}-right-collision`, min: [5.7, 0, -5.8], max: [6.1, 3.2, 5.8] },
    ...(interiorFor(spec)?.fixtures || []).map((item, index) => fixtureCollision(spec.id, item, index)),
    ...(spec.id === 'ghana-gallery' ? [{
      id: GHANA_NUBUKE_STUDY.desk.id + '-collision',
      min: GHANA_NUBUKE_STUDY.desk.position.map((value, axis) => value - GHANA_NUBUKE_STUDY.desk.size[axis] / 2),
      max: GHANA_NUBUKE_STUDY.desk.position.map((value, axis) => value + GHANA_NUBUKE_STUDY.desk.size[axis] / 2),
    }] : []),
    ...(spec.id === 'gary-learning' ? interiorFor(spec).shell.filter(({ kind }) => kind === 'column' || kind === 'wall')
      .map(({ id, position, size }) => ({
        id: `${spec.id}-shell-${id}-collision`,
        min: position.map((value, axis) => value - size[axis] / 2),
        max: position.map((value, axis) => value + size[axis] / 2),
      })) : []),
  ];
}

function sceneActions(spec, galleryPosition = [0, 0, -1.3]) {
  const actions = [];
  if (spec.id === 'home-media') {
    actions.push({
      id: 'home-media-first-party-dock', verb: 'LAUNCH', capability: 'APP_LAUNCH',
      destination: 'com.gunnchos.animeaggressors', accessPolicy: 'PRIVATE',
      worldReturnAnchor: 'HOME_MEDIA_DOCK', loadingPolicy: 'EXTERNAL_APP',
      accessibilityAlternative: 'Launch Anime Aggressors and preserve this Media Room return point',
      position: homeActionPosition(spec.id, 'home-media-first-party-dock'), label: 'First-party media dock',
    }, {
      id: 'home-media-private-shelf', verb: 'OPEN', capability: 'PRIVATE_FILE',
      destination: 'home-private-media', accessPolicy: 'PRIVATE',
      worldReturnAnchor: 'HOME_MEDIA_PRIVATE_SHELF', loadingPolicy: 'PANEL',
      accessibilityAlternative: 'Browse your private photos, music, and video',
      position: homeActionPosition(spec.id, 'home-media-private-shelf'), label: 'Private media console',
    });
  }
  if (spec.id === 'home-office') {
    actions.push({
      id: 'home-private-workbench', verb: 'OPEN', capability: 'PRIVATE_FILE',
      destination: 'home-private-workspace', accessPolicy: 'PRIVATE',
      worldReturnAnchor: 'HOME_OFFICE_WORKBENCH', loadingPolicy: 'PANEL',
      accessibilityAlternative: 'Open the owner-private file workspace',
      position: homeActionPosition(spec.id, 'home-private-workbench'), label: 'Private file workbench',
    });
  }
  if (spec.id === 'home-bedroom') {
    actions.push({
      id: 'home-bedroom-logoff', verb: 'LOG OFF', capability: 'LOGOFF',
      accessPolicy: 'PRIVATE', worldReturnAnchor: 'HOME_BEDROOM_EXIT', loadingPolicy: 'INLINE',
      accessibilityAlternative: 'Sign out of the authenticated MLV session',
      position: homeActionPosition(spec.id, 'home-bedroom-logoff'), label: 'Log off',
    });
  }
  if (spec.id === 'gallery-local' || spec.id === 'gallery-institution') {
    actions.push({
      id: `${spec.id}-collection`, verb: 'OPEN', capability: 'GALLERY_EXHIBIT',
      destination: '#wing-' + (spec.id === 'gallery-local' ? 'local' : 'rotating'), accessPolicy: 'PUBLIC',
      worldReturnAnchor: spec.id.toUpperCase().replace(/-/g, '_'), loadingPolicy: 'PANEL',
      accessibilityAlternative: `Open the ${spec.title} source-backed exhibit panel`,
      position: galleryPosition, label: spec.title,
    });
  }
  if (spec.id === 'gallery-exchange' || spec.id === 'gallery-public') {
    actions.push({
      id: `${spec.id}-published`, verb: 'OPEN', capability: 'PUBLIC_FILE',
      destination: spec.id, accessPolicy: 'PUBLIC', worldReturnAnchor: spec.id.toUpperCase().replace(/-/g, '_'),
      loadingPolicy: 'PANEL', accessibilityAlternative: 'Open explicitly published public gallery assets',
      position: galleryPosition, label: spec.title,
    });
  }
  if (spec.id === 'gallery-mine') {
    actions.push({
      id: 'gallery-mine-private', verb: 'OPEN', capability: 'PRIVATE_FILE',
      destination: 'my-gallery', accessPolicy: 'PRIVATE', worldReturnAnchor: 'GALLERY_MINE',
      loadingPolicy: 'PANEL', accessibilityAlternative: 'Open private My Gallery files',
      position: galleryPosition, label: 'My private gallery',
    });
  }
  if (spec.kind === 'campus-learning') {
    actions.push({
      id: `${spec.campusSlug}-waike`, verb: 'CONTINUE LEARNING', capability: 'WAIKE_LEARNER',
      destination: `waike://courses?campus=${encodeURIComponent(spec.campusSlug)}`, accessPolicy: 'AUTHENTICATED',
      worldReturnAnchor: `${spec.campusSlug.toUpperCase()}_LEARNING`, loadingPolicy: 'EXTERNAL_APP',
      accessibilityAlternative: `Open the WAIKE source-of-record course surface for ${spec.title.split(' — ')[0]}`,
      position: spec.id === 'gary-learning' ? [-2.65, 0, -0.65] : [0, 0, -1.3], label: 'WAIKE learning console',
    });
  }
  if (spec.id === 'gary-learning') {
    actions.push({
      id: 'gary-waike-digital-confidence', verb: 'OPEN COURSE', capability: 'WAIKE_LEARNER',
      destination: 'waike://courses?campus=gary&track=DIGITAL_CONFIDENCE', accessPolicy: 'AUTHENTICATED',
      worldReturnAnchor: 'GARY_DIGITAL_CONFIDENCE', loadingPolicy: 'EXTERNAL_APP',
      accessibilityAlternative: 'Open Digital Confidence for an enrolled WAIKE account',
      position: [2.65, 0, -0.75], label: 'Digital Confidence study desk',
    });
  }
  if (spec.kind === 'campus-research') {
    actions.push(
      {
        id: `${spec.campusSlug}-research`, verb: 'OPEN RESEARCH', capability: 'RESEARCH_HANDOFF',
        destination: `research://project/7gc-${spec.campusSlug}-digital-twin`, accessPolicy: 'PUBLIC',
        worldReturnAnchor: `${spec.campusSlug.toUpperCase()}_RESEARCH`, loadingPolicy: 'EXTERNAL_APP',
        accessibilityAlternative: `Open the research portal prototype record for ${spec.title.split(' — ')[0]}`,
        position: [-1.2, 0, -1.3], label: 'Research project console',
      },
      {
        id: `${spec.campusSlug}-network-twin`, verb: 'INSPECT SIMULATION', capability: 'NETWORK_TWIN',
        destination: `#/mlv/campus/${spec.campusSlug}/network-twin`, accessPolicy: 'AUTHENTICATED',
        worldReturnAnchor: `${spec.campusSlug.toUpperCase()}_RESEARCH`, loadingPolicy: 'PANEL',
        accessibilityAlternative: 'Open the labeled planning simulation and Network Twin surface',
        position: [1.2, 0, -1.3], label: 'Network Twin simulation',
      },
    );
  }
  const interior = interiorFor(spec);
  if (interior?.fixtures.length) {
    const campusTitle = spec.title.split(' — ')[0];
    const programList = interior.fixtures.map((item) => item.label).join('; ');
    actions.push({
      id: `${spec.id}-program-brief`, verb: 'INSPECT', capability: 'PROGRAM_BRIEF',
      destination: `${spec.campusSlug}.architecture.json`, accessPolicy: 'PUBLIC',
      worldReturnAnchor: `${spec.id.toUpperCase().replace(/-/g, '_')}_PROGRAM`, loadingPolicy: 'INLINE',
      accessibilityAlternative: `${campusTitle} room program (authored planning twin, not a measured plan): ${programList}`,
      position: spec.id === 'gary-learning' ? [1.4, 0, -2.75] : [-3.2, 0, 0.4], label: 'Room program',
    });
  }
  if (spec.id === 'ghana-gallery') {
    actions.push({
      id: 'ghana-nubuke-study', verb: 'INSPECT', capability: 'GALLERY_EXHIBIT',
      destination: '#' + GHANA_NUBUKE_STUDY.target, accessPolicy: 'PUBLIC',
      worldReturnAnchor: 'GHANA_GALLERY_NUBUKE_STUDY', loadingPolicy: 'PANEL',
      accessibilityAlternative: 'Read the Nubuke Foundation source evidence and qualitative garden and gallery model',
      position: GHANA_NUBUKE_STUDY.position, label: 'Nubuke heritage study',
    });
  }
  if (spec.kind === 'campus-gallery' || spec.kind === 'campus-community') {
    actions.push({
      id: `${spec.id}-public-surface`, verb: 'OPEN', capability: 'GALLERY_EXHIBIT',
      destination: spec.kind === 'campus-gallery' ? '#wing-local' : '#wing-exchange', accessPolicy: 'PUBLIC',
      worldReturnAnchor: spec.id.toUpperCase().replace(/-/g, '_'), loadingPolicy: 'PANEL',
      accessibilityAlternative: 'Open the source-backed public culture or community showcase surface',
      position: [0, 0, -1.3], label: spec.title,
    });
  }
  return actions;
}

function truthFor(spec) {
  const gaza = spec.campusSlug === 'gaza';
  const graham = spec.campusSlug === 'graham-land';
  return {
    affiliationClaim: false,
    coordinates: null,
    authoredPlanningTwin: true,
    stylizedNotSurveyed: true,
    ...(gaza ? { suppressSensitiveCoordinates: true, noPermanentCampusClaim: true } : {}),
    ...(graham ? { noWaikeOwnedStationClaim: true, externalReferencesRemainExternal: true } : {}),
    note: spec.description,
  };
}

function buildScene(spec) {
  const portals = portalsFor(spec.id);
  const gallery = galleryInteriorFor(spec.id, portals);
  const authoredInterior = gallery ?? homeInteriorFor(spec.id, portals);
  const portalActions = portals.map((portal) => ({
    id: portal.id,
    verb: portal.label.toLowerCase().startsWith('return') ? 'RETURN' : 'ENTER',
    capability: 'ROOM_TRANSITION',
    destination: portal.to,
    targetScene: portal.to,
    accessPolicy: portal.accessPolicy,
    worldReturnAnchor: portal.worldReturnAnchor,
    loadingPolicy: 'INLINE',
    accessibilityAlternative: portal.label,
    position: portal.position,
    label: portal.label,
  }));
  return {
    id: spec.worldId,
    sceneId: spec.id,
    sceneKind: spec.kind,
    title: spec.title,
    identity: spec.identity,
    spawn: authoredInterior?.spawn ?? (spec.kind === 'campus-wing' ? [...WING_SPAWN] : spec.id === 'gary-learning' ? [0, 0, 3.2] : [0, 0, 5]),
    props: authoredInterior?.props ?? authoredProps(spec),
    collisions: authoredInterior?.collisions ?? collisionsFor(spec),
    interactables: [...portalActions, ...sceneActions(spec, gallery?.actionPosition), ...(spec.kind === 'campus-wing' ? functionalWingActions(spec) : [])],
    portals,
    rooms: portals.map((portal) => portal.to),
    truth: truthFor(spec),
    ...(spec.kind === 'campus-wing' ? { spatialClass: WING_ARCHITECTURE_CLASS, measuredReconstruction: false, walkSurfaces: functionalWingWalkSurfaces(spec) } : {}),
    ...(spec.campusSlug ? { campusSlug: spec.campusSlug } : {}),
    provenance: [
      spec.source || 'docs/architecture/WORLD_WORKSPACE_ARCHITECTURE.md',
      ...(spec.id === 'ghana-gallery' ? [GHANA_NUBUKE_STUDY.source] : []),
    ],
  };
}

export const WORLD_GRAPH = Object.freeze(Object.fromEntries(
  SCENE_SPECS.map((spec) => [spec.id, buildScene(spec)]),
));

export const WORLD_ENTRY_SCENES = Object.freeze({
  COMMONS: 'commons',
  HOME: 'home-yard',
  TRANSIT: 'transit',
  GALLERY: 'gallery-lobby',
  GARY: 'gary-arrival',
  GHANA: 'ghana-arrival',
  GUYANA: 'guyana-arrival',
  GEELONG: 'geelong-arrival',
  GERMANY: 'germany-arrival',
  GAZA: 'gaza-arrival',
  GRAHAM_LAND: 'graham-land-arrival',
});

export const V1_REQUIRED_SCENE_IDS = Object.freeze(SCENE_SPECS.map((scene) => scene.id));

export function reachableSceneIds(start = 'commons', graph = WORLD_GRAPH) {
  if (!graph[start]) return [];
  const visited = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const current = queue.shift();
    for (const portal of graph[current].portals || []) {
      if (!visited.has(portal.to) && graph[portal.to]) {
        visited.add(portal.to);
        queue.push(portal.to);
      }
    }
  }
  return [...visited];
}

export function validateWorldGraph(graph = WORLD_GRAPH) {
  const errors = [];
  const sceneIds = Object.keys(graph);
  const required = new Set(V1_REQUIRED_SCENE_IDS);
  for (const id of required) {
    if (!graph[id]) errors.push(`missing required scene: ${id}`);
  }
  for (const id of sceneIds) {
    const scene = graph[id];
    if (scene.sceneId !== id) errors.push(`scene key/id mismatch: ${id}`);
    if (!scene.props?.length) errors.push(`scene has no authored props: ${id}`);
    if (!scene.collisions?.length) errors.push(`scene has no collision: ${id}`);
    if (!scene.interactables?.length) errors.push(`scene has no interaction: ${id}`);
    if (scene.truth?.affiliationClaim !== false) errors.push(`affiliation must remain false: ${id}`);
    if (scene.truth?.coordinates !== null) errors.push(`coordinates must remain unset: ${id}`);
    const ids = new Set();
    for (const item of scene.interactables || []) {
      if (ids.has(item.id)) errors.push(`duplicate interaction id in ${id}: ${item.id}`);
      ids.add(item.id);
      if (item.targetScene && !graph[item.targetScene]) errors.push(`dead interaction target: ${id} -> ${item.targetScene}`);
    }
    for (const portal of scene.portals || []) {
      if (!graph[portal.to]) {
        errors.push(`dead portal target: ${id} -> ${portal.to}`);
        continue;
      }
      const reverse = graph[portal.to].portals?.find((candidate) => candidate.id === portal.reciprocalId);
      if (!reverse || reverse.to !== id || reverse.reciprocalId !== portal.id) {
        errors.push(`non-reciprocal portal: ${portal.id}`);
      }
    }
  }
  const reachable = new Set(reachableSceneIds('commons', graph));
  for (const id of required) {
    if (!reachable.has(id)) errors.push(`unreachable from commons: ${id}`);
  }
  for (const campus of CAMPUS_SPECS) {
    for (const kind of CAMPUS_SCENE_KINDS) {
      if (!graph[`${campus.slug}-${kind}`]) errors.push(`campus zone missing: ${campus.slug}-${kind}`);
    }
  }
  if (canonicalCampusSlug('ruhr') !== 'germany') errors.push('Ruhr alias does not resolve to Germany');
  if (graph['gaza-arrival']?.truth?.suppressSensitiveCoordinates !== true) errors.push('Gaza coordinate suppression missing');
  if (graph['graham-land-arrival']?.truth?.noWaikeOwnedStationClaim !== true) errors.push('Graham Land ownership truth missing');
  for (const scene of Object.values(graph)) {
    if ('visualGoldSlice' in scene || 'structuralComplete' in scene) errors.push(`obsolete completion proxy present: ${scene.sceneId}`);
  }
  return { ok: errors.length === 0, errors, sceneCount: sceneIds.length, reachableCount: reachable.size };
}

export function assertWorldGraph(graph = WORLD_GRAPH) {
  const result = validateWorldGraph(graph);
  if (!result.ok) throw new Error(`Invalid V1 world graph:\n${result.errors.join('\n')}`);
  return result;
}

