/**
 * UX-01 / MLV-01: private Home rooms keep visitor admission separate from
 * owner activity. A living-room grant does not open media, office, or bedroom.
 * Presence in a granted room does not launch the owner's dock, read the
 * owner's files, or sign the owner out. This is a contract, not a walkthrough
 * and not a deployed-site claim.
 */

export const UX01_PACKET_REQUIREMENT_ID = 'UX-01';
export const HOME_VISITOR_JOURNEY_ID = 'home.private.rooms.visitor';

export const HOME_THRESHOLD = 'home-yard';
export const HOME_LIVING = 'home-living';
export const HOME_PRIVATE_ROOMS = Object.freeze(['home-media', 'home-office', 'home-bedroom']);

const PRIVATE = new Set(HOME_PRIVATE_ROOMS);
const ROOMS = new Set([HOME_THRESHOLD, HOME_LIVING, ...HOME_PRIVATE_ROOMS]);

const ACTIVITIES = Object.freeze({
  'home-media': 'record_dock',
  'home-office': 'write_private_file',
  'home-bedroom': 'logoff',
});

function boundary(extra) {
  return {
    packet_requirement_id: UX01_PACKET_REQUIREMENT_ID,
    ledger_ticket_id: 'MLV-01',
    actual_walkthrough: false,
    deployed: false,
    HUMAN: false,
    RC2: false,
    V1: false,
    ...extra,
  };
}

