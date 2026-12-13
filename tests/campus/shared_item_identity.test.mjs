import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  SHARED_ITEM_IDENTITY_SCHEMA,
  evaluateSharedItemEquip,
  parseVersionedItemId,
} from '../../packages/shared/src/wardrobe/sharedItemIdentity.js';
import {
  createCatalogBackedEquipConsumer,
  wardrobeCatalogFromRecords,
} from '../../packages/shared/src/wardrobe/catalogBackedEquipConsumer.js';

const REEDLINE = 'item:pedestrian:reedline_circlers@v1';

describe('shared item identity', () => {
  it('identifies a versioned item and separates cosmetic equip from gameplay entitlement', () => {
    const parsed = parseVersionedItemId(REEDLINE);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.domain, 'pedestrian');
    assert.equal(parsed.slug, 'reedline_circlers');
    assert.equal(parsed.version, 'v1');
    const equipped = evaluateSharedItemEquip({
      surface: 'mlv',
      item: {
        id: REEDLINE,
        kind: 'footwear',
        cosmetic_equip: true,
        gameplay_entitlement: false,
      },
      entitlement: { earned: true },
    });
    assert.equal(equipped.ok, true);
    assert.equal(equipped.schema, SHARED_ITEM_IDENTITY_SCHEMA);
    assert.equal(equipped.cosmetic_equip, true);
    assert.equal(equipped.gameplay_entitlement, false);
    assert.equal(equipped.grants_racing_advantage, false);
    assert.equal(equipped.grants_scoring_advantage, false);
    assert.equal(equipped.model, null);
    assert.equal(equipped.grade, null);
    assert.equal(equipped.lesson_completed, null);
  });

  it('refuses a missing or unearned Pedestrian shoe as an equipped MLV item', () => {
    const missing = evaluateSharedItemEquip({
      surface: 'mlv',
      item: null,
      entitlement: { earned: true },
    });
    assert.equal(missing.reason, 'missing_item');
    const unearned = evaluateSharedItemEquip({
      surface: 'mlv',
      item: {
        id: REEDLINE,
        kind: 'footwear',
        cosmetic_equip: true,
      },
      entitlement: { earned: false },
    });
    assert.equal(unearned.ok, false);
    assert.equal(unearned.reason, 'unearned_pedestrian_shoe');
    assert.equal(unearned.model, null);
    const advantage = evaluateSharedItemEquip({
      surface: 'pedestrian',
      item: {
        id: 'item:mlv:studio_wrap@v1',
        kind: 'garment',
        cosmetic_equip: true,
        grants_scoring_advantage: true,
      },
      entitlement: { earned: true },
    });
    assert.equal(advantage.reason, 'cosmetic_must_not_grant_scoring_advantage');
  });

  it('equips through a catalog-backed consumer on MLV and Pedestrian without inventing a model', () => {
    const reedline = {
      id: REEDLINE,
      kind: 'footwear',
      cosmetic_equip: true,
      gameplay_entitlement: false,
    };
    const catalogById = wardrobeCatalogFromRecords([reedline]);
    const consumer = createCatalogBackedEquipConsumer({
      catalogById,
      resolveEntitlement: ({ itemId, subjectId }) => ({
        earned: itemId === REEDLINE && subjectId === 'learner-1',
      }),
    });
    const mlvEquipped = consumer.equip({
      surface: 'mlv',
      itemId: REEDLINE,
      subjectId: 'learner-1',
    });
    assert.equal(mlvEquipped.ok, true);
    assert.equal(mlvEquipped.model, null);
    assert.equal(mlvEquipped.grants_racing_advantage, false);
    const pedestrianRace = consumer.equip({
      surface: 'pedestrian',
      itemId: REEDLINE,
      subjectId: 'learner-1',
    });
    assert.equal(pedestrianRace.ok, true);
    assert.equal(pedestrianRace.cosmetic_equip, true);
    assert.equal(pedestrianRace.grants_scoring_advantage, false);
    const missing = consumer.equip({ surface: 'mlv', itemId: 'item:pedestrian:unknown_shoe@v1' });
    assert.equal(missing.reason, 'missing_item');
    const unearned = consumer.equip({ surface: 'mlv', itemId: REEDLINE, subjectId: 'guest' });
    assert.equal(unearned.reason, 'unearned_pedestrian_shoe');
  });
});
