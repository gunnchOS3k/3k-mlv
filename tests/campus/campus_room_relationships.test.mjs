import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CAMPUS_CATALOG } from '../../packages/shared/src/campus/catalog.js';
import {
  CAMP03_OPEN_ROLES,
  CAMP03_RESTRICTED_ROLES,
  CAMP03_SOURCE_SLUGS,
  evaluatePublicRoomRelationshipAccess,
  summarizeCampusRoomRelationships,
} from '../../packages/shared/src/campus/index.js';

describe('CAMP-03 public room relationships', () => {
  it('classifies every room on the five source campuses', () => {
    assert.deepEqual([...CAMP03_SOURCE_SLUGS], ['gary', 'ghana', 'guyana', 'germany', 'geelong']);
    for (const slug of CAMP03_SOURCE_SLUGS) {
      const summary = summarizeCampusRoomRelationships(slug);
      assert.equal(summary.ok, true, `${slug}: ${summary.reason} ${JSON.stringify(summary.unclassified || summary.missing_roles)}`);
      assert.equal(summary.packet_requirement_id, 'CAMP-03');
      assert.equal(summary.actual_walkthrough, false);
      assert.equal(summary.HUMAN, false);
      assert.equal(summary.RC2, false);
      assert.equal(summary.V1, false);
      for (const role of [...CAMP03_OPEN_ROLES, ...CAMP03_RESTRICTED_ROLES]) {
        assert.ok(summary.counts[role] >= 1, `${slug} missing ${role}`);
      }
    }
  });

  it('keeps Gaza and Graham outside this relationship rule', () => {
    for (const slug of ['gaza', 'graham-land']) {
      const summary = summarizeCampusRoomRelationships(slug);
      assert.equal(summary.ok, false);
      assert.equal(summary.reason, 'outside_camp03_source_campuses');
      assert.equal(summary.actual_walkthrough, false);
    }
  });

  it('refuses public entry to staff and storage, including a bypass flag', () => {
    for (const campus of CAMPUS_CATALOG.filter((row) => CAMP03_SOURCE_SLUGS.includes(row.slug))) {
      for (const phase of campus.phases) {
        for (const room of campus.rooms[phase.token] || []) {
          const decision = evaluatePublicRoomRelationshipAccess({
            campusSlug: campus.slug,
            roomKey: room.key,
            actorRole: 'public',
          });
          assert.equal(decision.packet_requirement_id, 'CAMP-03');
          assert.equal(decision.actual_walkthrough, false);
          if (CAMP03_RESTRICTED_ROLES.includes(decision.relationship)) {
            assert.equal(decision.ok, false, `${campus.slug} ${room.key}`);
            assert.equal(decision.reason, 'public_cannot_bypass_restricted_room');
            const forced = evaluatePublicRoomRelationshipAccess({
              campusSlug: campus.slug,
              roomKey: room.key,
              actorRole: 'public',
              bypassRestricted: true,
            });
            assert.equal(forced.ok, false);
            assert.equal(forced.reason, 'public_cannot_bypass_restricted_room');
            const staff = evaluatePublicRoomRelationshipAccess({
              campusSlug: campus.slug,
              roomKey: room.key,
              actorRole: 'staff',
            });
            assert.equal(staff.ok, true, `${campus.slug} staff ${room.key}`);
            assert.equal(staff.restricted, true);
          } else {
            assert.equal(decision.ok, true, `${campus.slug} ${room.key} ${decision.reason}`);
            assert.equal(decision.restricted, false);
            assert.ok(CAMP03_OPEN_ROLES.includes(decision.relationship));
          }
        }
      }
    }
  });

  it('does not let a bypass flag open an otherwise public room', () => {
    const decision = evaluatePublicRoomRelationshipAccess({
      campusSlug: 'gary',
      roomKey: 'COMMUNITY_ROOM',
      actorRole: 'public',
      bypassRestricted: true,
    });
    assert.equal(decision.ok, false);
    assert.equal(decision.reason, 'public_cannot_bypass_restricted_room');
    assert.equal(decision.actual_walkthrough, false);
    assert.equal(decision.V1, false);
  });
});
