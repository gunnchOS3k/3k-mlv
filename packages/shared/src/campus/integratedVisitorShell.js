/**
 * UX-05 / MLV-01: integrated visitor shell starting at Home.
 *
 * Cross-realm moves delegate to UX-01 home, UX-02 campus, UX-03 WAIKE learner
 * session, and UX-04 gallery contracts. Grants are not widened on save/resume.
 * This is a contract, not a walkthrough and not a deployed-site claim.
 */

import {
  HOME_LIVING,
  HOME_PRIVATE_ROOMS,
  HOME_THRESHOLD,
  HOME_VISITOR_JOURNEY_ID,
  arriveHome,
  createHomeSession,
  enterHomeRoom,
  grantLivingVisit,
  leaveHome,
} from './homeVisitorJourney.js';
import {
  CAMPUS_MY_WAIKE,
  CAMPUS_THRESHOLD,
  CAMPUS_VISITOR_JOURNEY_ID,
  admitCampusVisitor,
  createCampusShellSession,
  enterCampusPlace,
  leaveCampus,
} from './campusVisitorJourney.js';
import {
  GALLERY_LOBBY,
  GALLERY_MINE,
  GALLERY_PUBLIC_WINGS,
  GALLERY_VISITOR_JOURNEY_ID,
  admitGalleryVisitor,
  browseGalleryWing,
  createGalleryShellSession,
  enterGalleryPlace,
  leaveGallery,
} from './galleryVisitorJourney.js';
import {
  returnFromWaikeLearnerSession,
  resumeWaikeLearnerSession,
  saveWaikeLearnerSession,
  startWaikeLearnerSession,
} from './waikeLearnerSession.js';

export const UX05_PACKET_REQUIREMENT_ID = 'UX-05';
export const INTEGRATED_VISITOR_SHELL_ID = 'mlv.integrated.visitor_shell';

export const SHELL_REALMS = Object.freeze(['home', 'campus', 'gallery']);

const HOME_PLACES = new Set([HOME_THRESHOLD, HOME_LIVING, ...HOME_PRIVATE_ROOMS]);
const CAMPUS_PLACES = new Set([
  CAMPUS_THRESHOLD,
  'library',
  'lecture-hall',
  'atlas',
  'media-center',
  CAMPUS_MY_WAIKE,
  'study-a',
  'study-b',
]);
const GALLERY_PLACES = new Set([GALLERY_LOBBY, ...GALLERY_PUBLIC_WINGS, GALLERY_MINE]);

