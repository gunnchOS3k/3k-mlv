const SAFE_TARGET = /^[a-z0-9][a-z0-9._-]{0,127}$/i;

function safeHttpsBase(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

function waikeTarget(destination) {
  try {
    const url = new URL(destination);
    if (url.protocol !== 'waike:') return null;
    const surface = (url.hostname || url.pathname.replace(/^\//, '')).toLowerCase();
    if (!SAFE_TARGET.test(surface)) return null;
    const track = url.searchParams.get('track');
    const catalogTrackId =
      track && /^[A-Z0-9_]{3,64}$/.test(track) ? track : null;
    return {
      surface,
      campus: url.searchParams.get('campus') || null,
      catalogTrackId,
    };
  } catch {
    return null;
  }
}

function researchTarget(destination) {
  try {
    const url = new URL(destination);
    if (url.protocol !== 'research:') return null;
    const parts = [url.hostname, ...url.pathname.split('/')].filter(Boolean);
    const projectId = parts.at(-1)?.toLowerCase() || '';
    return SAFE_TARGET.test(projectId) ? { projectId } : null;
  } catch {
    return null;
  }
}

const TRACK_PARAM_RE = /^[A-Z0-9_]{3,64}$/;

export function appendTrackToWaikeCoursesDestination(destination, catalogTrackId) {
  if (!destination || !catalogTrackId || !TRACK_PARAM_RE.test(catalogTrackId)) {
    return destination;
  }
  try {
    const url = new URL(destination);
    if (url.protocol !== 'waike:') return destination;
    const surface = (url.hostname || url.pathname.replace(/^\//, '')).toLowerCase();
    if (surface !== 'courses') return destination;
    if (url.searchParams.has('track')) return destination;
    url.searchParams.set('track', catalogTrackId);
    return url.toString();
  } catch {
    return destination;
  }
}

/**
 * @param {{ section_id: string, published?: number | boolean, package?: {module_id?: string} | null }[]} sections
 * @param {string | null} preferredTrack
 */
export function preferredWaikeSection(sections, preferredTrack) {
  if (!preferredTrack) return sections[0]?.section_id ?? '';
  return sections.find((row) => (row.published === 1 || row.published === true)
    && row.package?.module_id === preferredTrack)?.section_id ?? '';
}

export const LOCAL_MLV_CAMPUS_NAV_TRACK_SESSION_KEY = 'mlv.campus.active_room_catalog_track';

export function returnSceneHash(context) {
  const sceneId = String(context?.zone || '').toLowerCase();
  return SAFE_TARGET.test(sceneId) ? `#/mlv/scene/${sceneId}` : '#/mlv/commons';
}

/** Build a side-effect-free, testable handoff decision. */
export function createHandoffPlan(kind, destination, options = {}) {
  const returnTo = returnSceneHash(options.returnContext);
  if (kind === 'waike') {
    const target = waikeTarget(destination);
    if (!target) return { ok: false, reason: 'invalid_waike_target' };
    if (options.protocolEnabled === true) {
      return { ok: true, method: 'protocol', url: destination, returnTo, target: target.surface };
    }
    const base = safeHttpsBase(options.webBaseUrl);
    if (base) {
      base.pathname = `${base.pathname.replace(/\/$/, '')}/${encodeURIComponent(target.surface)}`;
      if (target.campus) base.searchParams.set('campus', target.campus);
      if (target.catalogTrackId) base.searchParams.set('track', target.catalogTrackId);
      base.searchParams.set('return_to', returnTo);
      return { ok: true, method: 'web', url: base.toString(), returnTo, target: target.surface };
    }
    const params = new URLSearchParams();
    if (target.campus) params.set('campus', target.campus);
    if (target.catalogTrackId) params.set('track', target.catalogTrackId);
    const query = params.toString();
    return {
      ok: true,
      method: 'internal_contract_surface',
      url: `#/mlv/academic/${encodeURIComponent(target.surface)}${query ? `?${query}` : ''}`,
      returnTo,
      target: target.surface,
    };
  }
  if (kind === 'research') {
    const target = researchTarget(destination);
    if (!target) return { ok: false, reason: 'invalid_research_target' };
    if (options.protocolEnabled === true) {
      return { ok: true, method: 'protocol', url: destination, returnTo, target: target.projectId };
    }
    const base = safeHttpsBase(options.webBaseUrl);
    if (base) {
      base.pathname = `${base.pathname.replace(/\/$/, '')}/project/${encodeURIComponent(target.projectId)}`;
      base.searchParams.set('return_to', returnTo);
      return { ok: true, method: 'web', url: base.toString(), returnTo, target: target.projectId };
    }
    return {
      ok: true,
      method: 'internal_contract_surface',
      url: `#/mlv/research/${encodeURIComponent(target.projectId)}`,
      returnTo,
      target: target.projectId,
    };
  }
  return { ok: false, reason: 'unsupported_handoff_kind' };
}

