/**
 * UX-04 / MLV-01: Gallery Pavilion admission stays separate from My Gallery
 * and from explicit publish. Commons pavilion admission opens the lobby and
 * public wings only. Drafts stay in My Gallery until the owner confirms a
 * wing publish. Campus and Home are not opened from here. This is a contract,
 * not a walkthrough and not a deployed-site claim.
 */

import {
  createMyGalleryAsset,
  publicGalleryAssets,
  publishGalleryAsset,
} from './privacy.js';

export const UX04_PACKET_REQUIREMENT_ID = 'UX-04';
export const GALLERY_VISITOR_JOURNEY_ID = 'gallery.pavilion.visitor';

export const GALLERY_LOBBY = 'gallery-lobby';
export const GALLERY_PUBLIC_WINGS = Object.freeze([
  'gallery-local',
  'gallery-institution',
  'gallery-exchange',
  'gallery-public',
]);
export const GALLERY_MINE = 'gallery-mine';

const OPEN_PLACES = new Set([GALLERY_LOBBY, ...GALLERY_PUBLIC_WINGS, GALLERY_MINE]);
const CAMPUS_PLACES = new Set([
  'academic-center',
  'library',
  'lecture-hall',
  'atlas',
  'media-center',
  'my-waike',
  'study-a',
  'study-b',
]);
const HOME_PLACES = new Set([
  'home-yard',
  'home-living',
  'home-media',
  'home-office',
  'home-bedroom',
]);

const WING_ZONES = Object.freeze({
  'gallery-local': 'local_culture',
  'gallery-institution': 'rotating_institution',
  'gallery-exchange': 'exchange_7gc',
  'gallery-public': 'public_community',
  'gallery-mine': 'my_gallery',
});

function boundary(extra) {
  return {
    packet_requirement_id: UX04_PACKET_REQUIREMENT_ID,
    ledger_ticket_id: 'MLV-01',
    actual_walkthrough: false,
    deployed: false,
    HUMAN: false,
    RC2: false,
    V1: false,
    campus_opened: false,
    home_opened: false,
    ...extra,
  };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function stamp(session, now) {
  session.updated_at = now;
  session.packet_requirement_id = UX04_PACKET_REQUIREMENT_ID;
  session.actual_walkthrough = false;
  session.deployed = false;
  session.HUMAN = false;
  session.RC2 = false;
  session.V1 = false;
  session.campus_opened = false;
  session.home_opened = false;
  return session;
}

function admitted(session, actorId) {
  return actorId === session.owner_id || session.commons_visitors.includes(actorId);
}

function publicWingsForVisitor(session, actorId) {
  if (actorId === session.owner_id) {
    return [GALLERY_LOBBY, ...GALLERY_PUBLIC_WINGS, GALLERY_MINE];
  }
  if (session.commons_visitors.includes(actorId)) {
    return [GALLERY_LOBBY, ...GALLERY_PUBLIC_WINGS];
  }
  return [];
}

function assetSummary(node) {
  if (!node) return null;
  return {
    id: node.id,
    name: node.name,
    visibility: node.visibility,
    gallery_zone: node.metadata?.gallery_zone ?? null,
    published: node.metadata?.published === true,
  };
}

export function createGalleryShellSession({ ownerId, now = new Date().toISOString() } = {}) {
  if (!ownerId) return boundary({ ok: false, reason: 'owner_required' });
  return boundary({
    ok: true,
    session: {
      journey_id: GALLERY_VISITOR_JOURNEY_ID,
      packet_requirement_id: UX04_PACKET_REQUIREMENT_ID,
      ledger_ticket_id: 'MLV-01',
      owner_id: ownerId,
      created_at: now,
      updated_at: now,
      actual_walkthrough: false,
      deployed: false,
      HUMAN: false,
      RC2: false,
      V1: false,
      campus_opened: false,
      home_opened: false,
      saved: false,
      resumed: false,
      places: { [ownerId]: 'outside' },
      commons_visitors: [],
      assets: [],
      return_receipt: null,
    },
  });
}

export function admitGalleryVisitor(session, {
  ownerId,
  visitorId,
  now = new Date().toISOString(),
} = {}) {
  if (!session || session.journey_id !== GALLERY_VISITOR_JOURNEY_ID) {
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
    admitted_places: [GALLERY_LOBBY, ...GALLERY_PUBLIC_WINGS],
    my_gallery_opened: false,
  });
}

