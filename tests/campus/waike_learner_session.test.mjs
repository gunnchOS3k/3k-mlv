import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  CAMPUS_MY_WAIKE,
  CAMPUS_THRESHOLD,
  WAIKE_CONSUMER_SUMMARY_ENDPOINT,
  WAIKE_SOURCE_REVISION,
  WAIKE_SOURCE_TIP,
  createCampusShellSession,
  enterCampusPlace,
  resumeWaikeLearnerSession,
  returnFromWaikeLearnerSession,
  saveWaikeLearnerSession,
  startWaikeLearnerSession,
  writeCampusToday,
} from '../../packages/shared/src/campus/index.js';

const OWNER = 'owner-waike-1';
const VISITOR = 'visitor-waike-2';
const NOW = '2026-11-04T18:05:00.000Z';
const CROSSWALK_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../data/fidelity/WAIKE_PATHWAY_CROSSWALK.json',
);
const CROSSWALK = JSON.parse(readFileSync(CROSSWALK_PATH, 'utf8'));
const TODAY = 'Owner today note stays out of the learner record.';

function ownerInMyWaike() {
  const created = createCampusShellSession({ ownerId: OWNER, campusSlug: 'gary', now: NOW });
  assert.equal(created.ok, true);
  const center = enterCampusPlace(created.session, { actorId: OWNER, placeId: CAMPUS_THRESHOLD });
  assert.equal(center.ok, true);
  const mine = enterCampusPlace(center.session, { actorId: OWNER, placeId: CAMPUS_MY_WAIKE });
  assert.equal(mine.ok, true);
  const wrote = writeCampusToday(mine.session, { actorId: OWNER, body: TODAY, now: NOW });
  assert.equal(wrote.ok, true);
  return wrote.session;
}

