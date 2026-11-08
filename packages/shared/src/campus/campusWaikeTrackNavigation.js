const CAMPUS_WIRED_TRACK_IDS = new Set(['HARDWARE_ENGINEERING', 'SOFTWARE_BUILDER']);
const DEFAULT_CATALOG_TRACK_ID = 'HARDWARE_ENGINEERING';

function isLocalMlvCampusWiredTrack(catalogTrackId) {
  return CAMPUS_WIRED_TRACK_IDS.has(catalogTrackId);
}

/** Campus room keys mapped to catalog tracks (navigation hint only; server enrollment required). */
export const LOCAL_MLV_CAMPUS_ROOM_CATALOG_TRACKS = Object.freeze({
  HARDWARE_REPAIR_LAB: 'HARDWARE_ENGINEERING',
  MOBILE_HARDWARE_CART: 'HARDWARE_ENGINEERING',
  AI_CLOUD_STUDIO: 'SOFTWARE_BUILDER',
  DESIGN_BUILD_STUDIO: 'SOFTWARE_BUILDER',
});

export const LOCAL_MLV_CAMPUS_NAV_TRACK_SESSION_KEY = 'mlv.campus.active_room_catalog_track';

const TRACK_PARAM_RE = /^[A-Z0-9_]{3,64}$/;

export function isCampusCatalogTrackParam(catalogTrackId) {
  return Boolean(catalogTrackId && TRACK_PARAM_RE.test(catalogTrackId));
}

export function parseCatalogTrackIdFromHash(hash = '') {
  const queryIndex = String(hash).indexOf('?');
  if (queryIndex < 0) return null;
  const track = new URLSearchParams(hash.slice(queryIndex + 1)).get('track');
  if (track && isCampusCatalogTrackParam(track)) return track;
  return null;
}

export function catalogTrackIdForCampusRoom(roomKey) {
  if (!roomKey || typeof roomKey !== 'string') return null;
  const mapped = LOCAL_MLV_CAMPUS_ROOM_CATALOG_TRACKS[roomKey];
  return mapped && isCampusCatalogTrackParam(mapped) ? mapped : null;
}

/**
 * Resolve UI track: persisted server enrollment wins; hash and room hints are navigation only.
 */
export function resolveCampusWaikeCatalogTrackId({
  hashTrackId = null,
  enrolledCatalogTrackId = null,
  roomCatalogTrackId = null,
} = {}) {
  if (enrolledCatalogTrackId && isCampusCatalogTrackParam(enrolledCatalogTrackId)) {
    return enrolledCatalogTrackId;
  }
  if (hashTrackId && isCampusCatalogTrackParam(hashTrackId)) return hashTrackId;
  if (roomCatalogTrackId && isCampusCatalogTrackParam(roomCatalogTrackId)) return roomCatalogTrackId;
  return DEFAULT_CATALOG_TRACK_ID;
}

export function buildAcademicCampusHash({ surface = 'courses', campus, catalogTrackId }) {
  const params = new URLSearchParams();
  if (campus) params.set('campus', campus);
  if (catalogTrackId && isCampusCatalogTrackParam(catalogTrackId)) {
    params.set('track', catalogTrackId);
  }
  const query = params.toString();
  return `#/mlv/academic/${encodeURIComponent(surface)}${query ? `?${query}` : ''}`;
}

export function appendTrackToWaikeCoursesDestination(destination, catalogTrackId) {
  if (!destination || !catalogTrackId || !isCampusCatalogTrackParam(catalogTrackId)) {
    return destination;
  }
  try {
    const url = new URL(destination);
    if (url.protocol !== 'waike:') return destination;
    const surface = (url.hostname || url.pathname.replace(/^\//, '')).toLowerCase();
    if (surface !== 'courses') return destination;
    url.searchParams.set('track', catalogTrackId);
    return url.toString();
  } catch {
    return destination;
  }
}
