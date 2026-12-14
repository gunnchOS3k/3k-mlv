import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
const here=resolve(process.argv[3]||'apps/mlv-web','node_modules/three');
const T=await import(here+'/build/three.module.js');
const {GLTFLoader}=await import(here+'/examples/jsm/loaders/GLTFLoader.js');
const report={};
for(const name of ['Scout','Folio','Pulse']){
 const bytes=readFileSync(resolve(process.argv[2],name+'.glb'));
 const model=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
 const meshes=[];
 model.scene.traverse(n=>{if(n.isSkinnedMesh)meshes.push(n)});
 assert.equal(meshes.length,1);
 const [mesh]=meshes,bones=mesh.skeleton.bones;
 assert.equal(new Set(bones.map(b=>b.name)).size,16);
 assert.equal(bones.filter(b=>!b.parent?.isBone).length,1);
 assert.equal(mesh.skeleton.boneInverses.filter(m=>Math.abs(m.determinant())>1e-8).length,16);
 const g=mesh.geometry,{position:p,normal,skinWeight:w,skinIndex:j}=g.attributes;
 let mixed=0,flat=0,flips=0;
 const used=new Set(),edges=new Map(),faces=new Set(),root=Array.from({length:p.count},(_,i)=>i);
 function find(i){while(root[i]!==i)i=root[i];return i}
 for(const a of Object.values(g.attributes))assert.ok(a.array.every(Number.isFinite));
 for(let i=0;i<p.count;i++){
  let sum=0,n=0;
  for(let k=0;k<4;k++){
   const id=j.getComponent(i,k),v=w.getComponent(i,k);
   assert.ok(v>=0&&v<=1&&Number.isInteger(id)&&id>=0&&id<16);
   if(v>0){used.add(id);n++}
   sum+=v;
  }
  if(n>1)mixed++;
  assert.ok(Math.abs(sum-1)<1e-5);
 }
 const A=new T.Vector3(),B=A.clone(),C=A.clone();
 for(let f=0;f<g.index.count;f+=3){
  const tri=[0,1,2].map(k=>g.index.getX(f+k));
  assert.ok(tri.every(i=>i>=0&&i<p.count));
  const [a,b,c]=tri;
  A.fromBufferAttribute(p,a);B.fromBufferAttribute(p,b);C.fromBufferAttribute(p,c);
  if(B.sub(A).cross(C.sub(A)).lengthSq()<1e-20)flat++;
  for(let k=0;k<3;k++){
   const u=tri[k],v=tri[(k+1)%3],key=Math.min(u,v)*p.count+Math.max(u,v);
   const e=edges.get(key)||[0,0]; e[0]++;e[1]+=u<v?1:-1;edges.set(key,e);
   root[find(u)]=find(v);
  }
  faces.add(tri.sort((x,y)=>x-y).join());
 }
 const boundaries=[...edges.values()].filter(([n])=>n===1).length;
 const overfull=[...edges.values()].filter(([n])=>n>2).length;
 flips=[...edges.values()].filter(([n,dir])=>n===2&&dir!==0).length;
 const mixer=new T.AnimationMixer(model.scene),frames={};
 for(const clip of model.animations){
  assert.ok(clip.duration>0);
  for(const t of clip.tracks){
   assert.ok(t.values.every(Number.isFinite));
   assert.ok(t.times.every((v,i)=>!i||v>t.times[i-1]));
   assert.ok(bones.some(b=>t.name.startsWith(b.name+'.')));
   for(let k=0;k<t.getValueSize();k++)assert.ok(Math.abs(t.values[k]-t.values[t.values.length-t.getValueSize()+k])<1e-5);
  }
  mixer.clipAction(clip).play();
  const heights=[];
  for(let i=0;i<12;i++){
   mixer.setTime(i*clip.duration/12);model.scene.updateMatrixWorld(true);
   mesh.computeBoundingBox();
   const low=mesh.boundingBox.min.y,high=mesh.boundingBox.max.y;
   assert.ok(Number.isFinite(low)&&Number.isFinite(high)&&high-low>1);
   heights.push(low);
  }
  frames[clip.name]=[Math.min(...heights),Math.max(...heights)].map(x=>+x.toFixed(4));
  mixer.stopAllAction();
 }
 assert.equal(Object.keys(frames).length,7);
 report[name]={sha256:createHash('sha256').update(bytes).digest('hex'),vertices:p.count,triangles:g.index.count/3,shells:new Set(root.map((_,i)=>find(i))).size,
  weightedBones:used.size,mixed,boundaries,overfull,flips,flat,duplicate:g.index.count/3-faces.size,frames};
}
console.log(JSON.stringify(report,null,2));
for(const r of Object.values(report))assert.equal(r.flat+r.overfull+r.flips+r.duplicate+(process.argv.includes('--closed')?r.boundaries:0),0);