function boundary(extra) {
  return {
    packet_requirement_id: UX05_PACKET_REQUIREMENT_ID,
    ledger_ticket_id: 'MLV-01',
    journey_id: INTEGRATED_VISITOR_SHELL_ID,
    actual_walkthrough: false,
    deployed: false,
    HUMAN: false,
    RC2: false,
    V1: false,
    live_endpoint_called: false,
    consumer_summary_endpoint: null,
    ...extra,
  };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function stamp(session, now) {
  session.updated_at = now;
  session.packet_requirement_id = UX05_PACKET_REQUIREMENT_ID;
  session.actual_walkthrough = false;
  session.deployed = false;
  session.HUMAN = false;
  session.RC2 = false;
  session.V1 = false;
  return session;
}

function realmForPlace(placeId) {
  if (HOME_PLACES.has(placeId)) return 'home';
  if (CAMPUS_PLACES.has(placeId)) return 'campus';
  if (GALLERY_PLACES.has(placeId)) return 'gallery';
  return null;
}

function actorPlaceInRealm(session, actorId, realm) {
  const sub = session[realm];
  if (!sub) return 'outside';
  return sub.places?.[actorId] || 'outside';
}

function computeGrantFingerprint(session) {
  return {
    living_visitors: [...(session.home?.living_visitors || [])].sort(),
    home_room_grants: HOME_PRIVATE_ROOMS.reduce((acc, roomId) => {
      acc[roomId] = [...(session.home?.room_grants?.[roomId] || [])].sort();
      return acc;
    }, {}),
    campus_commons: [...(session.campus?.commons_visitors || [])].sort(),
    campus_study_acls: Object.keys(session.campus?.study_rooms || {}).reduce((acc, roomId) => {
      acc[roomId] = [...(session.campus.study_rooms[roomId].acl || [])].sort();
      return acc;
    }, {}),
    gallery_commons: [...(session.gallery?.commons_visitors || [])].sort(),
  };
}

function fingerprintsEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function actorRealm(session, actorId) {
  return session.active_realms?.[actorId] || session.active_realm || 'home';
}

function setActorRealm(session, actorId, realm) {
  if (!session.active_realms) session.active_realms = {};
  session.active_realms[actorId] = realm;
  if (actorId === session.owner_id) session.active_realm = realm;
}

function syncShellView(session, actorId) {
  const realm = actorRealm(session, actorId);
  const place = actorPlaceInRealm(session, actorId, realm);
  return { realm, place };
}

function pushHistory(session, actorId, entry) {
  if (!session.navigation_stack) session.navigation_stack = {};
  if (!session.navigation_stack[actorId]) session.navigation_stack[actorId] = [];
  session.navigation_stack[actorId].push(entry);
}

function replaceShell(session, nextHome, nextCampus, nextGallery, extra = {}) {
  const next = clone(session);
  if (nextHome) next.home = nextHome;
  if (nextCampus) next.campus = nextCampus;
  if (nextGallery) next.gallery = nextGallery;
  Object.assign(next, extra);
  return next;
}

export function createIntegratedVisitorShell({
  ownerId,
  campusSlug = 'gary',
  now = new Date().toISOString(),
} = {}) {
  if (!ownerId) return boundary({ ok: false, reason: 'owner_required' });
  const home = createHomeSession({ ownerId, now });
  if (!home.ok) return boundary({ ok: false, reason: home.reason || 'home_failed' });
  const campus = createCampusShellSession({ ownerId, campusSlug, now });
  if (!campus.ok) return boundary({ ok: false, reason: campus.reason || 'campus_failed' });
  const gallery = createGalleryShellSession({ ownerId, now });
  if (!gallery.ok) return boundary({ ok: false, reason: gallery.reason || 'gallery_failed' });
  return boundary({
    ok: true,
    session: {
      journey_id: INTEGRATED_VISITOR_SHELL_ID,
      packet_requirement_id: UX05_PACKET_REQUIREMENT_ID,
      ledger_ticket_id: 'MLV-01',
      owner_id: ownerId,
      campus_slug: campusSlug,
      created_at: now,
      updated_at: now,
      actual_walkthrough: false,
      deployed: false,
      HUMAN: false,
      RC2: false,
      V1: false,
      saved: false,
      resumed: false,
      active_realm: 'home',
      active_realms: { [ownerId]: 'home' },
      home: home.session,
      campus: campus.session,
      gallery: gallery.session,
      navigation_stack: {},
      grant_fingerprint: null,
    },
  });
}

export function startIntegratedVisitorShell(session, { actorId, now = new Date().toISOString() } = {}) {
  if (!session || session.journey_id !== INTEGRATED_VISITOR_SHELL_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if (!actorId) return boundary({ ok: false, reason: 'actor_required' });
  const arrived = arriveHome(session.home, { actorId });
  if (!arrived.ok) return boundary({ ...arrived, session: undefined });
  const next = replaceShell(session, arrived.session, null, null);
  setActorRealm(next, actorId, 'home');
  pushHistory(next, actorId, { realm: 'home', place: HOME_THRESHOLD });
  stamp(next, now);
  const view = syncShellView(next, actorId);
  return boundary({
    ok: true,
    reason: null,
    session: next,
    actor_id: actorId,
    realm: view.realm,
    place: view.place,
  });
}

export function grantIntegratedHomeLiving(session, input = {}) {
  if (!session || session.journey_id !== INTEGRATED_VISITOR_SHELL_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  const granted = grantLivingVisit(session.home, input);
  if (!granted.ok) return boundary({ ...granted, session: undefined });
  const next = replaceShell(session, granted.session, null, null);
  next.grant_fingerprint = computeGrantFingerprint(next);
  stamp(next, input.now || new Date().toISOString());
  return boundary({
    ok: true,
    reason: null,
    session: next,
    visitor_id: granted.visitor_id,
    private_rooms_opened: granted.private_rooms_opened,
  });
}

export function grantIntegratedCampusCommons(session, input = {}) {
  if (!session || session.journey_id !== INTEGRATED_VISITOR_SHELL_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  const granted = admitCampusVisitor(session.campus, input);
  if (!granted.ok) return boundary({ ...granted, session: undefined });
  const next = replaceShell(session, null, granted.session, null);
  next.grant_fingerprint = computeGrantFingerprint(next);
  stamp(next, input.now || new Date().toISOString());
  return boundary({
    ok: true,
    reason: null,
    session: next,
    visitor_id: granted.visitor_id,
    my_waike_opened: false,
    admitted_places: granted.admitted_places,
  });
}

export function grantIntegratedGalleryCommons(session, input = {}) {
  if (!session || session.journey_id !== INTEGRATED_VISITOR_SHELL_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  const granted = admitGalleryVisitor(session.gallery, input);
  if (!granted.ok) return boundary({ ...granted, session: undefined });
  const next = replaceShell(session, null, null, granted.session);
  next.grant_fingerprint = computeGrantFingerprint(next);
  stamp(next, input.now || new Date().toISOString());
  return boundary({
    ok: true,
    reason: null,
    session: next,
    visitor_id: granted.visitor_id,
    my_gallery_opened: false,
  });
}

export function transitionIntegratedRealm(session, {
  actorId,
  toRealm,
  recordHistory = true,
  now = new Date().toISOString(),
} = {}) {
  if (!session || session.journey_id !== INTEGRATED_VISITOR_SHELL_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if (!actorId) return boundary({ ok: false, reason: 'actor_required' });
  if (!SHELL_REALMS.includes(toRealm)) {
    return boundary({ ok: false, reason: 'unknown_realm', realm: toRealm ?? null });
  }
  const fromRealm = actorRealm(session, actorId);
  if (fromRealm === toRealm) {
    return boundary({ ok: false, reason: 'already_in_realm', realm: toRealm });
  }

  let home = session.home;
  let campus = session.campus;
  let gallery = session.gallery;
  const fromPlace = actorPlaceInRealm(session, actorId, fromRealm);

  if (fromRealm === 'home' && toRealm === 'campus') {
    if (fromPlace !== HOME_THRESHOLD) {
      return boundary({
        ok: false,
        reason: 'cross_from_home_yard_only',
        actor_id: actorId,
        place: fromPlace,
      });
    }
    const left = leaveHome(home, { actorId, now });
    if (!left.ok) return boundary({ ...left, session: undefined });
    home = left.session;
    const center = enterCampusPlace(campus, { actorId, placeId: CAMPUS_THRESHOLD });
    if (!center.ok) return boundary({ ...center, session: undefined });
    campus = center.session;
  } else if (fromRealm === 'campus' && toRealm === 'home') {
    if (fromPlace !== CAMPUS_THRESHOLD) {
      return boundary({
        ok: false,
        reason: 'cross_from_academic_center_only',
        actor_id: actorId,
        place: fromPlace,
      });
    }
    const left = leaveCampus(campus, { actorId, now });
    if (!left.ok) return boundary({ ...left, session: undefined });
    campus = left.session;
    const arrived = arriveHome(home, { actorId });
    if (!arrived.ok) return boundary({ ...arrived, session: undefined });
    home = arrived.session;
  } else if (fromRealm === 'campus' && toRealm === 'gallery') {
    if (fromPlace !== CAMPUS_THRESHOLD) {
      return boundary({
        ok: false,
        reason: 'cross_from_academic_center_only',
        actor_id: actorId,
        place: fromPlace,
      });
    }
    const left = leaveCampus(campus, { actorId, now });
    if (!left.ok) return boundary({ ...left, session: undefined });
    campus = left.session;
    const lobby = enterGalleryPlace(gallery, { actorId, placeId: GALLERY_LOBBY });
    if (!lobby.ok) return boundary({ ...lobby, session: undefined });
    gallery = lobby.session;
  } else if (fromRealm === 'gallery' && toRealm === 'campus') {
    if (fromPlace !== GALLERY_LOBBY) {
      return boundary({
        ok: false,
        reason: 'cross_from_gallery_lobby_only',
        actor_id: actorId,
        place: fromPlace,
      });
    }
    const left = leaveGallery(gallery, { actorId, now });
    if (!left.ok) return boundary({ ...left, session: undefined });
    gallery = left.session;
    const center = enterCampusPlace(campus, { actorId, placeId: CAMPUS_THRESHOLD });
    if (!center.ok) return boundary({ ...center, session: undefined });
    campus = center.session;
  } else if (fromRealm === 'home' && toRealm === 'gallery') {
    const viaCampus = transitionIntegratedRealm(session, {
      actorId,
      toRealm: 'campus',
      recordHistory,
      now,
    });
    if (!viaCampus.ok) return viaCampus;
    return transitionIntegratedRealm(viaCampus.session, {
      actorId,
      toRealm: 'gallery',
      recordHistory,
      now,
    });
  } else if (fromRealm === 'gallery' && toRealm === 'home') {
    const viaCampus = transitionIntegratedRealm(session, {
      actorId,
      toRealm: 'campus',
      recordHistory,
      now,
    });
    if (!viaCampus.ok) return viaCampus;
    return transitionIntegratedRealm(viaCampus.session, {
      actorId,
      toRealm: 'home',
      recordHistory,
      now,
    });
  } else {
    return boundary({ ok: false, reason: 'realm_transition_not_allowed', from: fromRealm, to: toRealm });
  }

  const next = replaceShell(session, home, campus, gallery);
  setActorRealm(next, actorId, toRealm);
  const view = syncShellView(next, actorId);
  if (recordHistory) {
    pushHistory(next, actorId, { realm: view.realm, place: view.place, via: 'transition' });
  }
  stamp(next, now);
  return boundary({
    ok: true,
    reason: null,
    session: next,
    actor_id: actorId,
    from_realm: fromRealm,
    realm: view.realm,
    place: view.place,
  });
}

export function navigateIntegratedPlace(session, {
  actorId,
  placeId,
  recordHistory = true,
  now = new Date().toISOString(),
} = {}) {
  if (!session || session.journey_id !== INTEGRATED_VISITOR_SHELL_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if (!actorId) return boundary({ ok: false, reason: 'actor_required' });
  const targetRealm = realmForPlace(placeId);
  if (!targetRealm) return boundary({ ok: false, reason: 'unknown_place', place_id: placeId ?? null });

  if (targetRealm !== actorRealm(session, actorId)) {
    if (targetRealm === 'campus') {
      return boundary({
        ok: false,
        reason: 'home_grant_does_not_open_campus',
        actor_id: actorId,
        place_id: placeId,
        campus_opened: false,
      });
    }
    if (targetRealm === 'home') {
      return boundary({
        ok: false,
        reason: 'campus_admission_does_not_open_home',
        actor_id: actorId,
        place_id: placeId,
        home_opened: false,
      });
    }
    if (targetRealm === 'gallery') {
      return boundary({
        ok: false,
        reason: 'realm_transition_required',
        actor_id: actorId,
        place_id: placeId,
      });
    }
  }

  let result;
  if (targetRealm === 'home') {
    result = enterHomeRoom(session.home, { actorId, roomId: placeId });
    if (result.ok) {
      const next = replaceShell(session, result.session, null, null);
      if (recordHistory) pushHistory(next, actorId, { realm: 'home', place: result.place });
      stamp(next, now);
      return boundary({
        ok: true,
        reason: null,
        session: next,
        actor_id: actorId,
        realm: 'home',
        place: result.place,
        from: result.from,
      });
    }
    return boundary({ ...result, session: undefined });
  }

  if (targetRealm === 'campus') {
    result = enterCampusPlace(session.campus, { actorId, placeId });
    if (result.ok) {
      const next = replaceShell(session, null, result.session, null);
      if (recordHistory) pushHistory(next, actorId, { realm: 'campus', place: result.place });
      stamp(next, now);
      return boundary({
        ok: true,
        reason: null,
        session: next,
        actor_id: actorId,
        realm: 'campus',
        place: result.place,
        from: result.from,
        my_waike_opened: placeId === CAMPUS_MY_WAIKE,
      });
    }
    return boundary({ ...result, session: undefined });
  }

  result = enterGalleryPlace(session.gallery, { actorId, placeId });
  if (result.ok) {
    const next = replaceShell(session, null, null, result.session);
    if (recordHistory) pushHistory(next, actorId, { realm: 'gallery', place: result.place });
    stamp(next, now);
    return boundary({
      ok: true,
      reason: null,
      session: next,
      actor_id: actorId,
      realm: 'gallery',
      place: result.place,
      from: result.from,
      my_gallery_opened: placeId === GALLERY_MINE,
      private_asset_bodies: null,
    });
  }
  return boundary({ ...result, session: undefined });
}

export function goBackIntegratedShell(session, { actorId, now = new Date().toISOString() } = {}) {
  if (!session || session.journey_id !== INTEGRATED_VISITOR_SHELL_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if (!actorId) return boundary({ ok: false, reason: 'actor_required' });
  const stack = session.navigation_stack?.[actorId] || [];
  if (stack.length < 2) {
    return boundary({ ok: false, reason: 'nowhere_to_go_back', actor_id: actorId });
  }
  const current = stack.pop();
  const target = stack[stack.length - 1];
  let working = clone(session);
  working.navigation_stack[actorId] = stack;

  if (actorRealm(working, actorId) !== target.realm) {
    const moved = transitionIntegratedRealm(working, {
      actorId,
      toRealm: target.realm,
      recordHistory: false,
      now,
    });
    if (!moved.ok) return moved;
    working = moved.session;
    working.navigation_stack[actorId] = stack;
  }

  const view = syncShellView(working, actorId);
  if (view.place !== target.place) {
    const nav = navigateIntegratedPlace(working, {
      actorId,
      placeId: target.place,
      recordHistory: false,
      now,
    });
    if (!nav.ok) return nav;
    working = nav.session;
    working.navigation_stack[actorId] = stack;
  }

  stamp(working, now);
  const finalView = syncShellView(working, actorId);
  return boundary({
    ok: true,
    reason: null,
    session: working,
    actor_id: actorId,
    realm: finalView.realm,
    place: finalView.place,
    from: current,
  });
}

export function startIntegratedWaikeLearnerSession(session, input = {}) {
  if (!session || session.journey_id !== INTEGRATED_VISITOR_SHELL_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if (actorRealm(session, input.actorId) !== 'campus') {
    return boundary({ ok: false, reason: 'waike_requires_campus_realm' });
  }
  const started = startWaikeLearnerSession(session.campus, input);
  if (!started.ok) return boundary({ ...started, session: undefined });
  const next = replaceShell(session, null, started.session, null);
  stamp(next, input.now || new Date().toISOString());
  return boundary({
    ...started,
    session: next,
    grades: null,
    progress_pct: null,
    live_endpoint_called: false,
    consumer_summary_endpoint: null,
  });
}

export function saveIntegratedWaikeLearnerSession(session, input = {}) {
  if (!session || session.journey_id !== INTEGRATED_VISITOR_SHELL_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  const saved = saveWaikeLearnerSession(session.campus, input);
  if (!saved.ok) return boundary({ ...saved, session: undefined });
  const next = replaceShell(session, null, saved.session, null);
  return boundary({ ...saved, session: next, grades: null, progress_pct: null });
}

export function returnIntegratedWaikeLearnerSession(session, input = {}) {
  if (!session || session.journey_id !== INTEGRATED_VISITOR_SHELL_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  const returned = returnFromWaikeLearnerSession(session.campus, input);
  if (!returned.ok) return boundary({ ...returned, session: undefined });
  const next = replaceShell(session, null, returned.session, null);
  if (input.actorId) {
    pushHistory(next, input.actorId, { realm: 'campus', place: CAMPUS_THRESHOLD });
  }
  return boundary({
    ...returned,
    session: next,
    realm: 'campus',
    place: returned.place,
    grades: null,
    progress_pct: null,
  });
}

export function resumeIntegratedWaikeLearnerSession(session, serialized, input = {}) {
  if (!session || session.journey_id !== INTEGRATED_VISITOR_SHELL_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  const resumed = resumeWaikeLearnerSession(session.campus, serialized, input);
  if (!resumed.ok) return boundary({ ...resumed, session: undefined });
  const next = replaceShell(session, null, resumed.session, null);
  return boundary({ ...resumed, session: next, grades: null, progress_pct: null });
}

export function browseIntegratedGalleryWing(session, input = {}) {
  if (!session || session.journey_id !== INTEGRATED_VISITOR_SHELL_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if (actorRealm(session, input.actorId) !== 'gallery') {
    return boundary({ ok: false, reason: 'gallery_realm_required' });
  }
  return browseGalleryWing(session.gallery, input);
}

export function saveIntegratedVisitorShell(session, { now = new Date().toISOString() } = {}) {
  if (!session || session.journey_id !== INTEGRATED_VISITOR_SHELL_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  const next = clone(session);
  next.saved = true;
  next.grant_fingerprint = computeGrantFingerprint(next);
  stamp(next, now);
  return boundary({
    ok: true,
    reason: null,
    session: next,
    serialized: JSON.stringify(next),
    grant_fingerprint: next.grant_fingerprint,
  });
}

export function resumeIntegratedVisitorShell(serialized, { actorId, now = new Date().toISOString() } = {}) {
  let parsed;
  try {
    parsed = typeof serialized === 'string' ? JSON.parse(serialized) : serialized;
  } catch {
    return boundary({ ok: false, reason: 'unreadable_save' });
  }
  if (!parsed?.saved || parsed.journey_id !== INTEGRATED_VISITOR_SHELL_ID) {
    return boundary({ ok: false, reason: 'not_saved' });
  }
  if (!actorId || actorId !== parsed.owner_id) {
    return boundary({ ok: false, reason: 'owner_resume_required' });
  }
  if (
    parsed.home?.journey_id !== HOME_VISITOR_JOURNEY_ID
    || parsed.campus?.journey_id !== CAMPUS_VISITOR_JOURNEY_ID
    || parsed.gallery?.journey_id !== GALLERY_VISITOR_JOURNEY_ID
  ) {
    return boundary({ ok: false, reason: 'subsession_journey_mismatch' });
  }
  const fingerprint = computeGrantFingerprint(parsed);
  if (parsed.grant_fingerprint && !fingerprintsEqual(parsed.grant_fingerprint, fingerprint)) {
    return boundary({ ok: false, reason: 'grant_fingerprint_mismatch' });
  }
  const session = clone(parsed);
  session.resumed = true;
  session.grant_fingerprint = fingerprint;
  stamp(session, now);
  const view = syncShellView(session, actorId);
  return boundary({
    ok: true,
    reason: null,
    session,
    actor_id: actorId,
    realm: view.realm,
    place: view.place,
    grant_fingerprint: fingerprint,
  });
}
