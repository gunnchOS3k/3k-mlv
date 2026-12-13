/**
 * Home, Campus, and Gallery routes for the existing MLV worlds.
 * Beginner place lists and direct hash/keyboard paths share one model.
 * This does not replace the capsule avatar or invent a finished museum.
 */

import {
  createCatalogBackedEquipConsumer,
  wardrobeCatalogFromRecords,
} from '../../../../packages/shared/src/wardrobe/catalogBackedEquipConsumer.js';

export const VICINITY_NAV_ID = 'mlv.home_campus_gallery_nav';

export const PRIVATE_HOME_WARDROBE_ITEM = Object.freeze({
  id: 'item:mlv:private_home_note@v1',
  kind: 'note',
  cosmetic_equip: false,
  gameplay_entitlement: false,
  grants_racing_advantage: false,
  grants_scoring_advantage: false,
});

const CAMPUS_SLUGS = Object.freeze([
  'gary',
  'ghana',
  'guyana',
  'geelong',
  'germany',
  'gaza',
  'graham-land',
]);

const CAMPUS_ZONES = Object.freeze([
  ['arrival', 'Arrival'],
  ['lobby', 'Orientation'],
  ['learning', 'Learning studio'],
  ['research', 'Research lab'],
  ['gallery', 'Culture archive'],
  ['community', 'Community'],
]);

const HOME_PLACES = Object.freeze([
  ['home-yard', 'Yard'],
  ['home-living', 'Living room'],
  ['home-media', 'Media'],
  ['home-office', 'Office'],
  ['home-bedroom', 'Bedroom'],
]);

const GALLERY_PLACES = Object.freeze([
  ['gallery-lobby', 'Lobby'],
  ['gallery-local', 'Local Culture'],
  ['gallery-institution', 'Rotating Institution'],
  ['gallery-exchange', '7GC Exchange'],
  ['gallery-public', 'Public Community'],
  ['gallery-mine', 'My Gallery'],
]);

export const VICINITY_DESTINATIONS = Object.freeze([
  {
    id: 'home',
    label: 'Home',
    shortcut: 'h',
    entryScene: 'home-yard',
    directHash: '#/mlv/home',
    sceneHash: '#/mlv/scene/home-yard',
    beginner: 'Personal workspace for private creations, media, friends, and approved sharing.',
  },
  {
    id: 'campus',
    label: 'Campus',
    shortcut: 'c',
    entryScene: 'transit',
    directHash: '#/mlv/campus/gary',
    sceneHash: '#/mlv/scene/transit',
    beginner: 'WAIKE campuses. The travel hall leads to each campus, and the console opens from here.',
  },
  {
    id: 'gallery',
    label: 'Gallery',
    shortcut: 'g',
    entryScene: 'gallery-lobby',
    directHash: '#/mlv/gallery',
    sceneHash: '#/mlv/scene/gallery-lobby',
    beginner: 'Cultural stops tied to existing sources. A stop without a source stays not sourced.',
  },
]);

export const UNAVAILABLE_PLACES = Object.freeze([
  {
    id: 'wardrobe',
    destination: 'home',
    label: 'Wardrobe',
    reason: 'Wardrobe is not available. The capsule avatar stays. This is not a finished wardrobe or a finished character.',
  },
  {
    id: 'finished-museum',
    destination: 'gallery',
    label: 'Finished museum',
    reason: 'A finished museum is not available. Stops with a source stay linked to that source. Stops without a source stay labeled not sourced.',
  },
]);

/**
 * @param {string} sceneId
 * @param {string} label
 * @param {{ source_label?: string | null }} [extra]
 * @returns {{ id: string, label: string, sceneId: string, available: boolean, hash: string, source_label?: string | null }}
 */
function place(sceneId, label, extra = {}) {
  return {
    id: sceneId,
    label,
    sceneId,
    available: true,
    hash: `#/mlv/scene/${sceneId}`,
    ...extra,
  };
}

export function destinationById(id) {
  return VICINITY_DESTINATIONS.find((destination) => destination.id === id) || null;
}

