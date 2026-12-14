import { createCatalogBackedEquipConsumer, wardrobeCatalogFromRecords } from '../../../../packages/shared/src/wardrobe/catalogBackedEquipConsumer.js';

// Only local style choices. No arbitrary mesh, catalog, entitlement or account claims.
export const choices = {
  silhouette: ['Scout', 'Folio', 'Pulse'],
  fit: ['Classic', 'Narrow', 'Broad', 'Full'],
  complexion: ['Umber', 'Espresso', 'Sepia', 'Copper', 'Honey', 'Sand', 'Peach', 'Porcelain'],
  hair: ['Coils', 'Crop', 'Sweep', 'Twin buns', 'Bare'],
  tone: ['Ink', 'Cocoa', 'Copper', 'Wheat', 'Silver', 'Violet'],
  jacket: ['Lagoon', 'Saffron', 'Iris', 'Ember', 'Night'],
  cut: ['Varsity', 'Pullover', 'Blazer', 'Cardigan', 'Track', 'Lounge'],
  footwear: ['Trainers', 'Loafers', 'Boots', 'Slippers'],
  accessory: ['None', 'Satchel', 'Headphones'],
  lenses: ['None', 'Ocean', 'Amber'],
  hearing: ['None', 'Left', 'Right', 'Both'],
  expression: ['Smile', 'Calm', 'Surprised'],
};
export const labels = {
  silhouette: 'Proportions', footwear: 'Footwear', accessory: 'Accessory', fit: 'Build', complexion: 'Skin tone', hair: 'Hair style', tone: 'Hair color',
  jacket: 'Fabric palette', cut: 'Top', lenses: 'Glasses', hearing: 'Hearing aids', expression: 'Expression',
};
export const defaultLook = Object.freeze(Object.fromEntries(Object.entries(choices).map(([k, v]) => [k, v[0]])));
export function checkedLook(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== Object.keys(choices).length ||
      !Object.entries(choices).every(([k, allowed]) => Object.hasOwn(value, k) && allowed.includes(value[k]))) return null;
  return Object.fromEntries(Object.keys(choices).map(k => [k, value[k]]));
}

// Private to the active account in this tab. Never included in shared scene or route state.
export const lookKey = 'mlv.avatar.tab.v1';
export function restoreLook(owner, storage) {
  try {
    const record = JSON.parse((storage ?? window.sessionStorage).getItem(lookKey) || 'null');
    if (owner && record?.owner === owner) return checkedLook(record.look) ?? defaultLook;
  } catch { /* unavailable or invalid */ }
  return defaultLook;
}
export function retainOwner(owner, storage) {
  try {
    const store = storage ?? window.sessionStorage;
    const raw = store.getItem(lookKey);
    if (!raw) return;
    if (owner) {
      try {
        const saved = JSON.parse(raw);
        if (saved?.owner === owner && checkedLook(saved.look)) return;
      } catch { /* discard malformed data */ }
    }
    store.removeItem(lookKey);
  } catch { /* no accessible store */ }
}
export function rememberLook(owner, value, storage) {
  const look = checkedLook(value);
  if (!owner || !look) return false;
  try {
    (storage ?? window.sessionStorage).setItem(lookKey, JSON.stringify({ owner, look }));
    return true;
  } catch { return false; }
}

export const directions = {
  Scout: defaultLook,
  Folio: {...defaultLook, silhouette:'Folio', complexion:'Sand', fit:'Narrow', hair:'Sweep', tone:'Cocoa',
    jacket:'Iris', cut:'Blazer', lenses:'Amber', footwear:'Loafers', accessory:'Satchel', expression:'Calm'},
  Pulse: {...defaultLook, silhouette:'Pulse', complexion:'Espresso', fit:'Full', hair:'Twin buns',
    jacket:'Ember', cut:'Track', footwear:'Boots', accessory:'Headphones', expression:'Surprised'},
};
export const outfits = {
  Campus: {cut:'Varsity', jacket:'Lagoon', footwear:'Trainers', accessory:'Satchel'},
  Work: {cut:'Cardigan', jacket:'Saffron', footwear:'Loafers', accessory:'None'},
  Formal: {cut:'Blazer', jacket:'Night', footwear:'Loafers', accessory:'None'},
  Weekend: {cut:'Pullover', jacket:'Iris', footwear:'Boots', accessory:'Headphones'},
  Training: {cut:'Track', jacket:'Ember', footwear:'Trainers', accessory:'None'},
  Home: {cut:'Lounge', jacket:'Iris', footwear:'Slippers', accessory:'None'},
};

// Built-in items are available without a race account. No Pedestrian grant can
// originate in the editor, saved appearance, route, or an arbitrary item id.
const items = Object.entries({cut:'top',footwear:'footwear',accessory:'accessory'}).flatMap(([slot,kind]) =>
  choices[slot].filter(v=>v!=='None').map(label=>({
    id:'item:mlv:'+label.toLowerCase()+'@v1', kind, slug:label, slot,
    cosmetic_equip:true, gameplay_entitlement:false,
    grants_racing_advantage:false, grants_scoring_advantage:false,
  })));
const catalog = createCatalogBackedEquipConsumer({catalogById:wardrobeCatalogFromRecords(items)});
export function equippedItems(input) {
  const look = checkedLook(input) ?? defaultLook;
  return items.filter(item=>item.slug===look[item.slot]).map(item=>{
    const decision = catalog.equip({surface:'mlv',itemId:item.id});
    if (!decision.ok || !decision.cosmetic_equip || decision.gameplay_entitlement) throw Error('invalid built-in');
    return {slot:item.slot, id:decision.item_id, label:item.slug};
  });
}
