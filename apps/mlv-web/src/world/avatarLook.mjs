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
export function rememberLook(owner, value, storage, wardrobe) {
  const look = checkedLook(value);
  if (!owner || !look) return false;
  try {
    const store=storage ?? window.sessionStorage;
    const outfits=wardrobe ?? restoreWardrobe(owner,store);
    if(!Array.isArray(outfits)||outfits.length!==3||outfits.some(set=>set!==null&&!readOutfit(set))) return false;
    const raw=JSON.stringify({owner,look,wardrobe:outfits.map(set=>set && saveOutfit({...defaultLook,...readOutfit(set)}))});
    store.setItem(lookKey,raw);
    return store.getItem(lookKey)===raw;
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


// User presets store only cosmetic IDs and palette. Resolve on every restore.
// A stale or foreign ID invalidates just its outfit, never the account's other slots.
export function saveOutfit(look) {
  if (!checkedLook(look)) return null;
  return {palette:look.jacket,ids:equippedItems(look).map(item=>item.id)};
}
export function readOutfit(set) {
  if(!set || Object.keys(set).length!==2 || !choices.jacket.includes(set.palette)
    || !Array.isArray(set.ids) || set.ids.length<2 || set.ids.length>3) return null;
  const slots=new Map();
  for(const id of set.ids) {
    const item=items.find(row=>row.id===id);
    if(!item || slots.has(item.slot)) return null;
    const decision=catalog.equip({surface:'mlv',itemId:id});
    if(!decision.ok || decision.item_id!==id || !decision.cosmetic_equip || decision.gameplay_entitlement) return null;
    slots.set(item.slot,item.slug);
  }
  if(!slots.has('cut')||!slots.has('footwear')) return null;
  return {cut:slots.get('cut'),footwear:slots.get('footwear'),accessory:slots.get('accessory')??'None',jacket:set.palette};
}
export function restoreWardrobe(owner,storage) {
  try {
    const record=JSON.parse((storage ?? window.sessionStorage).getItem(lookKey) || 'null');
    if(owner && record?.owner===owner && checkedLook(record.look) && Array.isArray(record.wardrobe) && record.wardrobe.length===3)
      return record.wardrobe.map(entry=>readOutfit(entry)?entry:null);
  } catch { /* blocked or malformed */ }
  return [null,null,null];
}