export function destinationForShortcut(key) {
  const shortcut = String(key || '').toLowerCase();
  return VICINITY_DESTINATIONS.find((destination) => destination.shortcut === shortcut) || null;
}

export function campusSlugFromScene(sceneId) {
  const match = /^(gary|ghana|guyana|geelong|germany|gaza|graham-land)-(arrival|lobby|learning|research|gallery|community)$/.exec(String(sceneId || ''));
  return match ? match[1] : null;
}

export function destinationIdForScene(sceneId) {
  const id = String(sceneId || '');
  if (id.startsWith('home-')) return 'home';
  if (id.startsWith('gallery-')) return 'gallery';
  if (id === 'transit' || campusSlugFromScene(id)) return 'campus';
  return null;
}

export function beginnerPlaces(sceneId) {
  const destination = destinationIdForScene(sceneId);
  if (destination === 'home') {
    return HOME_PLACES.map(([id, label]) => place(id, label));
  }
  if (destination === 'gallery') {
    return GALLERY_PLACES.map(([id, label]) => place(id, label, {
      source_label: id === 'gallery-institution' ? null : 'not sourced',
    }));
  }
  if (destination === 'campus') {
    const slug = campusSlugFromScene(sceneId);
    if (!slug) {
      return CAMPUS_SLUGS.map((campus) => place(`${campus}-arrival`, campus));
    }
    return CAMPUS_ZONES.map(([zone, label]) => place(`${slug}-${zone}`, label));
  }
  return VICINITY_DESTINATIONS.map((destinationRow) => place(destinationRow.entryScene, destinationRow.label));
}

export function unavailablePlaces(sceneId) {
  const destination = destinationIdForScene(sceneId);
  return UNAVAILABLE_PLACES.filter((item) => item.destination === destination);
}

export function waikeConsoleHash(campusSlug = 'gary', surface = 'courses') {
  const campus = CAMPUS_SLUGS.includes(campusSlug) ? campusSlug : 'gary';
  const allowed = new Set(['courses', 'assignments', 'study', 'calendar']);
  const target = allowed.has(surface) ? surface : 'courses';
  return `#/mlv/academic/${target}?campus=${encodeURIComponent(campus)}`;
}

export function visitHomeHash(homeOwnerId) {
  return `#/mlv/scene/home-yard?homeOwner=${encodeURIComponent(homeOwnerId)}`;
}

export function sceneHash(sceneId, currentHash = '') {
  const id = String(sceneId || '');
  const base = `#/mlv/scene/${encodeURIComponent(id)}`;
  const owner = readHomeOwnerId(currentHash);
  if (owner && id.startsWith('home-')) return `${base}?homeOwner=${encodeURIComponent(owner)}`;
  return base;
}

export function campusSlugFromHash(hash) {
  const raw = String(hash || '');
  const queryAt = raw.indexOf('?');
  if (queryAt < 0) return null;
  const campus = new URLSearchParams(raw.slice(queryAt + 1)).get('campus');
  return CAMPUS_SLUGS.includes(campus) ? campus : null;
}

/**
 * Academic hashes open the same campus world as the in-world WAIKE console.
 * A saved return zone for that campus wins; otherwise the learning studio.
 */
/** @param {string} hash @param {string | null} [returnZone] */
export function sceneIdForAcademicHash(hash, returnZone = null) {
  const campus = campusSlugFromHash(hash) || 'gary';
  if (typeof returnZone === 'string' && returnZone.startsWith(`${campus}-`)) return returnZone;
  return `${campus}-learning`;
}

export function readHomeOwnerId(hash) {
  const raw = String(hash || '');
  const queryAt = raw.indexOf('?');
  if (queryAt < 0) return null;
  const params = new URLSearchParams(raw.slice(queryAt + 1));
  const id = params.get('homeOwner');
  if (!id || !/^[A-Za-z0-9_-]{1,80}$/.test(id)) return null;
  return id;
}

export function labelGalleryStop(stop) {
  const url = typeof stop?.source_url === 'string' ? stop.source_url.trim() : '';
  const sourced = /^https?:\/\//i.test(url);
  return {
    id: stop?.id || stop?.institution || stop?.title || 'gallery-stop',
    title: stop?.title || stop?.institution || 'Gallery stop',
    sourced,
    source_url: sourced ? url : null,
    label: sourced ? url : 'not sourced',
  };
}

