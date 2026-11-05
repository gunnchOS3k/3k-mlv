import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  CAMPUS_MY_WAIKE,
  CAMPUS_THRESHOLD,
  GALLERY_LOBBY,
  GALLERY_MINE,
  HOME_LIVING,
  HOME_THRESHOLD,
  INTEGRATED_VISITOR_SHELL_ID,
  WAIKE_CONSUMER_SUMMARY_ENDPOINT,
  WAIKE_SOURCE_TIP,
  browseIntegratedGalleryWing,
  createGalleryDraft,
  createIntegratedVisitorShell,
  goBackIntegratedShell,
  grantIntegratedCampusCommons,
  grantIntegratedGalleryCommons,
  grantIntegratedHomeLiving,
  navigateIntegratedPlace,
  publishGalleryDraft,
  resumeIntegratedVisitorShell,
  returnIntegratedWaikeLearnerSession,
  saveIntegratedVisitorShell,
  saveIntegratedWaikeLearnerSession,
  startIntegratedVisitorShell,
  startIntegratedWaikeLearnerSession,
  transitionIntegratedRealm,
} from '../../packages/shared/src/campus/index.js';

const OWNER = 'owner-shell-1';
const VISITOR = 'visitor-shell-2';
const NOW = '2026-11-04T23:15:00.000Z';
const DRAFT = 'Shell gallery draft body must stay private until publish.';
const CROSSWALK_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../data/fidelity/WAIKE_PATHWAY_CROSSWALK.json',
);
const CROSSWALK = JSON.parse(readFileSync(CROSSWALK_PATH, 'utf8'));

function freshShell() {
  const created = createIntegratedVisitorShell({ ownerId: OWNER, campusSlug: 'gary', now: NOW });
  assert.equal(created.ok, true);
  const started = startIntegratedVisitorShell(created.session, { actorId: OWNER, now: NOW });
  assert.equal(started.ok, true);
  assert.equal(started.realm, 'home');
  assert.equal(started.place, HOME_THRESHOLD);
  return started.session;
}

