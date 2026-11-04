import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  HOME_LIVING,
  HOME_PRIVATE_ROOMS,
  HOME_THRESHOLD,
  HOME_VISITOR_JOURNEY_ID,
  arriveHome,
  createHomeSession,
  enterHomeRoom,
  grantLivingVisit,
  grantPrivateRoomVisit,
  leaveHome,
  performHomeActivity,
  readHomeArtifacts,
  resumeHomeSession,
  revokeVisit,
  saveHomeSession,
} from '../../packages/shared/src/campus/index.js';

const OWNER = 'owner-home-1';
const VISITOR = 'visitor-home-2';
const NOW = '2026-11-04T17:30:00.000Z';

function ownerInsideLiving() {
  const created = createHomeSession({ ownerId: OWNER, now: NOW });
  assert.equal(created.ok, true);
  const arrived = arriveHome(created.session, { actorId: OWNER });
  const living = enterHomeRoom(arrived.session, { actorId: OWNER, roomId: HOME_LIVING });
  assert.equal(living.ok, true);
  return living.session;
}

describe('UX-01 private home visitor journey', () => {
  it('lets the owner write, save, resume, and return without publishing private bodies', () => {
    let session = ownerInsideLiving();
    const office = enterHomeRoom(session, { actorId: OWNER, roomId: 'home-office' });
    assert.equal(office.ok, true);
    const wrote = performHomeActivity(office.session, {
      actorId: OWNER,
      roomId: 'home-office',
      action: 'write_private_file',
      body: 'Draft civic checklist for the workbench.',
      now: NOW,
    });
    assert.equal(wrote.ok, true);
    assert.equal(wrote.private_artifact_bodies, null);
    session = enterHomeRoom(wrote.session, { actorId: OWNER, roomId: HOME_LIVING }).session;
    const media = enterHomeRoom(session, { actorId: OWNER, roomId: 'home-media' });
    const dock = performHomeActivity(media.session, {
      actorId: OWNER,
      roomId: 'home-media',
      action: 'record_dock',
      now: NOW,
    });
    assert.equal(dock.ok, true);
    assert.equal(dock.external_launch, false);
    assert.equal(dock.session.artifacts['home-media'].external_launch, false);
    const saved = saveHomeSession(dock.session, { now: NOW });
    const resumed = resumeHomeSession(saved.serialized, { actorId: OWNER, now: NOW });
    assert.equal(resumed.ok, true);
    assert.equal(resumed.place, 'home-media');
    assert.equal(resumed.session.resumed, true);
    assert.match(resumed.session.artifacts['home-office'].body, /civic checklist/);
    const back = enterHomeRoom(resumed.session, { actorId: OWNER, roomId: HOME_LIVING });
    const toYard = enterHomeRoom(back.session, { actorId: OWNER, roomId: HOME_THRESHOLD });
    assert.equal(toYard.ok, true);
    assert.equal(toYard.place, HOME_THRESHOLD);
    const left = leaveHome(toYard.session, { actorId: OWNER, now: NOW });
    assert.equal(left.ok, true);
    assert.equal(left.return_receipt.to, 'commons');
    assert.equal(left.return_receipt.private_artifact_bodies, null);
    assert.equal(JSON.stringify(left.return_receipt).includes('civic checklist'), false);
    assert.equal(left.HUMAN, false);
    assert.equal(left.RC2, false);
    assert.equal(left.V1, false);
    assert.equal(left.actual_walkthrough, false);
    assert.equal(left.deployed, false);
    assert.equal(left.packet_requirement_id, 'UX-01');
  });

  it('keeps a living-room grant from opening media, office, or bedroom', () => {
    const granted = grantLivingVisit(ownerInsideLiving(), { ownerId: OWNER, visitorId: VISITOR, now: NOW });
    assert.deepEqual(granted.private_rooms_opened, []);
    assert.deepEqual(granted.admitted_rooms, [HOME_LIVING]);
    const arrived = arriveHome(granted.session, { actorId: VISITOR });
    const living = enterHomeRoom(arrived.session, { actorId: VISITOR, roomId: HOME_LIVING });
    assert.equal(living.ok, true);
    for (const roomId of HOME_PRIVATE_ROOMS) {
      const denied = enterHomeRoom(living.session, { actorId: VISITOR, roomId });
      assert.equal(denied.ok, false, roomId);
      assert.equal(denied.reason, 'living_grant_does_not_open_private_room');
      const forced = enterHomeRoom(living.session, { actorId: VISITOR, roomId, bypassPrivate: true });
      assert.equal(forced.ok, false);
      assert.equal(forced.reason, 'visitor_cannot_bypass_private_room');
    }
    const stranger = arriveHome(granted.session, { actorId: 'stranger-home-3' });
    assert.equal(stranger.ok, false);
    assert.equal(stranger.reason, 'visitor_not_admitted');
    assert.equal(stranger.place, 'outside');
  });

  it('limits a media-room grant to that room and blocks owner activity', () => {
    let session = ownerInsideLiving();
    const office = enterHomeRoom(session, { actorId: OWNER, roomId: 'home-office' });
    const wrote = performHomeActivity(office.session, {
      actorId: OWNER,
      roomId: 'home-office',
      action: 'write_private_file',
      body: 'Owner-only workbench note.',
      now: NOW,
    });
    session = enterHomeRoom(wrote.session, { actorId: OWNER, roomId: HOME_LIVING }).session;
    const grant = grantPrivateRoomVisit(session, {
      ownerId: OWNER,
      visitorId: VISITOR,
      roomId: 'home-media',
      now: NOW,
    });
    assert.deepEqual(grant.sibling_rooms_closed, ['home-office', 'home-bedroom']);
    const arrived = arriveHome(grant.session, { actorId: VISITOR });
    const living = enterHomeRoom(arrived.session, { actorId: VISITOR, roomId: HOME_LIVING });
    const media = enterHomeRoom(living.session, { actorId: VISITOR, roomId: 'home-media' });
    assert.equal(media.ok, true);
    const sibling = enterHomeRoom(living.session, { actorId: VISITOR, roomId: 'home-office' });
    assert.equal(sibling.ok, false);
    assert.equal(sibling.reason, 'room_grant_required');
    const dock = performHomeActivity(media.session, {
      actorId: VISITOR,
      roomId: 'home-media',
      action: 'record_dock',
      now: NOW,
    });
    assert.equal(dock.ok, false);
    assert.equal(dock.reason, 'presence_is_not_activity');
    const visible = readHomeArtifacts(media.session, { actorId: VISITOR });
    assert.equal(visible.private_bodies_visible, false);
    assert.deepEqual(visible.artifacts, {});
    const ownerView = readHomeArtifacts(media.session, { actorId: OWNER });
    assert.match(ownerView.artifacts['home-office'].body, /Owner-only/);
    const saved = saveHomeSession(media.session, { now: NOW });
    const stolen = resumeHomeSession(saved.serialized, { actorId: VISITOR, now: NOW });
    assert.equal(stolen.ok, false);
    assert.equal(stolen.reason, 'owner_resume_required');
    assert.deepEqual(stolen.artifacts, {});
    assert.equal(JSON.stringify(stolen).includes('Owner-only'), false);
  });

  it('revokes a visitor out of a granted room and logoff clears every admission', () => {
    let session = grantPrivateRoomVisit(ownerInsideLiving(), {
      ownerId: OWNER,
      visitorId: VISITOR,
      roomId: 'home-bedroom',
      now: NOW,
    }).session;
    const living = enterHomeRoom(arriveHome(session, { actorId: VISITOR }).session, {
      actorId: VISITOR,
      roomId: HOME_LIVING,
    });
    const bedroom = enterHomeRoom(living.session, { actorId: VISITOR, roomId: 'home-bedroom' });
    assert.equal(bedroom.ok, true);
    const revoked = revokeVisit(bedroom.session, { ownerId: OWNER, visitorId: VISITOR, now: NOW });
    assert.equal(revoked.ejected_from, 'home-bedroom');
    assert.equal(revoked.session.places[VISITOR], 'outside');
    assert.equal(revoked.private_artifact_bodies, null);
    const returned = arriveHome(revoked.session, { actorId: VISITOR });
    assert.equal(returned.ok, false);
    assert.equal(returned.reason, 'visitor_not_admitted');
    const reentry = enterHomeRoom(revoked.session, { actorId: VISITOR, roomId: HOME_LIVING });
    assert.equal(reentry.ok, false);
    assert.equal(reentry.reason, 'cross_threshold_first');

    session = enterHomeRoom(revoked.session, { actorId: OWNER, roomId: 'home-bedroom' }).session;
    const stillThere = grantLivingVisit(session, { ownerId: OWNER, visitorId: VISITOR, now: NOW }).session;
    const visitorLiving = enterHomeRoom(arriveHome(stillThere, { actorId: VISITOR }).session, {
      actorId: VISITOR,
      roomId: HOME_LIVING,
    });
    const signedOut = performHomeActivity(visitorLiving.session, {
      actorId: OWNER,
      roomId: 'home-bedroom',
      action: 'logoff',
      now: NOW,
    });
    assert.equal(signedOut.ok, true);
    assert.equal(signedOut.session.owner_signed_in, false);
    assert.equal(signedOut.session.places[OWNER], 'outside');
    assert.equal(signedOut.session.places[VISITOR], 'outside');
    assert.deepEqual(signedOut.session.living_visitors, []);
    assert.equal(signedOut.session.return_receipt.private_artifact_bodies, null);
    assert.equal(signedOut.session.journey_id, HOME_VISITOR_JOURNEY_ID);
    const blocked = arriveHome(signedOut.session, { actorId: OWNER });
    assert.equal(blocked.reason, 'owner_signed_out');
  });
});
