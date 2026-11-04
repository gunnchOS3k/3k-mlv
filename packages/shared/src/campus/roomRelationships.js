/**
 * CAMP-03: public, intake, class, lab, quiet, staff, and storage stay distinct.
 * Public actors cannot enter staff or storage rooms. This is a catalog access
 * rule, not an actual spatial walkthrough.
 */

import { campusBySlug } from './model.js';

export const CAMP03_PACKET_REQUIREMENT_ID = 'CAMP-03';

/** Source briefs named by the fidelity packet. Gaza and Graham stay outside this rule. */
export const CAMP03_SOURCE_SLUGS = Object.freeze(['gary', 'ghana', 'guyana', 'germany', 'geelong']);

export const CAMP03_OPEN_ROLES = Object.freeze(['public', 'intake', 'class', 'lab', 'quiet']);
export const CAMP03_RESTRICTED_ROLES = Object.freeze(['staff', 'storage']);

const OPEN = new Set(CAMP03_OPEN_ROLES);
const RESTRICTED = new Set(CAMP03_RESTRICTED_ROLES);

export function classifyRoomRelationship(room) {
  const key = String(room?.key || '');
  if (!key) return null;
  if (/STORAGE|DEPOT/.test(key)) return 'storage';
  if (/STAFF|MENTOR_WORKSPACE|PARTNER_MEETING|EMPLOYER_PROJECT_BRIEFING|INDUSTRY_PROJECT_BRIEFING/.test(key)) {
    return 'staff';
  }
  if (/QUIET/.test(key)) return 'quiet';
  if (/HELP_DESK|DEVICE_BAR|DEVICE_HELP/.test(key)) return 'intake';
  if (/CLASSROOM|LEARNING_HUB|LECTURE|APPRENTICESHIP|CAREER_|HYBRID_LEARNING|TECHNICAL_DOCUMENTATION/.test(key)) {
    return 'class';
  }
  if (/LAB|CART|STUDIO|WORKSTATION|TWIN_OPS|DIGITAL_TWIN/.test(key)) return 'lab';
  if (/COMMUNITY|PUBLIC_|PRESENTATION|SHOWCASE|GALLERY|LOUNGE|MEDIA_SOCIAL|EVENT_SPACE/.test(key)) {
    return 'public';
  }
  return null;
}

function findCatalogRoom(campus, roomKey) {
  for (const phase of campus.phases) {
    const rooms = campus.rooms[phase.token] || [];
    const room = rooms.find((candidate) => candidate.key === roomKey);
    if (room) return { room, phase: phase.id, phase_token: phase.token };
  }
  return null;
}

function boundary(extra) {
  return {
    packet_requirement_id: CAMP03_PACKET_REQUIREMENT_ID,
    actual_walkthrough: false,
    HUMAN: false,
    RC2: false,
    V1: false,
    ...extra,
  };
}

export function summarizeCampusRoomRelationships(campusSlug) {
  if (!CAMP03_SOURCE_SLUGS.includes(campusSlug)) {
    return boundary({
      ok: false,
      reason: 'outside_camp03_source_campuses',
      campus_slug: campusSlug,
    });
  }
  const campus = campusBySlug(campusSlug);
  if (!campus) {
    return boundary({ ok: false, reason: 'campus_missing', campus_slug: campusSlug });
  }
  const counts = Object.fromEntries([...CAMP03_OPEN_ROLES, ...CAMP03_RESTRICTED_ROLES].map((role) => [role, 0]));
  const unclassified = [];
  for (const phase of campus.phases) {
    for (const room of campus.rooms[phase.token] || []) {
      const relationship = classifyRoomRelationship(room);
      if (!relationship) unclassified.push(room.key);
      else counts[relationship] += 1;
    }
  }
  const missing = Object.entries(counts).filter(([, count]) => count < 1).map(([role]) => role);
  if (unclassified.length || missing.length) {
    return boundary({
      ok: false,
      reason: unclassified.length ? 'unclassified_room_relationship' : 'relationship_role_missing',
      campus_slug: campusSlug,
      unclassified,
      missing_roles: missing,
      counts,
    });
  }
  return boundary({
    ok: true,
    reason: null,
    campus_slug: campusSlug,
    unclassified,
    missing_roles: missing,
    counts,
  });
}

export function evaluatePublicRoomRelationshipAccess({
  campusSlug,
  roomKey,
  actorRole,
  bypassRestricted = false,
} = {}) {
  if (!CAMP03_SOURCE_SLUGS.includes(campusSlug)) {
    return boundary({
      ok: false,
      reason: 'outside_camp03_source_campuses',
      campus_slug: campusSlug ?? null,
      room_key: roomKey ?? null,
    });
  }
  const campus = campusBySlug(campusSlug);
  const located = campus ? findCatalogRoom(campus, roomKey) : null;
  if (!located) {
    return boundary({
      ok: false,
      reason: 'room_not_in_catalog',
      campus_slug: campusSlug,
      room_key: roomKey ?? null,
    });
  }
  const relationship = classifyRoomRelationship(located.room);
  if (!relationship) {
    return boundary({
      ok: false,
      reason: 'unclassified_room_relationship',
      campus_slug: campusSlug,
      room_key: roomKey,
      phase_token: located.phase_token,
    });
  }
  const restricted = RESTRICTED.has(relationship);
  if (actorRole === 'public' && (restricted || bypassRestricted === true)) {
    return boundary({
      ok: false,
      reason: 'public_cannot_bypass_restricted_room',
      campus_slug: campusSlug,
      room_key: roomKey,
      relationship,
      phase_token: located.phase_token,
      restricted,
    });
  }
  if (actorRole === 'public' && OPEN.has(relationship)) {
    return boundary({
      ok: true,
      reason: null,
      campus_slug: campusSlug,
      room_key: roomKey,
      relationship,
      phase_token: located.phase_token,
      restricted: false,
    });
  }
  if (actorRole === 'staff' && (OPEN.has(relationship) || restricted)) {
    return boundary({
      ok: true,
      reason: null,
      campus_slug: campusSlug,
      room_key: roomKey,
      relationship,
      phase_token: located.phase_token,
      restricted,
    });
  }
  return boundary({
    ok: false,
    reason: 'actor_role_not_recognized',
    campus_slug: campusSlug,
    room_key: roomKey,
    relationship,
    phase_token: located.phase_token,
  });
}
