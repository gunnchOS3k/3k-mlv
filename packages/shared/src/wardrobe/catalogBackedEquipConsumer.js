/**
 * Catalog-backed equip consumer for MLV and Pedestrian surfaces.
 * Resolves versioned item ids through a catalog and entitlement feed only.
 * Does not load meshes or grant gameplay advantage.
 */

import { evaluateSharedItemEquip } from './sharedItemIdentity.js';

/**
 * @param {{ catalogById: Map<string, object>, resolveEntitlement?: (ctx: { surface: string, itemId: string, subjectId?: string | null }) => { earned?: boolean } }} options
 */
export function createCatalogBackedEquipConsumer({ catalogById, resolveEntitlement } = {}) {
  if (!catalogById || typeof catalogById.get !== 'function') {
    throw new Error('catalogById_required');
  }
  const resolve = typeof resolveEntitlement === 'function'
    ? resolveEntitlement
    : () => ({ earned: false });

  return {
    equip({ surface, itemId, subjectId = null }) {
      const item = catalogById.get(itemId) ?? null;
      const entitlement = resolve({ surface, itemId, subjectId });
      return evaluateSharedItemEquip({ surface, item: item, entitlement });
    },
  };
}

/** Minimal in-memory catalog map from plain records keyed by versioned item id. */
export function wardrobeCatalogFromRecords(records = []) {
  const map = new Map();
  for (const record of records) {
    if (record?.id) map.set(record.id, record);
  }
  return map;
}