describe('UX-03 local WAIKE learner session handoff', () => {
  it('starts, saves, and returns a pinned track without grades or a live endpoint', () => {
    assert.equal(CROSSWALK.waike_published_tip, WAIKE_SOURCE_TIP);
    assert.equal(CROSSWALK.counts.full_18_course_digital_rc_flag, true);
    const hardware = CROSSWALK.rows.find((row) => row.catalog_track_id === 'HARDWARE_ENGINEERING');
    assert.equal(hardware.digital_rc_course_id, 'HARDWARE_ENGINEERING');
    assert.equal(hardware.instructional_completeness_claimed, false);

    const started = startWaikeLearnerSession(ownerInMyWaike(), {
      actorId: OWNER,
      catalogTrackId: 'HARDWARE_ENGINEERING',
      crosswalk: CROSSWALK,
      now: NOW,
    });
    assert.equal(started.ok, true);
    assert.equal(started.packet_requirement_id, 'UX-03');
    assert.equal(started.learner_session.waike_source_revision, WAIKE_SOURCE_REVISION);
    assert.equal(started.learner_session.waike_source_tip, WAIKE_SOURCE_TIP);
    assert.equal(started.learner_session.live_endpoint_called, false);
    assert.equal(started.learner_session.consumer_summary_endpoint, null);
    assert.equal(started.learner_session.gradebook_written, false);
    assert.equal(started.learner_session.grades, null);
    assert.equal(started.learner_session.progress_pct, null);
    assert.equal(started.learner_session.full_18_accepted, false);
    assert.equal(started.learner_session.writer_full_18_flag_seen, true);
    assert.equal(started.learner_session.waike_runtime_invoked, false);
    assert.equal(started.learner_session.device_os_run_session_invoked, false);
    assert.equal(started.learner_session.instructional_completeness_claimed, false);
    assert.equal(started.actual_walkthrough, false);
    assert.equal(started.deployed, false);
    assert.equal(started.HUMAN, false);
    assert.equal(started.RC2, false);
    assert.equal(started.V1, false);
    assert.equal(JSON.stringify(started.learner_session).includes(TODAY), false);
    assert.equal(JSON.stringify(started.learner_session).includes(WAIKE_CONSUMER_SUMMARY_ENDPOINT), false);

    const saved = saveWaikeLearnerSession(started.session, { actorId: OWNER, now: NOW });
    assert.equal(saved.ok, true);
    assert.equal(saved.learner_session.phase, 'saved');
    assert.equal(saved.grades, null);
    assert.equal(saved.serialized.includes(TODAY), false);
    assert.equal(saved.serialized.includes('HARDWARE_ENGINEERING'), true);

    const savedAgain = saveWaikeLearnerSession(saved.session, {
      actorId: OWNER,
      now: '2026-11-04T18:06:00.000Z',
    });
    assert.equal(savedAgain.ok, true);
    assert.equal(savedAgain.learner_session.phase, 'saved');
    assert.equal(savedAgain.learner_session.saved_at, '2026-11-04T18:06:00.000Z');

    const returned = returnFromWaikeLearnerSession(savedAgain.session, { actorId: OWNER, now: NOW });
    assert.equal(returned.ok, true);
    assert.equal(returned.place, CAMPUS_THRESHOLD);
    assert.equal(returned.session.places[OWNER], CAMPUS_THRESHOLD);
    assert.equal(returned.return_receipt.to, CAMPUS_THRESHOLD);
    assert.equal(returned.return_receipt.from, CAMPUS_MY_WAIKE);
    assert.equal(returned.return_receipt.live_endpoint_called, false);
    assert.equal(returned.return_receipt.gradebook_written, false);
    assert.equal(returned.return_receipt.grades, null);
    assert.equal(returned.return_receipt.today_bodies, null);
    assert.equal(JSON.stringify(returned.return_receipt).includes(TODAY), false);
    assert.equal(returned.learner_session.session_id, started.learner_session.session_id);

    const back = enterCampusPlace(returned.session, { actorId: OWNER, placeId: CAMPUS_MY_WAIKE });
    assert.equal(back.ok, true);
    const resumed = resumeWaikeLearnerSession(back.session, returned.serialized, {
      actorId: OWNER,
      now: NOW,
    });
    assert.equal(resumed.ok, true);
    assert.equal(resumed.session_id, started.learner_session.session_id);
    assert.equal(resumed.learner_session.phase, 'resumed');
    assert.equal(resumed.learner_session.catalog_track_id, 'HARDWARE_ENGINEERING');
    assert.equal(resumed.grades, null);
    assert.equal(resumed.progress_pct, null);
    assert.equal(resumed.full_18_accepted, false);
    assert.equal(resumed.live_endpoint_called, false);
  });

  it('refuses visitors, the wrong room, unknown tracks, grades, and a drifted tip', () => {
    const session = ownerInMyWaike();
    const center = enterCampusPlace(session, { actorId: OWNER, placeId: CAMPUS_THRESHOLD });
    const away = startWaikeLearnerSession(center.session, {
      actorId: OWNER,
      catalogTrackId: 'HARDWARE_ENGINEERING',
      crosswalk: CROSSWALK,
      now: NOW,
    });
    assert.equal(away.ok, false);
    assert.equal(away.reason, 'not_in_my_waike');

    const admitted = {
      ...session,
      commons_visitors: [VISITOR],
      places: { ...session.places, [VISITOR]: 'outside' },
    };
    const arrived = enterCampusPlace(admitted, { actorId: VISITOR, placeId: CAMPUS_THRESHOLD });
    assert.equal(arrived.ok, true);
    const visitor = startWaikeLearnerSession(arrived.session, {
      actorId: VISITOR,
      catalogTrackId: 'HARDWARE_ENGINEERING',
      crosswalk: CROSSWALK,
      now: NOW,
    });
    assert.equal(visitor.ok, false);
    assert.equal(visitor.reason, 'owner_required');
    assert.equal(visitor.my_waike_opened, false);

    const unknown = startWaikeLearnerSession(session, {
      actorId: OWNER,
      catalogTrackId: 'NOT_A_WAIKE_TRACK',
      crosswalk: CROSSWALK,
      now: NOW,
    });
    assert.equal(unknown.ok, false);
    assert.equal(unknown.reason, 'unknown_waike_track');

    const graded = startWaikeLearnerSession(session, {
      actorId: OWNER,
      catalogTrackId: 'HARDWARE_ENGINEERING',
      crosswalk: CROSSWALK,
      grade: 100,
      now: NOW,
    });
    assert.equal(graded.ok, false);
    assert.equal(graded.reason, 'gradebook_not_in_contract');

    const drifted = startWaikeLearnerSession(session, {
      actorId: OWNER,
      catalogTrackId: 'HARDWARE_ENGINEERING',
      crosswalk: { ...CROSSWALK, waike_published_tip: 'deadbee' },
      now: NOW,
    });
    assert.equal(drifted.ok, false);
    assert.equal(drifted.reason, 'waike_tip_drift');

    const claimed = structuredClone(CROSSWALK);
    const row = claimed.rows.find((item) => item.catalog_track_id === 'HARDWARE_ENGINEERING');
    row.instructional_completeness_claimed = true;
    const completeness = startWaikeLearnerSession(session, {
      actorId: OWNER,
      catalogTrackId: 'HARDWARE_ENGINEERING',
      crosswalk: claimed,
      now: NOW,
    });
    assert.equal(completeness.ok, false);
    assert.equal(completeness.reason, 'instructional_completeness_not_claimed');
  });

  it('requires a save before return and rejects a tampered resume', () => {
    const started = startWaikeLearnerSession(ownerInMyWaike(), {
      actorId: OWNER,
      catalogTrackId: 'HARDWARE_ENGINEERING',
      crosswalk: CROSSWALK,
      now: NOW,
    });
    const early = returnFromWaikeLearnerSession(started.session, { actorId: OWNER, now: NOW });
    assert.equal(early.ok, false);
    assert.equal(early.reason, 'save_before_return');
    assert.equal(started.session.places[OWNER], CAMPUS_MY_WAIKE);

    const saved = saveWaikeLearnerSession(started.session, { actorId: OWNER, now: NOW });
    const parsed = JSON.parse(saved.serialized);
    parsed.grades = [{ track: 'HARDWARE_ENGINEERING', score: 100 }];
    parsed.progress_pct = 25;
    parsed.live_endpoint_called = true;
    const tampered = resumeWaikeLearnerSession(saved.session, JSON.stringify(parsed), {
      actorId: OWNER,
      now: NOW,
    });
    assert.equal(tampered.ok, false);
    assert.equal(tampered.reason, 'learner_record_overclaims');
    assert.equal(saved.session.learner_session.grades, null);
    assert.equal(saved.session.learner_session.progress_pct, null);
    assert.equal(saved.session.learner_session.live_endpoint_called, false);
  });
});
