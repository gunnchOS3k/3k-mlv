import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  GALLERY_LOBBY,
  GALLERY_MINE,
  GALLERY_PUBLIC_WINGS,
  GALLERY_VISITOR_JOURNEY_ID,
  admitGalleryVisitor,
  browseGalleryWing,
  createGalleryDraft,
  createGalleryShellSession,
  enterGalleryPlace,
  leaveGallery,
  publishGalleryDraft,
  readMyGalleryAssets,
  resumeGallerySession,
  revokeGalleryVisit,
  saveGallerySession,
} from '../../packages/shared/src/campus/index.js';

const OWNER = 'owner-gallery-1';
const VISITOR = 'visitor-gallery-2';
const NOW = '2026-11-04T22:10:00.000Z';
const DRAFT = 'Community night sketch notes for the pavilion wing.';

function ownerInLobby() {
  const created = createGalleryShellSession({ ownerId: OWNER, now: NOW });
  assert.equal(created.ok, true);
  const lobby = enterGalleryPlace(created.session, { actorId: OWNER, placeId: GALLERY_LOBBY });
  assert.equal(lobby.ok, true);
  return lobby.session;
}

describe('UX-04 gallery pavilion visitor journey', () => {
  it('lets the owner draft, publish, browse, save, resume, and return without leaking bodies', () => {
    let session = ownerInLobby();
    const mine = enterGalleryPlace(session, { actorId: OWNER, placeId: GALLERY_MINE });
    assert.equal(mine.ok, true);
    const draft = createGalleryDraft(mine.session, {
      actorId: OWNER,
      name: 'pavilion-sketch.txt',
      body: DRAFT,
      now: NOW,
    });
    assert.equal(draft.ok, true);
    assert.equal(draft.private_asset_bodies, null);
    assert.equal(draft.published, false);
    session = enterGalleryPlace(draft.session, { actorId: OWNER, placeId: GALLERY_LOBBY }).session;
    const exchange = enterGalleryPlace(session, { actorId: OWNER, placeId: 'gallery-exchange' });
    assert.equal(exchange.ok, true);
    const empty = browseGalleryWing(exchange.session, { actorId: OWNER, wingId: 'gallery-exchange' });
    assert.equal(empty.ok, true);
    assert.equal(empty.assets.length, 0);
    assert.equal(empty.presence_published, false);
    session = enterGalleryPlace(exchange.session, { actorId: OWNER, placeId: GALLERY_LOBBY }).session;
    const backToMine = enterGalleryPlace(session, { actorId: OWNER, placeId: GALLERY_MINE });
    const published = publishGalleryDraft(backToMine.session, {
      actorId: OWNER,
      assetId: draft.asset_id,
      wing: 'gallery-exchange',
      confirmed: true,
      now: NOW,
    });
    assert.equal(published.ok, true);
    assert.equal(published.gallery_zone, 'exchange_7gc');
    assert.equal(published.private_asset_bodies, null);
    session = enterGalleryPlace(published.session, { actorId: OWNER, placeId: GALLERY_LOBBY }).session;
    const wing = enterGalleryPlace(session, { actorId: OWNER, placeId: 'gallery-exchange' });
    const browse = browseGalleryWing(wing.session, { actorId: OWNER, wingId: 'gallery-exchange' });
    assert.equal(browse.ok, true);
    assert.equal(browse.assets.length, 1);
    assert.equal(browse.assets[0].published, true);
    assert.equal(Object.hasOwn(browse.assets[0], 'draft_body'), false);
    assert.equal(JSON.stringify(browse).includes(DRAFT), false);
    const saved = saveGallerySession(wing.session, { now: NOW });
    assert.equal(saved.ok, true);
    assert.equal(saved.serialized.includes(DRAFT), true);
    const resumed = resumeGallerySession(saved.serialized, { actorId: OWNER, now: NOW });
    assert.equal(resumed.ok, true);
    assert.equal(resumed.session.journey_id, GALLERY_VISITOR_JOURNEY_ID);
    const lobby = enterGalleryPlace(resumed.session, { actorId: OWNER, placeId: GALLERY_LOBBY });
    const left = leaveGallery(lobby.session, { actorId: OWNER, now: NOW });
    assert.equal(left.ok, true);
    assert.equal(left.return_receipt.to, 'commons');
    assert.equal(left.return_receipt.private_asset_bodies, null);
    assert.equal(JSON.stringify(left.return_receipt).includes(DRAFT), false);
    assert.equal(left.packet_requirement_id, 'UX-04');
    assert.equal(left.HUMAN, false);
    assert.equal(left.RC2, false);
    assert.equal(left.V1, false);
    assert.equal(left.actual_walkthrough, false);
    assert.equal(left.deployed, false);
  });

  it('keeps commons admission from opening My Gallery, Campus, or Home', () => {
    const granted = admitGalleryVisitor(ownerInLobby(), {
      ownerId: OWNER,
      visitorId: VISITOR,
      now: NOW,
    });
    assert.deepEqual(granted.admitted_places, [GALLERY_LOBBY, ...GALLERY_PUBLIC_WINGS]);
    assert.equal(granted.my_gallery_opened, false);
    let session = granted.session;
    const arrived = enterGalleryPlace(session, { actorId: VISITOR, placeId: GALLERY_LOBBY });
    assert.equal(arrived.ok, true);
    const mine = enterGalleryPlace(arrived.session, { actorId: VISITOR, placeId: GALLERY_MINE });
    assert.equal(mine.ok, false);
    assert.equal(mine.reason, 'commons_admission_does_not_open_my_gallery');
    assert.equal(mine.my_gallery_opened, false);
    const publicWing = enterGalleryPlace(arrived.session, { actorId: VISITOR, placeId: 'gallery-public' });
    assert.equal(publicWing.ok, true);
    const browse = browseGalleryWing(publicWing.session, { actorId: VISITOR, wingId: 'gallery-public' });
    assert.equal(browse.presence_published, false);
    assert.equal(browse.private_asset_bodies, null);
    const campus = enterGalleryPlace(publicWing.session, { actorId: VISITOR, placeId: 'academic-center' });
    assert.equal(campus.ok, false);
    assert.equal(campus.reason, 'gallery_admission_does_not_open_campus');
    assert.equal(campus.campus_opened, false);
    const home = enterGalleryPlace(publicWing.session, { actorId: VISITOR, placeId: 'home-living' });
    assert.equal(home.ok, false);
    assert.equal(home.reason, 'gallery_admission_does_not_open_home');
    assert.equal(home.home_opened, false);
    session = enterGalleryPlace(publicWing.session, { actorId: VISITOR, placeId: GALLERY_LOBBY }).session;
    const revoked = revokeGalleryVisit(session, { ownerId: OWNER, visitorId: VISITOR, now: NOW });
    assert.equal(revoked.ok, true);
    assert.equal(revoked.place, 'outside');
  });

  it('requires explicit publish confirmation and hides drafts from public browse', () => {
    const mine = enterGalleryPlace(ownerInLobby(), { actorId: OWNER, placeId: GALLERY_MINE });
    const draft = createGalleryDraft(mine.session, {
      actorId: OWNER,
      body: DRAFT,
      now: NOW,
    });
    const denied = publishGalleryDraft(draft.session, {
      actorId: OWNER,
      assetId: draft.asset_id,
      wing: 'gallery-public',
      confirmed: false,
      now: NOW,
    });
    assert.equal(denied.ok, false);
    const ownerView = readMyGalleryAssets(draft.session, { actorId: OWNER });
    assert.equal(ownerView.private_assets_visible, true);
    assert.equal(ownerView.assets[0].draft_body, DRAFT);
    const visitorView = readMyGalleryAssets(draft.session, { actorId: VISITOR });
    assert.equal(visitorView.private_assets_visible, false);
    assert.equal(visitorView.assets.length, 0);
    let session = enterGalleryPlace(draft.session, { actorId: OWNER, placeId: GALLERY_LOBBY }).session;
    const wing = enterGalleryPlace(session, { actorId: OWNER, placeId: 'gallery-public' });
    const browse = browseGalleryWing(wing.session, { actorId: OWNER, wingId: 'gallery-public' });
    assert.equal(browse.assets.length, 0);
  });
});
