import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  CAMPUS_COMMONS,
  CAMPUS_MEDIA,
  CAMPUS_MY_WAIKE,
  CAMPUS_THRESHOLD,
  CAMPUS_VISITOR_JOURNEY_ID,
  admitCampusVisitor,
  createCampusShellSession,
  enterCampusPlace,
  grantStudyRoomVisit,
  leaveCampus,
  performCampusMedia,
  readCampusToday,
  revokeCampusVisit,
  writeCampusToday,
} from '../../packages/shared/src/campus/index.js';

const OWNER = 'owner-campus-1';
const VISITOR = 'visitor-campus-2';
const NOW = '2026-11-04T17:40:00.000Z';

function ownerAtCenter() {
  const created = createCampusShellSession({ ownerId: OWNER, campusSlug: 'gary', now: NOW });
  assert.equal(created.ok, true);
  const entered = enterCampusPlace(created.session, { actorId: OWNER, placeId: CAMPUS_THRESHOLD });
  assert.equal(entered.ok, true);
  return entered.session;
}

describe('UX-02 campus commons visitor journey', () => {
  it('lets the owner use My WAIKE and media without publishing today bodies or opening Home', () => {
    let session = ownerAtCenter();
    const mine = enterCampusPlace(session, { actorId: OWNER, placeId: CAMPUS_MY_WAIKE });
    assert.equal(mine.ok, true);
    const wrote = writeCampusToday(mine.session, {
      actorId: OWNER,
      body: 'Gary civic checklist for today.',
      now: NOW,
    });
    assert.equal(wrote.ok, true);
    assert.equal(wrote.private_item_bodies, null);
    session = enterCampusPlace(wrote.session, { actorId: OWNER, placeId: CAMPUS_THRESHOLD }).session;
    const study = enterCampusPlace(session, { actorId: OWNER, placeId: 'study-a' });
    assert.equal(study.ok, true);
    session = enterCampusPlace(study.session, { actorId: OWNER, placeId: CAMPUS_THRESHOLD }).session;
    const media = enterCampusPlace(session, { actorId: OWNER, placeId: CAMPUS_MEDIA });
    const recorded = performCampusMedia(media.session, {
      actorId: OWNER,
      action: 'record_session',
      now: NOW,
    });
    assert.equal(recorded.ok, true);
    assert.equal(recorded.external_launch, false);
    const published = performCampusMedia(recorded.session, {
      actorId: OWNER,
      action: 'publish_recording',
      now: NOW,
    });
    assert.equal(published.ok, true);
    assert.equal(published.session.recordings[0].published, true);
    assert.equal(published.session.recordings[0].today_bodies, null);
    assert.equal(JSON.stringify(published.session.recordings).includes('civic checklist'), false);
    const visible = readCampusToday(published.session, { actorId: OWNER, subjectId: OWNER });
    assert.equal(visible.private_items_visible, true);
    assert.match(visible.items[0].body, /civic checklist/);
    const home = enterCampusPlace(published.session, { actorId: OWNER, placeId: 'home-office' });
    assert.equal(home.ok, false);
    assert.equal(home.reason, 'campus_admission_does_not_open_home');
    assert.equal(home.home_opened, false);
    const back = enterCampusPlace(published.session, { actorId: OWNER, placeId: CAMPUS_THRESHOLD });
    const left = leaveCampus(back.session, { actorId: OWNER, now: NOW });
    assert.equal(left.ok, true);
    assert.equal(left.return_receipt.to, 'commons');
    assert.equal(left.return_receipt.private_item_bodies, null);
    assert.equal(JSON.stringify(left.return_receipt).includes('civic checklist'), false);
    assert.equal(left.packet_requirement_id, 'UX-02');
    assert.equal(left.session.journey_id, CAMPUS_VISITOR_JOURNEY_ID);
    assert.equal(left.HUMAN, false);
    assert.equal(left.RC2, false);
    assert.equal(left.V1, false);
    assert.equal(left.actual_walkthrough, false);
    assert.equal(left.deployed, false);
  });

  it('keeps commons admission from opening My WAIKE, study rooms, or Home', () => {
    const granted = admitCampusVisitor(ownerAtCenter(), { ownerId: OWNER, visitorId: VISITOR, now: NOW });
    assert.deepEqual(granted.private_surfaces_opened, []);
    assert.deepEqual(granted.study_rooms_opened, []);
    assert.deepEqual(granted.admitted_places, [CAMPUS_THRESHOLD, ...CAMPUS_COMMONS, CAMPUS_MEDIA]);
    const arrived = enterCampusPlace(granted.session, { actorId: VISITOR, placeId: CAMPUS_THRESHOLD });
    assert.equal(arrived.ok, true);
    const waike = enterCampusPlace(arrived.session, { actorId: VISITOR, placeId: CAMPUS_MY_WAIKE });
    assert.equal(waike.ok, false);
    assert.equal(waike.reason, 'commons_admission_does_not_open_my_waike');
    const forced = enterCampusPlace(arrived.session, {
      actorId: VISITOR,
      placeId: CAMPUS_MY_WAIKE,
      bypassGrant: true,
    });
    assert.equal(forced.ok, false);
    assert.equal(forced.reason, 'visitor_cannot_bypass_campus_grant');
    for (const roomId of ['study-a', 'study-b']) {
      const denied = enterCampusPlace(arrived.session, { actorId: VISITOR, placeId: roomId });
      assert.equal(denied.ok, false, roomId);
      assert.equal(denied.reason, 'commons_admission_does_not_open_study_room');
    }
    const library = enterCampusPlace(arrived.session, { actorId: VISITOR, placeId: 'library' });
    assert.equal(library.ok, true);
    const center = enterCampusPlace(library.session, { actorId: VISITOR, placeId: CAMPUS_THRESHOLD });
    const media = enterCampusPlace(center.session, { actorId: VISITOR, placeId: CAMPUS_MEDIA });
    assert.equal(media.ok, true);
    const record = performCampusMedia(media.session, {
      actorId: VISITOR,
      action: 'record_session',
      now: NOW,
    });
    assert.equal(record.ok, false);
    assert.equal(record.reason, 'presence_is_not_activity');
    const home = enterCampusPlace(media.session, { actorId: VISITOR, placeId: 'home-living' });
    assert.equal(home.ok, false);
    assert.equal(home.reason, 'campus_admission_does_not_open_home');
    assert.equal(home.home_opened, false);
    const stranger = enterCampusPlace(granted.session, { actorId: 'stranger-campus-3', placeId: CAMPUS_THRESHOLD });
    assert.equal(stranger.ok, false);
    assert.equal(stranger.reason, 'visitor_not_admitted');
    assert.equal(stranger.place, 'outside');
  });

  it('limits a study-room grant to that room and hides the owner today items', () => {
    let session = ownerAtCenter();
    const wrote = writeCampusToday(
      enterCampusPlace(session, { actorId: OWNER, placeId: CAMPUS_MY_WAIKE }).session,
      { actorId: OWNER, body: 'Owner-only campus today note.', now: NOW },
    );
    session = enterCampusPlace(wrote.session, { actorId: OWNER, placeId: CAMPUS_THRESHOLD }).session;
    const grant = grantStudyRoomVisit(admitCampusVisitor(session, {
      ownerId: OWNER,
      visitorId: VISITOR,
      now: NOW,
    }).session, {
      ownerId: OWNER,
      visitorId: VISITOR,
      roomId: 'study-a',
      now: NOW,
    });
    assert.equal(grant.my_waike_opened, false);
    assert.deepEqual(grant.sibling_study_rooms_closed, ['study-b']);
    const arrived = enterCampusPlace(grant.session, { actorId: VISITOR, placeId: CAMPUS_THRESHOLD });
    const study = enterCampusPlace(arrived.session, { actorId: VISITOR, placeId: 'study-a' });
    assert.equal(study.ok, true);
    const sibling = enterCampusPlace(arrived.session, { actorId: VISITOR, placeId: 'study-b' });
    assert.equal(sibling.ok, false);
    assert.equal(sibling.reason, 'study_grant_required');
    const waike = enterCampusPlace(arrived.session, { actorId: VISITOR, placeId: CAMPUS_MY_WAIKE });
    assert.equal(waike.ok, false);
    assert.equal(waike.reason, 'commons_admission_does_not_open_my_waike');
    const hidden = readCampusToday(study.session, { actorId: VISITOR, subjectId: OWNER });
    assert.equal(hidden.private_items_visible, false);
    assert.deepEqual(hidden.items, []);
    assert.equal(JSON.stringify(hidden).includes('Owner-only'), false);
    const ownerView = readCampusToday(study.session, { actorId: OWNER, subjectId: OWNER });
    assert.match(ownerView.items[0].body, /Owner-only/);
  });

  it('revokes a visitor out of a granted study room without exposing today items', () => {
    const base = admitCampusVisitor(ownerAtCenter(), { ownerId: OWNER, visitorId: VISITOR, now: NOW }).session;
    const granted = grantStudyRoomVisit(base, {
      ownerId: OWNER,
      visitorId: VISITOR,
      roomId: 'study-a',
      now: NOW,
    }).session;
    const study = enterCampusPlace(
      enterCampusPlace(granted, { actorId: VISITOR, placeId: CAMPUS_THRESHOLD }).session,
      { actorId: VISITOR, placeId: 'study-a' },
    );
    assert.equal(study.ok, true);
    const revoked = revokeCampusVisit(study.session, { ownerId: OWNER, visitorId: VISITOR, now: NOW });
    assert.equal(revoked.ejected_from, 'study-a');
    assert.equal(revoked.session.places[VISITOR], 'outside');
    assert.equal(revoked.private_item_bodies, null);
    assert.equal(revoked.session.study_rooms['study-a'].acl.includes(VISITOR), false);
    assert.equal(revoked.session.commons_visitors.includes(VISITOR), false);
    const returned = enterCampusPlace(revoked.session, { actorId: VISITOR, placeId: CAMPUS_THRESHOLD });
    assert.equal(returned.ok, false);
    assert.equal(returned.reason, 'visitor_not_admitted');
    const reentry = enterCampusPlace(revoked.session, { actorId: VISITOR, placeId: 'study-a' });
    assert.equal(reentry.ok, false);
    assert.equal(reentry.reason, 'visitor_not_admitted');
    assert.equal(revoked.session.journey_id, CAMPUS_VISITOR_JOURNEY_ID);
    assert.equal(revoked.actual_walkthrough, false);
    assert.equal(revoked.V1, false);
  });
});
