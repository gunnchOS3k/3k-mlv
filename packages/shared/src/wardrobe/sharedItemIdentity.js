/**
 * Shared item-identity boundary. Versioned ids and equip decisions only.
 * Pedestrian WardrobeCatalog / CreatedRacerStore remain the gameplay catalog.
 * This module does not load meshes, grant grades, or mark lessons complete.
 * MLV CharacterAvatar remains a capsule placeholder; this contract does not replace it.
 */

export const SHARED_ITEM_IDENTITY_SCHEMA = 'gunnchos.shared_item_identity/v1';

const VERSIONED_ITEM_ID = /^item:([a-z0-9-]+):([a-z0-9_]+)@(v[1-9][0-9]*)$/;

export function parseVersionedItemId(itemId) {
  if (typeof itemId !== 'string') {
    return { ok: false, reason: 'item_id_required' };
  }
  const match = VERSIONED_ITEM_ID.exec(itemId);
  if (!match) return { ok: false, reason: 'item_id_not_versioned' };
  return {
    ok: true,
    reason: null,
    item_id: itemId,
    domain: match[1],
    slug: match[2],
    version: match[3],
  };
}

function decision(extra) {
  return {
    schema: SHARED_ITEM_IDENTITY_SCHEMA,
    model: null,
    grade: null,
    lesson_completed: null,
    completion: null,
    grants_racing_advantage: false,
    grants_scoring_advantage: false,
    ...extra,
  };
}

/**
 * Cosmetic equip is separate from gameplay entitlement.
 * A missing or unearned Pedestrian footwear item cannot be equipped on MLV.
 */
export function evaluateSharedItemEquip(input = {}) {
  const item = input.item;
  if (!item || item.missing === true) {
    return decision({
      ok: false,
      reason: 'missing_item',
      cosmetic_equip: false,
      gameplay_entitlement: false,
    });
  }
  const parsed = parseVersionedItemId(item.id);
  if (!parsed.ok) {
    return decision({
      ok: false,
      reason: parsed.reason,
      cosmetic_equip: false,
      gameplay_entitlement: false,
    });
  }
  const earned = input.entitlement?.earned === true;
  const pedestrianShoe = parsed.domain === 'pedestrian' && item.kind === 'footwear';
  if (pedestrianShoe && !earned) {
    return decision({
      ok: false,
      reason: 'unearned_pedestrian_shoe',
      item_id: parsed.item_id,
      domain: parsed.domain,
      slug: parsed.slug,
      version: parsed.version,
      cosmetic_equip: false,
      gameplay_entitlement: false,
    });
  }
  if (input.surface === 'mlv' && (item.grants_racing_advantage === true || item.gameplay_entitlement === true && item.kind === 'footwear')) {
    return decision({
      ok: false,
      reason: 'cosmetic_must_not_grant_racing_advantage',
      item_id: parsed.item_id,
      cosmetic_equip: false,
      gameplay_entitlement: false,
    });
  }
  if (item.grants_scoring_advantage === true || item.grants_racing_advantage === true) {
    return decision({
      ok: false,
      reason: item.grants_scoring_advantage === true
        ? 'cosmetic_must_not_grant_scoring_advantage'
        : 'cosmetic_must_not_grant_racing_advantage',
      item_id: parsed.item_id,
      cosmetic_equip: false,
      gameplay_entitlement: false,
    });
  }
  return decision({
    ok: true,
    reason: null,
    item_id: parsed.item_id,
    domain: parsed.domain,
    slug: parsed.slug,
    version: parsed.version,
    cosmetic_equip: item.cosmetic_equip === true,
    gameplay_entitlement: item.gameplay_entitlement === true && earned,
  });
}
