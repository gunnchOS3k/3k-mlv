/**
 * UX-02 / MLV-01: campus commons admission stays separate from private learner
 * surfaces. Standing in the academic center, library, lecture hall, or atlas
 * does not open My WAIKE or an instanced study room. A study-room grant opens
 * only that room. Media-center presence does not record or publish. Campus
 * admission does not enter Home. This is a contract, not a walkthrough and
 * not a deployed-site claim.
 */

export const UX02_PACKET_REQUIREMENT_ID = 'UX-02';
export const CAMPUS_VISITOR_JOURNEY_ID = 'campus.shell.visitor';

export const CAMPUS_THRESHOLD = 'academic-center';
export const CAMPUS_COMMONS = Object.freeze(['library', 'lecture-hall', 'atlas']);
export const CAMPUS_MEDIA = 'media-center';
export const CAMPUS_MY_WAIKE = 'my-waike';

const OPEN_FLOORS = new Set([CAMPUS_THRESHOLD, ...CAMPUS_COMMONS, CAMPUS_MEDIA]);
const HOME_PLACES = new Set(['home-yard', 'home-living', 'home-media', 'home-office', 'home-bedroom']);
const MEDIA_ACTIONS = new Set(['record_session', 'publish_recording']);

function boundary(extra) {
  return {
    packet_requirement_id: UX02_PACKET_REQUIREMENT_ID,
    ledger_ticket_id: 'MLV-01',
    actual_walkthrough: false,
    deployed: false,
    HUMAN: false,
    RC2: false,
    V1: false,
    home_opened: false,
    ...extra,
  };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function stamp(session, now) {
  session.updated_at = now;
  session.packet_requirement_id = UX02_PACKET_REQUIREMENT_ID;
  session.actual_walkthrough = false;
  session.deployed = false;
  session.HUMAN = false;
  session.RC2 = false;
  session.V1 = false;
  session.home_opened = false;
  return session;
}

function admitted(session, actorId) {
  return actorId === session.owner_id || session.commons_visitors.includes(actorId);
}

function studyIds(session) {
  return Object.keys(session.study_rooms);
}

function hasStudyGrant(session, actorId, roomId) {
  const room = session.study_rooms[roomId];
  if (!room) return false;
  return room.owner_id === actorId || room.acl.includes(actorId);
}

function siblingStudyRooms(session, roomId, actorId) {
  return studyIds(session).filter((id) => id !== roomId && !hasStudyGrant(session, actorId, id));
}

export function createCampusShellSession({
  ownerId,
  campusSlug = 'gary',
  now = new Date().toISOString(),
} = {}) {
  if (!ownerId) return boundary({ ok: false, reason: 'owner_required' });
  if (!campusSlug || typeof campusSlug !== 'string') {
    return boundary({ ok: false, reason: 'campus_required' });
  }
  return boundary({
    ok: true,
    session: {
      journey_id: CAMPUS_VISITOR_JOURNEY_ID,
      packet_requirement_id: UX02_PACKET_REQUIREMENT_ID,
      ledger_ticket_id: 'MLV-01',
      campus_slug: campusSlug,
      owner_id: ownerId,
      created_at: now,
      updated_at: now,
      actual_walkthrough: false,
      deployed: false,
      HUMAN: false,
      RC2: false,
      V1: false,
      home_opened: false,
      places: { [ownerId]: 'outside' },
      commons_visitors: [],
      study_rooms: {
        'study-a': { owner_id: ownerId, acl: [] },
        'study-b': { owner_id: ownerId, acl: [] },
      },
      today_items: { [ownerId]: [] },
      recordings: [],
    },
  });
}

export function admitCampusVisitor(session, {
  ownerId,
  visitorId,
  now = new Date().toISOString(),
} = {}) {
  if (!session || session.journey_id !== CAMPUS_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if (!ownerId || ownerId !== session.owner_id) return boundary({ ok: false, reason: 'owner_required' });
  if (!visitorId || visitorId === ownerId) return boundary({ ok: false, reason: 'visitor_required' });
  const next = clone(session);
  if (!next.commons_visitors.includes(visitorId)) next.commons_visitors.push(visitorId);
  stamp(next, now);
  return boundary({
    ok: true,
    reason: null,
    session: next,
    visitor_id: visitorId,
    admitted_places: [CAMPUS_THRESHOLD, ...CAMPUS_COMMONS, CAMPUS_MEDIA],
    private_surfaces_opened: [],
    study_rooms_opened: [],
  });
}

export function grantStudyRoomVisit(session, {
  ownerId,
  visitorId,
  roomId,
  now = new Date().toISOString(),
} = {}) {
  if (!session || session.journey_id !== CAMPUS_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if (!ownerId || ownerId !== session.owner_id) return boundary({ ok: false, reason: 'owner_required' });
  if (!visitorId || visitorId === ownerId) return boundary({ ok: false, reason: 'visitor_required' });
  if (!session.study_rooms[roomId]) {
    return boundary({ ok: false, reason: 'study_room_required', room_id: roomId ?? null });
  }
  const next = clone(session);
  if (!next.study_rooms[roomId].acl.includes(visitorId)) {
    next.study_rooms[roomId].acl.push(visitorId);
  }
  stamp(next, now);
  return boundary({
    ok: true,
    reason: null,
    session: next,
    visitor_id: visitorId,
    room_id: roomId,
    my_waike_opened: false,
    sibling_study_rooms_closed: siblingStudyRooms(next, roomId, visitorId),
  });
}

export function enterCampusPlace(session, { actorId, placeId, bypassGrant = false } = {}) {
  if (!session || session.journey_id !== CAMPUS_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if (!actorId) return boundary({ ok: false, reason: 'actor_required' });
  if (HOME_PLACES.has(placeId)) {
    return boundary({
      ok: false,
      reason: 'campus_admission_does_not_open_home',
      actor_id: actorId,
      place_id: placeId,
      home_opened: false,
    });
  }
  const rooms = new Set(studyIds(session));
  const known = OPEN_FLOORS.has(placeId) || placeId === CAMPUS_MY_WAIKE || rooms.has(placeId);
  if (!known) return boundary({ ok: false, reason: 'unknown_place', place_id: placeId ?? null });
  if (actorId !== session.owner_id && bypassGrant === true) {
    return boundary({
      ok: false,
      reason: 'visitor_cannot_bypass_campus_grant',
      actor_id: actorId,
      place_id: placeId,
    });
  }
  if (!admitted(session, actorId)) {
    return boundary({
      ok: false,
      reason: 'visitor_not_admitted',
      actor_id: actorId,
      place_id: placeId,
      place: 'outside',
    });
  }
  const place = session.places[actorId] || 'outside';
  if (placeId === CAMPUS_THRESHOLD) {
    if (place !== 'outside' && place !== 'library' && place !== 'lecture-hall' && place !== 'atlas'
      && place !== CAMPUS_MEDIA && place !== CAMPUS_MY_WAIKE && !rooms.has(place)) {
      return boundary({
        ok: false,
        reason: place === CAMPUS_THRESHOLD ? 'already_placed' : 'return_to_academic_center_before_sibling',
        actor_id: actorId,
        place_id: placeId,
        place,
      });
    }
    const next = clone(session);
    next.places[actorId] = CAMPUS_THRESHOLD;
    return boundary({
      ok: true,
      reason: null,
      session: next,
      actor_id: actorId,
      place_id: placeId,
      place: CAMPUS_THRESHOLD,
      from: place,
    });
  }
  if (place === 'outside') {
    return boundary({
      ok: false,
      reason: 'cross_threshold_first',
      actor_id: actorId,
      place_id: placeId,
      place,
    });
  }
  if (place !== CAMPUS_THRESHOLD) {
    return boundary({
      ok: false,
      reason: 'return_to_academic_center_before_sibling',
      actor_id: actorId,
      place_id: placeId,
      place,
    });
  }
  if (placeId === CAMPUS_MY_WAIKE && actorId !== session.owner_id) {
    return boundary({
      ok: false,
      reason: 'commons_admission_does_not_open_my_waike',
      actor_id: actorId,
      place_id: placeId,
      place,
    });
  }
  if (rooms.has(placeId) && !hasStudyGrant(session, actorId, placeId)) {
    const otherGrant = studyIds(session).some((id) => id !== placeId && hasStudyGrant(session, actorId, id));
    return boundary({
      ok: false,
      reason: otherGrant ? 'study_grant_required' : 'commons_admission_does_not_open_study_room',
      actor_id: actorId,
      place_id: placeId,
      place,
      sibling_study_rooms_closed: siblingStudyRooms(session, placeId, actorId),
    });
  }
  const next = clone(session);
  next.places[actorId] = placeId;
  return boundary({
    ok: true,
    reason: null,
    session: next,
    actor_id: actorId,
    place_id: placeId,
    place: placeId,
    from: place,
  });
}

export function writeCampusToday(session, {
  actorId,
  body = '',
  now = new Date().toISOString(),
} = {}) {
  if (!session || session.journey_id !== CAMPUS_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if ((session.places[actorId] || 'outside') !== CAMPUS_MY_WAIKE) {
    return boundary({ ok: false, reason: 'not_in_my_waike', actor_id: actorId ?? null });
  }
  if (actorId !== session.owner_id) {
    return boundary({ ok: false, reason: 'presence_is_not_activity', actor_id: actorId, place_id: CAMPUS_MY_WAIKE });
  }
  const text = String(body || '').trim();
  if (text.length < 8) {
    return boundary({ ok: false, reason: 'insufficient_today_item', required_chars: 8 });
  }
  const next = clone(session);
  stamp(next, now);
  next.today_items[actorId] = [
    ...(next.today_items[actorId] || []),
    { owner_id: actorId, body: text, created_at: now, visibility: 'private' },
  ];
  return boundary({
    ok: true,
    reason: null,
    session: next,
    actor_id: actorId,
    place_id: CAMPUS_MY_WAIKE,
    private_item_bodies: null,
  });
}

export function readCampusToday(session, { actorId, subjectId } = {}) {
  if (!session || session.journey_id !== CAMPUS_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  const subject = subjectId || session.owner_id;
  if (!actorId || actorId !== subject || actorId !== session.owner_id) {
    return boundary({
      ok: true,
      reason: null,
      actor_id: actorId ?? null,
      subject_id: subject,
      private_items_visible: false,
      items: [],
    });
  }
  return boundary({
    ok: true,
    reason: null,
    actor_id: actorId,
    subject_id: subject,
    private_items_visible: true,
    items: clone(session.today_items[subject] || []),
  });
}

export function performCampusMedia(session, {
  actorId,
  action,
  now = new Date().toISOString(),
} = {}) {
  if (!session || session.journey_id !== CAMPUS_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if ((session.places[actorId] || 'outside') !== CAMPUS_MEDIA) {
    return boundary({ ok: false, reason: 'not_in_media_center', actor_id: actorId ?? null });
  }
  if (!MEDIA_ACTIONS.has(action)) {
    return boundary({ ok: false, reason: 'unknown_activity', action: action ?? null });
  }
  if (actorId !== session.owner_id) {
    return boundary({
      ok: false,
      reason: 'presence_is_not_activity',
      actor_id: actorId,
      place_id: CAMPUS_MEDIA,
      action,
    });
  }
  const next = clone(session);
  stamp(next, now);
  if (action === 'record_session') {
    next.recordings.push({
      owner_id: actorId,
      published: false,
      external_launch: false,
      today_bodies: null,
      created_at: now,
    });
  } else if (next.recordings.length === 0) {
    return boundary({ ok: false, reason: 'recording_required', actor_id: actorId });
  } else {
    next.recordings[next.recordings.length - 1] = {
      ...next.recordings[next.recordings.length - 1],
      published: true,
      external_launch: false,
      today_bodies: null,
      published_at: now,
    };
  }
  return boundary({
    ok: true,
    reason: null,
    session: next,
    actor_id: actorId,
    place_id: CAMPUS_MEDIA,
    action,
    external_launch: false,
    private_item_bodies: null,
  });
}

export function revokeCampusVisit(session, {
  ownerId,
  visitorId,
  now = new Date().toISOString(),
} = {}) {
  if (!session || session.journey_id !== CAMPUS_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if (!ownerId || ownerId !== session.owner_id) return boundary({ ok: false, reason: 'owner_required' });
  if (!visitorId) return boundary({ ok: false, reason: 'visitor_required' });
  const next = clone(session);
  const ejectedFrom = next.places[visitorId] || 'outside';
  next.commons_visitors = next.commons_visitors.filter((id) => id !== visitorId);
  for (const roomId of studyIds(next)) {
    next.study_rooms[roomId].acl = next.study_rooms[roomId].acl.filter((id) => id !== visitorId);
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
    private_item_bodies: null,
  });
}

export function leaveCampus(session, { actorId, now = new Date().toISOString() } = {}) {
  if (!session || session.journey_id !== CAMPUS_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if (!actorId) return boundary({ ok: false, reason: 'actor_required' });
  const from = session.places[actorId] || 'outside';
  if (from === 'outside') return boundary({ ok: false, reason: 'already_outside', actor_id: actorId });
  if (from !== CAMPUS_THRESHOLD) {
    return boundary({ ok: false, reason: 'leave_from_academic_center_only', actor_id: actorId, place: from });
  }
  const next = clone(session);
  next.places[actorId] = 'outside';
  next.return_receipt = {
    to: 'commons',
    from,
    actor_id: actorId,
    private_item_bodies: null,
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
