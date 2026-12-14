import test from 'node:test';
import assert from 'node:assert/strict';
import { createAvatar, actions, animationClips } from '../../apps/mlv-web/src/world/avatarRig.mjs';
import { checkedLook, defaultLook, directions, choices, outfits, equippedItems, rememberLook, restoreLook, retainOwner, lookKey } from '../../apps/mlv-web/src/world/avatarLook.mjs';

test('only local presentation survives in-tab reload, with fail-closed owner transitions',()=>{
  const storage=new Map();
  const tab={setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k),removeItem:k=>storage.delete(k)};
  assert.ok(rememberLook('A',directions.Pulse,tab));
  assert.deepEqual(restoreLook('A',tab),directions.Pulse);
  assert.equal(restoreLook('B',tab),defaultLook);
  retainOwner('B',tab);
  assert.equal(storage.size,0);
  assert.equal(rememberLook(null,defaultLook,tab),false);
  assert.equal(rememberLook('A',defaultLook,{setItem(){throw new Error()}}),false);
  for(const value of [{...defaultLook,earned:true},{...defaultLook,footwear:'item:pedestrian:reedline@v1'},
    {...defaultLook,hearing:'__proto__'},null,[],{}]) {
    assert.equal(checkedLook(value),null);
    assert.equal(rememberLook('A',value,tab),false);
    tab.setItem(lookKey,JSON.stringify({owner:'A',look:value}));
    assert.equal(restoreLook('A',tab),defaultLook);
  }
  tab.setItem(lookKey,'invalid');
  retainOwner(null,tab);
  assert.equal(storage.size,0);
});
test('all outfits are versioned built-ins with fitted skeletal surfaces and normalized influence',()=>{
  for(const base of Object.values(directions)) for(const fit of choices.fit) for(const outfit of Object.values(outfits)) {
    const look={...base,fit,...outfit};
    const {mesh,pose,dispose}=createAvatar(look);
    assert.equal(mesh.isSkinnedMesh,true);
    assert.deepEqual(mesh.userData.items,equippedItems(look).map(x=>x.id));
    assert.ok(mesh.userData.items.every(x=>/^item:mlv:[a-z]+@v1$/.test(x)));
    const a=mesh.geometry.attributes;
    assert.ok(a.position.count>1500);
    let blended=0;
    for(let i=0;i<a.position.count;i++) {
      assert.ok(Math.abs(a.skinWeight.getX(i)+a.skinWeight.getY(i)-1)<1e-5);
      if (a.skinWeight.getY(i)>0 && a.skinWeight.getY(i)<1) blended++;
      assert.ok(a.skinIndex.getX(i)<mesh.skeleton.bones.length && a.skinIndex.getY(i)<mesh.skeleton.bones.length);
    }
    assert.ok(blended>80);
    for(const action of actions) {
      pose(action,.28);
      mesh.computeBoundingBox();
      const {min,max}=mesh.boundingBox;
      assert.ok([min.x,min.y,min.z,max.x,max.y,max.z].every(Number.isFinite));
      assert.ok(min.y>-.08 && max.y<2.3,action+' '+min.y+' '+max.y);
    }
    dispose();
  }
});
test('exported channels target live bones, reduced motion holds, expressions and gait change the rendered geometry',()=>{
  const rig=createAvatar(defaultLook);
  const clips=animationClips(rig);
  assert.deepEqual(clips.map(c=>c.name),actions);
  assert.ok(clips.every(c=>c.validate()&&c.tracks.every(t=>rig.mesh.skeleton.getBoneByName(t.name.split('.')[0]))));
  const transforms=()=>rig.mesh.skeleton.bones.flatMap(b=>b.matrixWorld.toArray());
  rig.pose('walk',0,true);
  const still=transforms();
  rig.pose('walk',1,true);
  assert.deepEqual(transforms(),still);
  rig.pose('walk',.25);
  assert.notDeepEqual(transforms(),still);
  for(const [key,options] of Object.entries(choices)) for(const option of options.slice(1)) {
    const other=createAvatar({...defaultLook,[key]:option});
    const A=other.mesh.geometry.attributes, B=rig.mesh.geometry.attributes;
    if(key==='silhouette') assert.notEqual(other.joints.head.scale.x,rig.joints.head.scale.x);
    else assert.ok(A.position.array.length!==B.position.array.length||
      A.position.array.some((v,i)=>v!==B.position.array[i]||A.color.array[i]!==B.color.array[i]),key);
    other.dispose();
  }
  rig.dispose();
});