const MLV_HOME_WARDROBE_CATALOG = wardrobeCatalogFromRecords([PRIVATE_HOME_WARDROBE_ITEM]);

const mlvHomeWardrobeConsumer = createCatalogBackedEquipConsumer({
  catalogById: MLV_HOME_WARDROBE_CATALOG,
  resolveEntitlement: () => ({ earned: false }),
});

/** @returns {{ item_id: string | null, model: null, equipped: false, finished_wardrobe: false, capsule_avatar_replaced: false, label: string }} */
export function ownWardrobeDisclosure() {
  const decision = mlvHomeWardrobeConsumer.equip({
    surface: 'mlv',
    itemId: PRIVATE_HOME_WARDROBE_ITEM.id,
  });
  return {
    item_id: decision.ok ? decision.item_id : null,
    model: decision.model,
    equipped: false,
    finished_wardrobe: false,
    capsule_avatar_replaced: false,
    label: 'Private wardrobe record only. Not equipped. No character mesh. The capsule avatar stays.',
  };
}

/**
 * The caller-owned wardrobe record is returned only for the viewer's own home.
 * @template Wardrobe
 * @param {{ viewerId?: string | null, homeOwnerId?: string | null, privateScore?: string | null, wardrobe?: Wardrobe | null }} [options]
 */
export function homePrivacyView({
  viewerId,
  homeOwnerId = null,
  privateScore = null,
  wardrobe = null,
} = {}) {
  if (!viewerId) {
    return {
      ok: false,
      reason: 'viewer_required',
      visiting_other_home: false,
      private_score: null,
      wardrobe: null,
      private_creations_visible: false,
    };
  }
  const owner = homeOwnerId || viewerId;
  const visitingOther = owner !== viewerId;
  if (visitingOther) {
    return {
      ok: true,
      visiting_other_home: true,
      viewer_id: viewerId,
      home_owner_id: owner,
      private_score: null,
      wardrobe: null,
      private_creations_visible: false,
      protected_learner_cleared: true,
    };
  }
  return {
    ok: true,
    visiting_other_home: false,
    viewer_id: viewerId,
    home_owner_id: owner,
    private_score: privateScore,
    wardrobe,
    private_creations_visible: true,
    protected_learner_cleared: false,
  };
}

export function clearProtectedHomeOnIdentityChange(previousViewerId, nextViewerId, record) {
  if (previousViewerId && previousViewerId !== nextViewerId) return null;
  return record ?? null;
}

export function pushDestinationHistory(stack, entry) {
  const next = Array.isArray(stack) ? stack.slice() : [];
  const last = next[next.length - 1];
  if (!last || last.sceneId !== entry.sceneId || last.hash !== entry.hash) next.push(entry);
  return next;
}

export function returnToPreviousDestination(stack) {
  const history = Array.isArray(stack) ? stack : [];
  if (history.length < 2) {
    return { ok: false, reason: 'nowhere_to_return', stack: history.slice() };
  }
  const next = history.slice(0, -1);
  return { ok: true, place: next[next.length - 1], stack: next };
}

/** @typedef {[number, number, number]} DestinationPosition */
/** @typedef {{ sceneId: string, hash: string, avatarPosition?: DestinationPosition, avatarFacing?: number }} DestinationHistoryEntry */
/** @typedef {{ ok: boolean, reason?: string, returning: boolean, stack: DestinationHistoryEntry[], arrivalPosition: DestinationPosition | null, arrivalFacing: number | null }} DestinationTransition */

const HISTORY_COORDINATE_LIMIT = 1_000_000;

/** @param {unknown} value @returns {value is DestinationPosition} */
function finitePosition(value) {
  return Array.isArray(value)
    && value.length === 3
    && value.every((coordinate) => (
      typeof coordinate === 'number'
      && Number.isFinite(coordinate)
      && Math.abs(coordinate) <= HISTORY_COORDINATE_LIMIT
    ));
}