export function enterGalleryPlace(session, { actorId, placeId, bypassGrant = false } = {}) {
  if (!session || session.journey_id !== GALLERY_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if (!actorId) return boundary({ ok: false, reason: 'actor_required' });
  if (CAMPUS_PLACES.has(placeId)) {
    return boundary({
      ok: false,
      reason: 'gallery_admission_does_not_open_campus',
      actor_id: actorId,
      place_id: placeId,
      campus_opened: false,
    });
  }
  if (HOME_PLACES.has(placeId)) {
    return boundary({
      ok: false,
      reason: 'gallery_admission_does_not_open_home',
      actor_id: actorId,
      place_id: placeId,
      home_opened: false,
    });
  }
  if (!OPEN_PLACES.has(placeId)) {
    return boundary({ ok: false, reason: 'unknown_place', place_id: placeId ?? null });
  }
  if (actorId !== session.owner_id && bypassGrant === true) {
    return boundary({
      ok: false,
      reason: 'visitor_cannot_bypass_gallery_grant',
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
  if (placeId === GALLERY_MINE && actorId !== session.owner_id) {
    return boundary({
      ok: false,
      reason: 'commons_admission_does_not_open_my_gallery',
      actor_id: actorId,
      place_id: placeId,
      my_gallery_opened: false,
    });
  }
  const allowed = publicWingsForVisitor(session, actorId);
  if (!allowed.includes(placeId)) {
    return boundary({
      ok: false,
      reason: 'gallery_grant_required',
      actor_id: actorId,
      place_id: placeId,
    });
  }
  const place = session.places[actorId] || 'outside';
  if (placeId === GALLERY_LOBBY) {
    if (place !== 'outside' && !OPEN_PLACES.has(place)) {
      return boundary({
        ok: false,
        reason: 'return_to_gallery_lobby_before_sibling',
        actor_id: actorId,
        place_id: placeId,
        place,
      });
    }
    if (place !== 'outside' && place !== GALLERY_LOBBY && !GALLERY_PUBLIC_WINGS.includes(place) && place !== GALLERY_MINE) {
      return boundary({
        ok: false,
        reason: 'return_to_gallery_lobby_before_sibling',
        actor_id: actorId,
        place_id: placeId,
        place,
      });
    }
    const next = clone(session);
    next.places[actorId] = GALLERY_LOBBY;
    return boundary({
      ok: true,
      reason: null,
      session: next,
      actor_id: actorId,
      place_id: placeId,
      place: GALLERY_LOBBY,
      from: place,
    });
  }
  if (place === 'outside') {
    return boundary({
      ok: false,
      reason: 'cross_lobby_threshold_first',
      actor_id: actorId,
      place_id: placeId,
      place,
    });
  }
  if (place !== GALLERY_LOBBY) {
    return boundary({
      ok: false,
      reason: 'return_to_gallery_lobby_before_sibling',
      actor_id: actorId,
      place_id: placeId,
      place,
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

export function createGalleryDraft(session, {
  actorId,
  name,
  mimeType,
  body = '',
  now = new Date().toISOString(),
} = {}) {
  if (!session || session.journey_id !== GALLERY_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if ((session.places[actorId] || 'outside') !== GALLERY_MINE) {
    return boundary({ ok: false, reason: 'not_in_my_gallery', actor_id: actorId ?? null });
  }
  if (actorId !== session.owner_id) {
    return boundary({
      ok: false,
      reason: 'presence_is_not_activity',
      actor_id: actorId,
      place_id: GALLERY_MINE,
    });
  }
  const text = String(body || '').trim();
  if (text.length < 8) {
    return boundary({ ok: false, reason: 'insufficient_draft_body', required_chars: 8 });
  }
  const created = createMyGalleryAsset({
    ownerId: actorId,
    name: name || 'gallery-draft.txt',
    mimeType: mimeType || 'text/plain',
    extra: { id: `draft-${session.assets.length + 1}-${actorId}` },
  });
  if (!created.ok) return boundary({ ok: false, reason: created.reason || 'draft_failed' });
  const node = {
    ...created.node,
    metadata: {
      ...(created.node.metadata || {}),
      draft_body: text,
    },
  };
  const next = clone(session);
  stamp(next, now);
  next.assets.push(node);
  return boundary({
    ok: true,
    reason: null,
    session: next,
    actor_id: actorId,
    place_id: GALLERY_MINE,
    asset_id: node.id,
    private_asset_bodies: null,
    published: false,
  });
}

export function publishGalleryDraft(session, {
  actorId,
  assetId,
  wing,
  confirmed = false,
  now = new Date().toISOString(),
} = {}) {
  if (!session || session.journey_id !== GALLERY_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if ((session.places[actorId] || 'outside') !== GALLERY_MINE) {
    return boundary({ ok: false, reason: 'not_in_my_gallery', actor_id: actorId ?? null });
  }
  if (actorId !== session.owner_id) {
    return boundary({
      ok: false,
      reason: 'presence_is_not_activity',
      actor_id: actorId,
      place_id: GALLERY_MINE,
    });
  }
  const index = session.assets.findIndex((item) => item.id === assetId);
  if (index < 0) return boundary({ ok: false, reason: 'asset_not_found', asset_id: assetId ?? null });
  const zone = WING_ZONES[wing];
  if (!zone || zone === 'my_gallery') {
    return boundary({ ok: false, reason: 'public_wing_required', wing: wing ?? null });
  }
  const published = publishGalleryAsset(session.assets[index], { confirmed, wing: zone });
  if (!published.ok) return boundary({ ok: false, reason: published.reason || 'publish_denied' });
  const next = clone(session);
  stamp(next, now);
  next.assets[index] = published.node;
  return boundary({
    ok: true,
    reason: null,
    session: next,
    actor_id: actorId,
    place_id: GALLERY_MINE,
    asset_id: published.node.id,
    gallery_zone: published.node.metadata?.gallery_zone ?? null,
    published: published.node.metadata?.published === true,
    private_asset_bodies: null,
  });
}

export function browseGalleryWing(session, { actorId, wingId } = {}) {
  if (!session || session.journey_id !== GALLERY_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if (!GALLERY_PUBLIC_WINGS.includes(wingId)) {
    return boundary({ ok: false, reason: 'public_wing_required', wing_id: wingId ?? null });
  }
  if ((session.places[actorId] || 'outside') !== wingId) {
    return boundary({ ok: false, reason: 'not_in_wing', actor_id: actorId ?? null, wing_id: wingId });
  }
  const zone = WING_ZONES[wingId];
  const visible = publicGalleryAssets(session.assets).filter(
    (node) => node.metadata?.gallery_zone === zone,
  );
  return boundary({
    ok: true,
    reason: null,
    actor_id: actorId,
    wing_id: wingId,
    gallery_zone: zone,
    private_asset_bodies: null,
    assets: visible.map(assetSummary),
    presence_published: false,
  });
}

export function readMyGalleryAssets(session, { actorId } = {}) {
  if (!session || session.journey_id !== GALLERY_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if (actorId !== session.owner_id) {
    return boundary({
      ok: true,
      reason: null,
      actor_id: actorId ?? null,
      private_assets_visible: false,
      assets: [],
    });
  }
  const mine = session.assets.filter((node) => node.metadata?.gallery_zone === 'my_gallery' || node.metadata?.published !== true);
  return boundary({
    ok: true,
    reason: null,
    actor_id: actorId,
    private_assets_visible: true,
    assets: mine.map((node) => ({
      ...assetSummary(node),
      draft_body: node.metadata?.draft_body ?? null,
    })),
  });
}

export function saveGallerySession(session, { now = new Date().toISOString() } = {}) {
  if (!session || session.journey_id !== GALLERY_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  const next = clone(session);
  next.saved = true;
  stamp(next, now);
  return boundary({ ok: true, reason: null, session: next, serialized: JSON.stringify(next) });
}

export function resumeGallerySession(serialized, { actorId, now = new Date().toISOString() } = {}) {
  let parsed;
  try {
    parsed = typeof serialized === 'string' ? JSON.parse(serialized) : serialized;
  } catch {
    return boundary({ ok: false, reason: 'unreadable_save' });
  }
  if (!parsed?.saved || parsed.journey_id !== GALLERY_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'not_saved' });
  }
  if (!actorId || actorId !== parsed.owner_id) {
    return boundary({ ok: false, reason: 'owner_resume_required', private_assets_visible: false, assets: [] });
  }
  const session = clone(parsed);
  session.resumed = true;
  stamp(session, now);
  return boundary({ ok: true, reason: null, session, place: session.places[actorId] || 'outside' });
}

export function revokeGalleryVisit(session, {
  ownerId,
  visitorId,
  now = new Date().toISOString(),
} = {}) {
  if (!session || session.journey_id !== GALLERY_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if (!ownerId || ownerId !== session.owner_id) return boundary({ ok: false, reason: 'owner_required' });
  if (!visitorId) return boundary({ ok: false, reason: 'visitor_required' });
  const next = clone(session);
  const ejectedFrom = next.places[visitorId] || 'outside';
  next.commons_visitors = next.commons_visitors.filter((id) => id !== visitorId);
  next.places[visitorId] = 'outside';
  stamp(next, now);
  return boundary({
    ok: true,
    reason: null,
    session: next,
    visitor_id: visitorId,
    ejected_from: ejectedFrom,
    place: 'outside',
    private_asset_bodies: null,
  });
}

export function leaveGallery(session, { actorId, now = new Date().toISOString() } = {}) {
  if (!session || session.journey_id !== GALLERY_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  if (!actorId) return boundary({ ok: false, reason: 'actor_required' });
  const from = session.places[actorId] || 'outside';
  if (from === 'outside') return boundary({ ok: false, reason: 'already_outside', actor_id: actorId });
  if (from !== GALLERY_LOBBY) {
    return boundary({ ok: false, reason: 'leave_from_gallery_lobby_only', actor_id: actorId, place: from });
  }
  const next = clone(session);
  next.places[actorId] = 'outside';
  next.return_receipt = {
    to: 'commons',
    from,
    actor_id: actorId,
    private_asset_bodies: null,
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