function emptyGrants() {
  return {
    'home-media': [],
    'home-office': [],
    'home-bedroom': [],
  };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function admittedRooms(session, actorId) {
  if (!session || actorId === session.owner_id) return [];
  const rooms = [];
  if (session.living_visitors.includes(actorId)) rooms.push(HOME_LIVING);
  for (const roomId of HOME_PRIVATE_ROOMS) {
    if (session.room_grants[roomId].includes(actorId)) rooms.push(roomId);
  }
  return rooms;
}

function hasAnyAdmission(session, actorId) {
  return actorId === session.owner_id || admittedRooms(session, actorId).length > 0;
}

function stamp(session, now) {
  session.updated_at = now;
  session.packet_requirement_id = UX01_PACKET_REQUIREMENT_ID;
  session.actual_walkthrough = false;
  session.deployed = false;
  session.HUMAN = false;
  session.RC2 = false;
  session.V1 = false;
  return session;
}

export function createHomeSession({ ownerId, now = new Date().toISOString() } = {}) {
  if (!ownerId) return boundary({ ok: false, reason: 'owner_required' });
  return boundary({
    ok: true,
    session: {
      journey_id: HOME_VISITOR_JOURNEY_ID,
      packet_requirement_id: UX01_PACKET_REQUIREMENT_ID,
      ledger_ticket_id: 'MLV-01',
      owner_id: ownerId,
      created_at: now,
      updated_at: now,
      owner_signed_in: true,
      saved: false,
      resumed: false,
      actual_walkthrough: false,
      deployed: false,
      HUMAN: false,
      RC2: false,
      V1: false,
      places: { [ownerId]: 'outside' },
      living_visitors: [],
      room_grants: emptyGrants(),
      artifacts: {},
      return_receipt: null,
    },
  });
}

export function arriveHome(session, { actorId } = {}) {
  if (!session || session.journey_id !== HOME_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if (!actorId) return boundary({ ok: false, reason: 'actor_required' });
  if (actorId === session.owner_id && !session.owner_signed_in) {
    return boundary({ ok: false, reason: 'owner_signed_out', actor_id: actorId });
  }
  if (actorId !== session.owner_id && !hasAnyAdmission(session, actorId)) {
    return boundary({
      ok: false,
      reason: 'visitor_not_admitted',
      actor_id: actorId,
      place: 'outside',
    });
  }
  const current = session.places[actorId] || 'outside';
  if (current !== 'outside') {
    return boundary({ ok: false, reason: 'already_inside', actor_id: actorId, place: current });
  }
  const next = clone(session);
  next.places[actorId] = HOME_THRESHOLD;
  return boundary({
    ok: true,
    reason: null,
    session: next,
    actor_id: actorId,
    place: HOME_THRESHOLD,
  });
}

export function grantLivingVisit(session, { ownerId, visitorId, now = new Date().toISOString() } = {}) {
  if (!session || session.journey_id !== HOME_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if (!ownerId || ownerId !== session.owner_id) return boundary({ ok: false, reason: 'owner_required' });
  if (!visitorId || visitorId === ownerId) return boundary({ ok: false, reason: 'visitor_required' });
  const next = clone(session);
  if (!next.living_visitors.includes(visitorId)) next.living_visitors.push(visitorId);
  stamp(next, now);
  return boundary({
    ok: true,
    reason: null,
    session: next,
    visitor_id: visitorId,
    admitted_rooms: admittedRooms(next, visitorId),
    private_rooms_opened: [],
  });
}

export function grantPrivateRoomVisit(session, {
  ownerId,
  visitorId,
  roomId,
  now = new Date().toISOString(),
} = {}) {
  if (!session || session.journey_id !== HOME_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if (!ownerId || ownerId !== session.owner_id) return boundary({ ok: false, reason: 'owner_required' });
  if (!visitorId || visitorId === ownerId) return boundary({ ok: false, reason: 'visitor_required' });
  if (!PRIVATE.has(roomId)) return boundary({ ok: false, reason: 'private_room_required', room_id: roomId ?? null });
  const next = clone(session);
  if (!next.room_grants[roomId].includes(visitorId)) next.room_grants[roomId].push(visitorId);
  stamp(next, now);
  const siblings = HOME_PRIVATE_ROOMS.filter((id) => id !== roomId);
  return boundary({
    ok: true,
    reason: null,
    session: next,
    visitor_id: visitorId,
    room_id: roomId,
    sibling_rooms_closed: siblings.filter((id) => !next.room_grants[id].includes(visitorId)),
  });
}

export function enterHomeRoom(session, { actorId, roomId, bypassPrivate = false } = {}) {
  if (!session || session.journey_id !== HOME_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if (!actorId) return boundary({ ok: false, reason: 'actor_required' });
  if (!ROOMS.has(roomId)) {
    return boundary({ ok: false, reason: 'unknown_room', room_id: roomId ?? null });
  }
  const place = session.places[actorId] || 'outside';
  if (roomId === HOME_THRESHOLD) {
    if (place !== HOME_LIVING) {
      return boundary({
        ok: false,
        reason: 'return_to_yard_from_living_only',
        actor_id: actorId,
        room_id: roomId,
        place,
      });
    }
    const next = clone(session);
    next.places[actorId] = HOME_THRESHOLD;
    return boundary({
      ok: true,
      reason: null,
      session: next,
      actor_id: actorId,
      room_id: roomId,
      place: HOME_THRESHOLD,
      from: place,
    });
  }
  if (actorId === session.owner_id && !session.owner_signed_in) {
    return boundary({ ok: false, reason: 'owner_signed_out', actor_id: actorId, place });
  }
  if (actorId !== session.owner_id && bypassPrivate === true) {
    return boundary({
      ok: false,
      reason: 'visitor_cannot_bypass_private_room',
      actor_id: actorId,
      room_id: roomId,
      place,
    });
  }
  const fromLiving = place === HOME_LIVING;
  const fromPrivate = PRIVATE.has(place);
  const fromYard = place === HOME_THRESHOLD;
  let allowed = false;
  let reason = 'visitor_not_admitted';
  if (roomId === HOME_LIVING) {
    if (place === 'outside') reason = 'cross_threshold_first';
    else if (fromYard || fromPrivate) {
      allowed = actorId === session.owner_id || admittedRooms(session, actorId).length > 0;
      if (!allowed) reason = 'visitor_not_admitted';
    } else reason = 'already_placed';
  } else if (fromLiving) {
    if (actorId === session.owner_id) allowed = true;
    else if (session.room_grants[roomId].includes(actorId)) allowed = true;
    else if (session.living_visitors.includes(actorId)) reason = 'living_grant_does_not_open_private_room';
    else reason = 'room_grant_required';
  } else if (place === 'outside' || fromYard) {
    reason = 'enter_private_from_living_only';
  } else if (fromPrivate && place !== roomId) {
    reason = 'return_to_living_before_sibling';
  } else {
    reason = 'already_placed';
  }
  if (!allowed) {
    return boundary({ ok: false, reason, actor_id: actorId, room_id: roomId, place });
  }
  const next = clone(session);
  next.places[actorId] = roomId;
  return boundary({
    ok: true,
    reason: null,
    session: next,
    actor_id: actorId,
    room_id: roomId,
    place: roomId,
    from: place,
  });
}

export function performHomeActivity(session, {
  actorId,
  roomId,
  action,
  body = '',
  now = new Date().toISOString(),
} = {}) {
  if (!session || session.journey_id !== HOME_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if (!PRIVATE.has(roomId)) return boundary({ ok: false, reason: 'private_room_required', room_id: roomId ?? null });
  if ((session.places[actorId] || 'outside') !== roomId) {
    return boundary({ ok: false, reason: 'not_in_room', actor_id: actorId, room_id: roomId });
  }
  if (action !== ACTIVITIES[roomId]) {
    return boundary({ ok: false, reason: 'unknown_activity', room_id: roomId, action: action ?? null });
  }
  if (actorId !== session.owner_id) {
    return boundary({
      ok: false,
      reason: 'presence_is_not_activity',
      actor_id: actorId,
      room_id: roomId,
      action,
    });
  }
  if (!session.owner_signed_in) return boundary({ ok: false, reason: 'owner_signed_out' });
  const next = clone(session);
  stamp(next, now);
  if (roomId === 'home-office') {
    const text = String(body || '').trim();
    if (text.length < 8) {
      return boundary({ ok: false, reason: 'insufficient_private_file', required_chars: 8 });
    }
    next.artifacts['home-office'] = {
      visibility: 'private',
      owner_id: actorId,
      body: text,
      created_at: now,
    };
  } else if (roomId === 'home-media') {
    next.artifacts['home-media'] = {
      visibility: 'private',
      owner_id: actorId,
      destination: 'com.gunnchos.animeaggressors',
      external_launch: false,
      dock_recorded: true,
      created_at: now,
    };
  } else {
    next.owner_signed_in = false;
    next.places[actorId] = 'outside';
    for (const visitorId of new Set([
      ...next.living_visitors,
      ...HOME_PRIVATE_ROOMS.flatMap((id) => next.room_grants[id]),
    ])) {
      next.places[visitorId] = 'outside';
    }
    next.living_visitors = [];
    next.room_grants = emptyGrants();
    next.return_receipt = {
      to: 'commons',
      from: 'home-bedroom',
      actor_id: actorId,
      private_artifact_bodies: null,
      created_at: now,
    };
  }
  return boundary({
    ok: true,
    reason: null,
    session: next,
    actor_id: actorId,
    room_id: roomId,
    action,
    external_launch: roomId === 'home-media' ? false : undefined,
    private_artifact_bodies: null,
  });
}

export function readHomeArtifacts(session, { actorId } = {}) {
  if (!session || session.journey_id !== HOME_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if (actorId !== session.owner_id) {
    return boundary({
      ok: true,
      reason: null,
      actor_id: actorId ?? null,
      private_bodies_visible: false,
      artifacts: {},
    });
  }
  return boundary({
    ok: true,
    reason: null,
    actor_id: actorId,
    private_bodies_visible: true,
    artifacts: clone(session.artifacts),
  });
}

export function saveHomeSession(session, { now = new Date().toISOString() } = {}) {
  if (!session || session.journey_id !== HOME_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  const next = clone(session);
  next.saved = true;
  stamp(next, now);
  return boundary({ ok: true, reason: null, session: next, serialized: JSON.stringify(next) });
}

export function resumeHomeSession(serialized, { actorId, now = new Date().toISOString() } = {}) {
  let parsed;
  try {
    parsed = typeof serialized === 'string' ? JSON.parse(serialized) : serialized;
  } catch {
    return boundary({ ok: false, reason: 'unreadable_save' });
  }
  if (!parsed?.saved || parsed.journey_id !== HOME_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'not_saved' });
  }
  if (!actorId || actorId !== parsed.owner_id) {
    return boundary({
      ok: false,
      reason: 'owner_resume_required',
      private_bodies_visible: false,
      artifacts: {},
    });
  }
  const session = clone(parsed);
  session.resumed = true;
  stamp(session, now);
  return boundary({ ok: true, reason: null, session, place: session.places[actorId] || 'outside' });
}

export function revokeVisit(session, { ownerId, visitorId, now = new Date().toISOString() } = {}) {
  if (!session || session.journey_id !== HOME_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if (!ownerId || ownerId !== session.owner_id) return boundary({ ok: false, reason: 'owner_required' });
  if (!visitorId) return boundary({ ok: false, reason: 'visitor_required' });
  const next = clone(session);
  const ejectedFrom = next.places[visitorId] || 'outside';
  next.living_visitors = next.living_visitors.filter((id) => id !== visitorId);
  for (const roomId of HOME_PRIVATE_ROOMS) {
    next.room_grants[roomId] = next.room_grants[roomId].filter((id) => id !== visitorId);
  }
  next.places[visitorId] = 'outside';
  stamp(next, now);
  return boundary({
    ok: true,
    reason: null,
    session: next,
    visitor_id: visitorId,
    ejected_from: ejectedFrom,
    place: 'outside',
    private_artifact_bodies: null,
  });
}

export function leaveHome(session, { actorId, now = new Date().toISOString() } = {}) {
  if (!session || session.journey_id !== HOME_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if (!actorId) return boundary({ ok: false, reason: 'actor_required' });
  const from = session.places[actorId] || 'outside';
  if (from === 'outside') return boundary({ ok: false, reason: 'already_outside', actor_id: actorId });
  if (from !== HOME_THRESHOLD) {
    return boundary({ ok: false, reason: 'leave_from_yard_only', actor_id: actorId, place: from });
  }
  const next = clone(session);
  next.places[actorId] = 'outside';
  next.return_receipt = {
    to: 'commons',
    from,
    actor_id: actorId,
    private_artifact_bodies: null,
    created_at: now,
  };
  stamp(next, now);
  return boundary({
    ok: true,
    reason: null,
    session: next,
    actor_id: actorId,
    place: 'outside',
    return_receipt: next.return_receipt,
  });
}
