/**
 * UX-03 / MLV-01: local My WAIKE learner-session handoff.
 *
 * The owner can start, save, and return one session record while standing in
 * My WAIKE. The record points at a catalog track on the pinned WAIKE 0c348cf
 * pathway crosswalk. It does not call /api/v1/mlv/consumer-summary, does not
 * invoke device-os run_session, and does not write a gradebook. The crosswalk
 * writer flag full_18 is not acceptance and is not copied onto the learner.
 */

import {
  CAMPUS_MY_WAIKE,
  CAMPUS_THRESHOLD,
  CAMPUS_VISITOR_JOURNEY_ID,
} from './campusVisitorJourney.js';

export const UX03_PACKET_REQUIREMENT_ID = 'UX-03';
export const WAIKE_LEARNER_SESSION_ID = 'campus.my_waike.learner_session';
export const WAIKE_LEARNER_SESSION_SCHEMA = 'mlv.waike.learner_session_record/v1';
export const WAIKE_SOURCE_REVISION = '0c348cfba22ff7624ae8a6e474321c2ecf9475bd';
export const WAIKE_SOURCE_TIP = '0c348cf';
export const WAIKE_CROSSWALK_SCHEMA = 'mlv_waike_pathway_crosswalk_v1';
export const WAIKE_CONSUMER_SUMMARY_ENDPOINT = '/api/v1/mlv/consumer-summary';

const OPEN_PHASES = new Set(['started', 'saved', 'resumed']);
const RESUMABLE_PHASES = new Set(['saved', 'returned']);
const RECORD_KEYS = Object.freeze([
  'schema',
  'session_id',
  'phase',
  'catalog_track_id',
  'digital_rc_course_id',
  'learner_id',
  'campus_slug',
  'waike_source_revision',
  'waike_source_tip',
  'live_endpoint_called',
  'consumer_summary_endpoint',
  'gradebook_written',
  'grades',
  'progress_pct',
  'instructional_completeness_claimed',
  'full_18_accepted',
  'writer_full_18_flag_seen',
  'waike_runtime_invoked',
  'device_os_run_session_invoked',
  'started_at',
  'saved_at',
  'resumed_at',
  'returned_at',
  'return_place',
]);

const GRADEBOOK_KEYS = new Set(['grades', 'grade', 'score', 'progress_pct', 'pct']);
const RESTRICTED_KEYS = new Set([
  'answer_keys',
  'courses',
  'due_soon',
  'continue_learning',
  'display_name',
  'recent_feedback_count',
  'upcoming_count',
  'instructor_only_materials',
  'tokens_or_passwords',
  'other_learners',
]);