describe('UX-05 integrated visitor shell', () => {
  it('walks Home to Campus commons to My WAIKE with save, resume, and go-back', () => {
    assert.equal(CROSSWALK.waike_published_tip, WAIKE_SOURCE_TIP);
    let session = freshShell();
    const living = navigateIntegratedPlace(session, { actorId: OWNER, placeId: HOME_LIVING, now: NOW });
    assert.equal(living.ok, true);
    session = living.session;
    session = navigateIntegratedPlace(session, {
      actorId: OWNER,
      placeId: HOME_THRESHOLD,
      now: NOW,
    }).session;
    const campus = transitionIntegratedRealm(session, { actorId: OWNER, toRealm: 'campus', now: NOW });
    assert.equal(campus.ok, true);
    assert.equal(campus.realm, 'campus');
    assert.equal(campus.place, CAMPUS_THRESHOLD);
    session = campus.session;
    const library = navigateIntegratedPlace(session, { actorId: OWNER, placeId: 'library', now: NOW });
    assert.equal(library.ok, true);
    session = navigateIntegratedPlace(library.session, {
      actorId: OWNER,
      placeId: CAMPUS_THRESHOLD,
      now: NOW,
    }).session;
    const waike = navigateIntegratedPlace(session, { actorId: OWNER, placeId: CAMPUS_MY_WAIKE, now: NOW });
    assert.equal(waike.ok, true);
    assert.equal(waike.my_waike_opened, true);
    session = waike.session;
    const started = startIntegratedWaikeLearnerSession(session, {
      actorId: OWNER,
      catalogTrackId: 'HARDWARE_ENGINEERING',
      crosswalk: CROSSWALK,
      now: NOW,
    });
    assert.equal(started.ok, true);
    assert.equal(started.packet_requirement_id, 'UX-03');
    assert.equal(started.learner_session.grades, null);
    assert.equal(started.learner_session.progress_pct, null);
    assert.equal(started.learner_session.live_endpoint_called, false);
    assert.equal(started.learner_session.consumer_summary_endpoint, null);
    assert.equal(JSON.stringify(started.learner_session).includes(WAIKE_CONSUMER_SUMMARY_ENDPOINT), false);
    session = started.session;
    const savedWaike = saveIntegratedWaikeLearnerSession(session, { actorId: OWNER, now: NOW });
    assert.equal(savedWaike.grades, null);
    session = savedWaike.session;
    const returned = returnIntegratedWaikeLearnerSession(session, { actorId: OWNER, now: NOW });
    assert.equal(returned.ok, true);
    assert.equal(returned.place, CAMPUS_THRESHOLD);
    assert.equal(returned.realm, 'campus');
    session = returned.session;
    const back = goBackIntegratedShell(session, { actorId: OWNER, now: NOW });
    assert.equal(back.ok, true);
    assert.equal(back.place, CAMPUS_MY_WAIKE);
    session = goBackIntegratedShell(back.session, { actorId: OWNER, now: NOW }).session;
    assert.equal(session.active_realm, 'campus');
    assert.equal(session.campus.places[OWNER], CAMPUS_THRESHOLD);
    const saved = saveIntegratedVisitorShell(session, { now: NOW });
    assert.equal(saved.ok, true);
    const resumed = resumeIntegratedVisitorShell(saved.serialized, { actorId: OWNER, now: NOW });
    assert.equal(resumed.ok, true);
    assert.equal(resumed.realm, 'campus');
    assert.equal(resumed.place, CAMPUS_THRESHOLD);
    assert.equal(resumed.session.journey_id, INTEGRATED_VISITOR_SHELL_ID);
    assert.equal(resumed.packet_requirement_id, 'UX-05');
    assert.equal(resumed.HUMAN, false);
    assert.equal(resumed.RC2, false);
    assert.equal(resumed.V1, false);
    assert.equal(resumed.actual_walkthrough, false);
    assert.equal(resumed.deployed, false);
  });

  it('refuses home grants from opening campus, My WAIKE, or gallery drafts', () => {
    let session = freshShell();
    const grant = grantIntegratedHomeLiving(session, { ownerId: OWNER, visitorId: VISITOR, now: NOW });
    session = grant.session;
    const visitorArrived = startIntegratedVisitorShell(session, { actorId: VISITOR, now: NOW });
    assert.equal(visitorArrived.ok, true);
    session = navigateIntegratedPlace(visitorArrived.session, {
      actorId: VISITOR,
      placeId: HOME_LIVING,
      now: NOW,
    }).session;
    const campus = navigateIntegratedPlace(session, { actorId: VISITOR, placeId: CAMPUS_THRESHOLD, now: NOW });
    assert.equal(campus.ok, false);
    assert.equal(campus.reason, 'home_grant_does_not_open_campus');
    assert.equal(campus.campus_opened, false);
    const waike = navigateIntegratedPlace(session, { actorId: VISITOR, placeId: CAMPUS_MY_WAIKE, now: NOW });
    assert.equal(waike.ok, false);
    assert.equal(waike.reason, 'home_grant_does_not_open_campus');
    const gallery = navigateIntegratedPlace(session, { actorId: VISITOR, placeId: GALLERY_LOBBY, now: NOW });
    assert.equal(gallery.ok, false);
    assert.equal(gallery.reason, 'realm_transition_required');
    const ownerCampus = transitionIntegratedRealm(session, { actorId: OWNER, toRealm: 'campus', now: NOW });
    assert.equal(ownerCampus.ok, true);
    session = ownerCampus.session;
    const mine = navigateIntegratedPlace(session, { actorId: OWNER, placeId: GALLERY_MINE, now: NOW });
    assert.equal(mine.ok, false);
    assert.equal(mine.reason, 'realm_transition_required');
  });

  it('keeps campus commons from opening Home private rooms, My Gallery, or My WAIKE without owner', () => {
    let session = freshShell();
    session = transitionIntegratedRealm(session, { actorId: OWNER, toRealm: 'campus', now: NOW }).session;
    const grant = grantIntegratedCampusCommons(session, { ownerId: OWNER, visitorId: VISITOR, now: NOW });
    session = grant.session;
    assert.equal(grant.my_waike_opened, false);
    session = grantIntegratedHomeLiving(session, { ownerId: OWNER, visitorId: VISITOR, now: NOW }).session;
    session = startIntegratedVisitorShell(session, { actorId: VISITOR, now: NOW }).session;
    session = transitionIntegratedRealm(session, { actorId: VISITOR, toRealm: 'campus', now: NOW }).session;
    assert.equal(session.campus.places[VISITOR], CAMPUS_THRESHOLD);
    const waike = navigateIntegratedPlace(session, { actorId: VISITOR, placeId: CAMPUS_MY_WAIKE, now: NOW });
    assert.equal(waike.ok, false);
    assert.equal(waike.reason, 'commons_admission_does_not_open_my_waike');
    const home = navigateIntegratedPlace(session, { actorId: VISITOR, placeId: HOME_LIVING, now: NOW });
    assert.equal(home.ok, false);
    assert.equal(home.reason, 'campus_admission_does_not_open_home');
    session = transitionIntegratedRealm(session, { actorId: OWNER, toRealm: 'gallery', now: NOW }).session;
    session = grantIntegratedGalleryCommons(session, {
      ownerId: OWNER,
      visitorId: VISITOR,
      now: NOW,
    }).session;
    session = transitionIntegratedRealm(session, { actorId: VISITOR, toRealm: 'gallery', now: NOW }).session;
    const visitorLobby = navigateIntegratedPlace(session, { actorId: VISITOR, placeId: GALLERY_LOBBY, now: NOW });
    assert.equal(visitorLobby.ok, true);
    const myGallery = navigateIntegratedPlace(visitorLobby.session, {
      actorId: VISITOR,
      placeId: GALLERY_MINE,
      now: NOW,
    });
    assert.equal(myGallery.ok, false);
    assert.equal(myGallery.reason, 'commons_admission_does_not_open_my_gallery');
  });

  it('does not leak gallery draft bodies on public browse and rejects widened saves', () => {
    let session = freshShell();
    session = transitionIntegratedRealm(session, { actorId: OWNER, toRealm: 'campus', now: NOW }).session;
    session = transitionIntegratedRealm(session, { actorId: OWNER, toRealm: 'gallery', now: NOW }).session;
    session = navigateIntegratedPlace(session, { actorId: OWNER, placeId: GALLERY_MINE, now: NOW }).session;
    const draft = createGalleryDraft(session.gallery, {
      actorId: OWNER,
      name: 'shell-draft.txt',
      body: DRAFT,
      now: NOW,
    });
    assert.equal(draft.ok, true);
    session = { ...session, gallery: draft.session };
    session = navigateIntegratedPlace(session, { actorId: OWNER, placeId: GALLERY_LOBBY, now: NOW }).session;
    session = navigateIntegratedPlace(session, { actorId: OWNER, placeId: GALLERY_MINE, now: NOW }).session;
    const published = publishGalleryDraft(session.gallery, {
      actorId: OWNER,
      assetId: draft.asset_id,
      wing: 'gallery-public',
      confirmed: true,
      now: NOW,
    });
    assert.equal(published.ok, true);
    session = { ...session, gallery: published.session };
    session = navigateIntegratedPlace(session, { actorId: OWNER, placeId: GALLERY_LOBBY, now: NOW }).session;
    session = navigateIntegratedPlace(session, { actorId: OWNER, placeId: 'gallery-public', now: NOW }).session;
    const browse = browseIntegratedGalleryWing(session, { actorId: OWNER, wingId: 'gallery-public' });
    assert.equal(browse.ok, true);
    assert.equal(browse.private_asset_bodies, null);
    assert.equal(JSON.stringify(browse).includes(DRAFT), false);
    const saved = saveIntegratedVisitorShell(session, { now: NOW });
    const tampered = JSON.parse(saved.serialized);
    tampered.campus.commons_visitors.push('forged-visitor');
    const resumed = resumeIntegratedVisitorShell(JSON.stringify(tampered), { actorId: OWNER, now: NOW });
    assert.equal(resumed.ok, false);
    assert.equal(resumed.reason, 'grant_fingerprint_mismatch');
  });
});