/**
 * Scene, hash, and pose only. Private scores, files, and wardrobe stay out.
 * @param {unknown} entry
 * @returns {DestinationHistoryEntry | null}
 */
export function publicHistoryEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const sceneId = String(entry.sceneId || '');
  if (!sceneId) return null;
  const next = {
    sceneId,
    hash: typeof entry.hash === 'string' ? entry.hash : sceneHash(sceneId),
  };
  if (finitePosition(entry.avatarPosition)) next.avatarPosition = entry.avatarPosition.slice();
  if (typeof entry.avatarFacing === 'number' && Number.isFinite(entry.avatarFacing)) {
    next.avatarFacing = entry.avatarFacing;
  }
  return next;
}

export const DESTINATION_HISTORY_KEY = 'mlv.v4_2.destination_history';

function historyStorage(storage) {
  if (storage) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function readDestinationHistory(storage) {
  const target = historyStorage(storage);
  if (!target) return [];
  try {
    const raw = target.getItem(DESTINATION_HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.map(publicHistoryEntry).filter((entry) => entry !== null);
  } catch {
    return [];
  }
}

export function writeDestinationHistory(stack, storage) {
  const target = historyStorage(storage);
  const clean = (Array.isArray(stack) ? stack : []).map(publicHistoryEntry).filter((entry) => entry !== null);
  if (!target) return clean;
  try {
    target.setItem(DESTINATION_HISTORY_KEY, JSON.stringify(clean));
  } catch {
    // Session storage can be denied. The in-memory stack still drives this transition.
  }
  return clean;
}

/**
 * One destination stack. Leaving stamps the pose; stepping back restores it.
 * A new destination is pushed. This is not a second navigation graph.
 * @param {DestinationHistoryEntry[] | null | undefined} stack
 * @param {{ fromSceneId?: string, toSceneId?: string, fromPosition?: DestinationPosition | null, fromFacing?: number | null, toHash?: string | null, fromHash?: string | null }} [options]
 * @returns {DestinationTransition}
 */
export function transitionDestination(stack, {
  fromSceneId,
  toSceneId,
  fromPosition = null,
  fromFacing = null,
  toHash = null,
  fromHash = null,
} = {}) {
  let next = (Array.isArray(stack) ? stack : []).map(publicHistoryEntry).filter((entry) => entry !== null);
  if (!fromSceneId || !toSceneId) {
    return {
      ok: false,
      reason: 'scene_required',
      returning: false,
      stack: next,
      arrivalPosition: null,
      arrivalFacing: null,
    };
  }
  if (!next.length || next[next.length - 1].sceneId !== fromSceneId) {
    next = pushDestinationHistory(next, {
      sceneId: fromSceneId,
      hash: fromHash || sceneHash(fromSceneId),
    }).map(publicHistoryEntry).filter((entry) => entry !== null);
  }
  const stamped = { ...next[next.length - 1] };
  if (finitePosition(fromPosition)) stamped.avatarPosition = fromPosition.slice();
  if (typeof fromFacing === 'number' && Number.isFinite(fromFacing)) stamped.avatarFacing = fromFacing;
  next[next.length - 1] = publicHistoryEntry(stamped);
  const beneath = next.length >= 2 ? next[next.length - 2] : null;
  if (beneath && beneath.sceneId === toSceneId) {
    const returned = returnToPreviousDestination(next);
    return {
      ok: true,
      returning: true,
      stack: returned.stack.map(publicHistoryEntry).filter((entry) => entry !== null),
      arrivalPosition: finitePosition(beneath.avatarPosition) ? beneath.avatarPosition.slice() : null,
      arrivalFacing: typeof beneath.avatarFacing === 'number' ? beneath.avatarFacing : null,
    };
  }
  return {
    ok: true,
    returning: false,
    stack: pushDestinationHistory(next, {
      sceneId: toSceneId,
      hash: toHash || sceneHash(toSceneId),
    }).map(publicHistoryEntry).filter((entry) => entry !== null),
    arrivalPosition: null,
    arrivalFacing: null,
  };
}