function boundary(extra) {
  return {
    packet_requirement_id: UX03_PACKET_REQUIREMENT_ID,
    ledger_ticket_id: 'MLV-01',
    journey_id: WAIKE_LEARNER_SESSION_ID,
    actual_walkthrough: false,
    deployed: false,
    HUMAN: false,
    RC2: false,
    V1: false,
    live_endpoint_called: false,
    gradebook_written: false,
    waike_runtime_invoked: false,
    device_os_run_session_invoked: false,
    consumer_summary_endpoint: null,
    ...extra,
  };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function injectedReason(input) {
  if (!input || typeof input !== 'object') return null;
  for (const key of Object.keys(input)) {
    if (GRADEBOOK_KEYS.has(key)) return 'gradebook_not_in_contract';
    if (RESTRICTED_KEYS.has(key)) return 'restricted_waike_field';
    if (key === 'live_endpoint_called' || key === 'consumer_summary_endpoint') {
      return 'live_endpoint_not_called';
    }
  }
  return null;
}

function campusSession(session) {
  if (!session || session.journey_id !== CAMPUS_VISITOR_JOURNEY_ID) {
    return boundary({ ok: false, reason: 'invalid_session' });
  }
  return null;
}

function ownerInMyWaike(session, actorId) {
  if (!actorId) return boundary({ ok: false, reason: 'actor_required' });
  if (actorId !== session.owner_id) {
    return boundary({
      ok: false,
      reason: 'owner_required',
      actor_id: actorId,
      my_waike_opened: false,
    });
  }
  const place = session.places?.[actorId] || 'outside';
  if (place !== CAMPUS_MY_WAIKE) {
    return boundary({
      ok: false,
      reason: 'not_in_my_waike',
      actor_id: actorId,
      place,
    });
  }
  return null;
}

function validateCrosswalk(crosswalk) {
  if (!crosswalk || typeof crosswalk !== 'object') {
    return boundary({ ok: false, reason: 'crosswalk_required' });
  }
  if (crosswalk.schema !== WAIKE_CROSSWALK_SCHEMA) {
    return boundary({ ok: false, reason: 'crosswalk_schema_mismatch' });
  }
  if (crosswalk.waike_published_tip !== WAIKE_SOURCE_TIP) {
    return boundary({
      ok: false,
      reason: 'waike_tip_drift',
      waike_source_tip: crosswalk.waike_published_tip ?? null,
      expected_tip: WAIKE_SOURCE_TIP,
    });
  }
  if (crosswalk.counts?.catalog_track_ids !== 18 || !Array.isArray(crosswalk.rows)) {
    return boundary({ ok: false, reason: 'crosswalk_catalog_incomplete' });
  }
  if (crosswalk.counts.full_18_course_digital_rc_flag !== true) {
    return boundary({ ok: false, reason: 'writer_full_18_flag_mismatch' });
  }
  return null;
}

function trackRow(crosswalk, catalogTrackId) {
  const invalid = validateCrosswalk(crosswalk);
  if (invalid) return invalid;
  if (!catalogTrackId || typeof catalogTrackId !== 'string') {
    return boundary({ ok: false, reason: 'track_required' });
  }
  const row = crosswalk.rows.find((item) => item?.catalog_track_id === catalogTrackId);
  if (!row) {
    return boundary({
      ok: false,
      reason: 'unknown_waike_track',
      catalog_track_id: catalogTrackId,
    });
  }
  if (row.digital_rc_present !== true || typeof row.digital_rc_course_id !== 'string') {
    return boundary({
      ok: false,
      reason: 'track_not_on_pinned_crosswalk',
      catalog_track_id: catalogTrackId,
    });
  }
  if (row.instructional_completeness_claimed === true) {
    return boundary({
      ok: false,
      reason: 'instructional_completeness_not_claimed',
      catalog_track_id: catalogTrackId,
    });
  }
  return { ok: true, row };
}

function honestRecord(record) {
  if (!record || record.schema !== WAIKE_LEARNER_SESSION_SCHEMA) {
    return boundary({ ok: false, reason: 'invalid_learner_record' });
  }
  const keys = Object.keys(record);
  if (keys.length !== RECORD_KEYS.length || RECORD_KEYS.some((key) => !keys.includes(key))) {
    return boundary({ ok: false, reason: 'learner_record_shape_mismatch' });
  }
  if (record.waike_source_revision !== WAIKE_SOURCE_REVISION || record.waike_source_tip !== WAIKE_SOURCE_TIP) {
    return boundary({ ok: false, reason: 'waike_tip_drift' });
  }
  if (
    record.live_endpoint_called !== false
    || record.consumer_summary_endpoint !== null
    || record.gradebook_written !== false
    || record.grades !== null
    || record.progress_pct !== null
    || record.instructional_completeness_claimed !== false
    || record.full_18_accepted !== false
    || record.waike_runtime_invoked !== false
    || record.device_os_run_session_invoked !== false
  ) {
    return boundary({ ok: false, reason: 'learner_record_overclaims' });
  }
  if (record.writer_full_18_flag_seen !== true) {
    return boundary({ ok: false, reason: 'writer_flag_not_recorded' });
  }
  return null;
}

function blankRecord(session, row, now) {
  return {
    schema: WAIKE_LEARNER_SESSION_SCHEMA,
    session_id: `mlv-waike:${session.owner_id}:${row.catalog_track_id}:${now}`,
    phase: 'started',
    catalog_track_id: row.catalog_track_id,
    digital_rc_course_id: row.digital_rc_course_id,
    learner_id: session.owner_id,
    campus_slug: session.campus_slug,
    waike_source_revision: WAIKE_SOURCE_REVISION,
    waike_source_tip: WAIKE_SOURCE_TIP,
    live_endpoint_called: false,
    consumer_summary_endpoint: null,
    gradebook_written: false,
    grades: null,
    progress_pct: null,
    instructional_completeness_claimed: false,
    full_18_accepted: false,
    writer_full_18_flag_seen: true,
    waike_runtime_invoked: false,
    device_os_run_session_invoked: false,
    started_at: now,
    saved_at: null,
    resumed_at: null,
    returned_at: null,
    return_place: null,
  };
}

export function startWaikeLearnerSession(session, input = {}) {
  const rejected = injectedReason(input);
  if (rejected) return boundary({ ok: false, reason: rejected });
  const invalid = campusSession(session);
  if (invalid) return invalid;
  const placed = ownerInMyWaike(session, input.actorId);
  if (placed) return placed;
  const found = trackRow(input.crosswalk, input.catalogTrackId);
  if (found.ok !== true) return found;
  const existing = session.learner_session;
  if (existing && OPEN_PHASES.has(existing.phase)) {
    return boundary({
      ok: false,
      reason: 'learner_session_open',
      session_id: existing.session_id,
      phase: existing.phase,
    });
  }
  const now = input.now || new Date().toISOString();
  const next = clone(session);
  const record = blankRecord(next, found.row, now);
  next.learner_session = record;
  return boundary({
    ok: true,
    reason: null,
    session: next,
    learner_session: record,
    actor_id: input.actorId,
    place_id: CAMPUS_MY_WAIKE,
    catalog_track_id: record.catalog_track_id,
    full_18_accepted: false,
  });
}

export function saveWaikeLearnerSession(session, input = {}) {
  const rejected = injectedReason(input);
  if (rejected) return boundary({ ok: false, reason: rejected });
  const invalid = campusSession(session);
  if (invalid) return invalid;
  const placed = ownerInMyWaike(session, input.actorId);
  if (placed) return placed;
  const existing = session.learner_session;
  if (!existing || (existing.phase !== 'started' && existing.phase !== 'resumed')) {
    return boundary({
      ok: false,
      reason: 'learner_session_not_started',
      phase: existing?.phase ?? null,
    });
  }
  const shape = honestRecord(existing);
  if (shape) return shape;
  const now = input.now || new Date().toISOString();
  const next = clone(session);
  next.learner_session = {
    ...existing,
    phase: 'saved',
    saved_at: now,
  };
  const serialized = JSON.stringify(next.learner_session);
  next.learner_session_serialized = serialized;
  return boundary({
    ok: true,
    reason: null,
    session: next,
    learner_session: next.learner_session,
    serialized,
    actor_id: input.actorId,
    place_id: CAMPUS_MY_WAIKE,
    grades: null,
    progress_pct: null,
  });
}

export function returnFromWaikeLearnerSession(session, input = {}) {
  const rejected = injectedReason(input);
  if (rejected) return boundary({ ok: false, reason: rejected });
  const invalid = campusSession(session);
  if (invalid) return invalid;
  const placed = ownerInMyWaike(session, input.actorId);
  if (placed) return placed;
  const existing = session.learner_session;
  if (!existing || existing.phase !== 'saved') {
    return boundary({
      ok: false,
      reason: 'save_before_return',
      phase: existing?.phase ?? null,
    });
  }
  const shape = honestRecord(existing);
  if (shape) return shape;
  const now = input.now || new Date().toISOString();
  const next = clone(session);
  next.places[input.actorId] = CAMPUS_THRESHOLD;
  next.learner_session = {
    ...existing,
    phase: 'returned',
    returned_at: now,
    return_place: CAMPUS_THRESHOLD,
  };
  const returnReceipt = {
    to: CAMPUS_THRESHOLD,
    from: CAMPUS_MY_WAIKE,
    actor_id: input.actorId,
    session_id: next.learner_session.session_id,
    catalog_track_id: next.learner_session.catalog_track_id,
    waike_source_revision: WAIKE_SOURCE_REVISION,
    live_endpoint_called: false,
    gradebook_written: false,
    grades: null,
    progress_pct: null,
    today_bodies: null,
    created_at: now,
  };
  next.learner_session_serialized = JSON.stringify(next.learner_session);
  next.waike_return_receipt = returnReceipt;
  return boundary({
    ok: true,
    reason: null,
    session: next,
    learner_session: next.learner_session,
    serialized: next.learner_session_serialized,
    return_receipt: returnReceipt,
    actor_id: input.actorId,
    place: CAMPUS_THRESHOLD,
  });
}

export function resumeWaikeLearnerSession(session, serialized, input = {}) {
  const rejected = injectedReason(input);
  if (rejected) return boundary({ ok: false, reason: rejected });
  const invalid = campusSession(session);
  if (invalid) return invalid;
  const placed = ownerInMyWaike(session, input.actorId);
  if (placed) return placed;
  let parsed;
  try {
    parsed = typeof serialized === 'string' ? JSON.parse(serialized) : serialized;
  } catch {
    return boundary({ ok: false, reason: 'learner_record_unreadable' });
  }
  const shape = honestRecord(parsed);
  if (shape) return shape;
  if (!RESUMABLE_PHASES.has(parsed.phase)) {
    return boundary({ ok: false, reason: 'learner_session_not_resumable', phase: parsed.phase });
  }
  if (parsed.learner_id !== input.actorId || parsed.learner_id !== session.owner_id) {
    return boundary({ ok: false, reason: 'learner_mismatch', actor_id: input.actorId });
  }
  if (parsed.campus_slug !== session.campus_slug) {
    return boundary({ ok: false, reason: 'campus_mismatch' });
  }
  const now = input.now || new Date().toISOString();
  const next = clone(session);
  next.learner_session = {
    ...parsed,
    phase: 'resumed',
    resumed_at: now,
  };
  return boundary({
    ok: true,
    reason: null,
    session: next,
    learner_session: next.learner_session,
    actor_id: input.actorId,
    place_id: CAMPUS_MY_WAIKE,
    session_id: parsed.session_id,
    grades: null,
    progress_pct: null,
    full_18_accepted: false,
  });
}
