// Development review entry only. Exports the same authored skinned model as WorldRuntime.
import * as T from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createAvatar, animationClips, actions } from './src/world/avatarRig.mjs';
import { directions, outfits, choices } from './src/world/avatarLook.mjs';

async function exportRig(look) {
  const rig=createAvatar(look);
  const clips=animationClips(rig);
  for(const b of rig.mesh.skeleton.bones) {
    b.quaternion.identity();
  }
  rig.mesh.updateMatrixWorld(true);
  const glb=await new GLTFExporter().parseAsync(rig.mesh,{binary:true,animations:clips,trs:true});
  const model=await new GLTFLoader().parseAsync(glb,'');
  let mesh;
  model.scene.traverse(o=>{if(o.isSkinnedMesh) mesh=o;});
  if(mesh?.skeleton.bones.length!==rig.mesh.skeleton.bones.length ||
    model.animations.map(c=>c.name).join()!==actions.join()) throw Error('Rig roundtrip failed');
  const mixer=new T.AnimationMixer(model.scene);
  const samples={};
  for(const clip of model.animations) {
    mixer.clipAction(clip).play();
    mixer.setTime(clip.duration*.25);
    model.scene.updateMatrixWorld(true);
    rig.pose(clip.name,clip.duration*.25);
    let maxError=0;
    for(const b of mesh.skeleton.bones) {
      const expected=rig.joints[b.name].matrixWorld.elements;
      b.matrixWorld.elements.forEach((v,i)=>{maxError=Math.max(maxError,Math.abs(v-expected[i]));});
    }
    samples[clip.name]=maxError;
    if(!(maxError<1e-5)) throw Error(clip.name+' transform error '+maxError);
    mixer.stopAllAction();
  }
  rig.dispose();
  return {glb,stats:{bones:mesh.skeleton.bones.length,triangles:mesh.geometry.index.count/3,clips:samples}};
}
const colors=['#daeee9','#eee6f8','#ffebd3'];
const names=Object.keys(directions);
export async function prepare() {
  window.models={};
  const stats={};
  for(const [name,look] of Object.entries(directions)) {
    const {glb,stats:summary}=await exportRig(look);
    const repeat=await exportRig(look);
    const bytes=new Uint8Array(glb);
    const again=new Uint8Array(repeat.glb);
    if(again.length!==bytes.length || !again.every((v,i)=>v===bytes[i])) throw Error('Non-repeatable GLB');
    let binary='';
    for(let i=0;i<bytes.length;i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
    window.models[name]=btoa(binary);
    stats[name]={...summary,repeatByteIdentical:true};
  }
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
  renderer.setPixelRatio(1.35);
  window.plate=(mode)=>{
    const face=mode==='expressions', fit=mode==='wardrobe', moving=mode==='motions', skeleton=mode==='skeleton';
    const turn=names.includes(mode);
    const title=turn?mode+'   /   Turnaround':({directions:'Three directions',expressions:'Expression study',
      wardrobe:'From home to campus',motions:'Motion study',skeleton:'Skeleton and skin'})[mode];
    const studio=document.createElement('main');
    studio.style.cssText='background:#fcfaf5;padding:32px 38px;color:#152d40;font:17px Arial,sans-serif';
    studio.innerHTML='<div style="letter-spacing:3px;font-weight:700;font-size:14px;color:#10615f">3K   /   MY LITTLE VICINITY &nbsp; + &nbsp; ART REVIEW</div><h1 style="font-size:34px;margin:12px 0 24px">'+title+'</h1>';
    const grid=document.createElement('div');
    grid.style.cssText='display:grid;grid-template-columns:repeat('+ (turn?4:3) +',minmax(0,1fr));gap:14px';
    studio.append(grid);
    const list=face?names.flatMap(n=>choices.expression.map(expression=>[n,expression,{expression},0,'idle'])):
      fit?Object.entries(outfits).map(([label,wear],i)=>[names[i%3],label,wear,.32,'idle']):
      moving?actions.slice(1).map((pose,i)=>[names[i%3],pose,{},[.92,.92,1.1,.22,-.22,-.94][i],pose]):
      turn?['Front','Three-quarter','Side','Back'].map((label,i)=>[mode,label,{},[0,Math.PI/4,Math.PI/2,Math.PI][i],'idle']):
      names.map((n,i)=>[n,n,{},[.26,-.28,.22][i],skeleton?'walk':['wave','idle','idle'][i]]);
    for(const [name,label,patch,yaw,pose] of list) {
      const width=turn?266:356,height=face?254:fit||moving?370:555;
      renderer.setSize(width,height);
      const scene=new T.Scene();
      const look={...directions[name],...patch};
      const rig=createAvatar(look);
      rig.pose(pose,.29);
      rig.mesh.rotation.y=yaw;
      scene.add(rig.mesh);
      const frame=face?.729:moving?2.29:turn?2.24:2.13;
      const k=frame/2,ratio=width/height;
      const cam=new T.OrthographicCamera(-k*ratio,k*ratio,k,-k,.01,10);
      const eye=face?rig.joints.lids.getWorldPosition(new T.Vector3()).y+.043:.969;
      cam.position.set(0,eye+(face?0:.25),4);
      cam.lookAt(0,eye,0);
      scene.add(new T.HemisphereLight(0xfffaff,0xdce6fb,1.6));
      for(const [x,y,z,intensity,color] of [[-3,5,4,2.15,0xfff9f0],[3,2,-2,2.8,0xbce4ff],[3,1,4,.52,0xfff2ee]]) {
        const l=new T.DirectionalLight(color,intensity);
        l.position.set(x,y,z); scene.add(l);
      }
      if(!face) {
        const disk=new T.Mesh(new T.CircleGeometry(.47,64),new T.MeshBasicMaterial({color:0x214253,transparent:true,opacity:.16}));
        disk.rotation.x=-Math.PI/2;disk.position.y=-.006;
        scene.add(disk);
      }
      if(skeleton){
        rig.mesh.material.transparent=true;rig.mesh.material.opacity=.28;rig.mesh.material.depthWrite=false;
        const helper=new T.SkeletonHelper(rig.mesh);
        helper.material.depthTest=false;helper.renderOrder=3;
        scene.add(helper);
        for(const joint of Object.values(rig.joints)) {
          const dot=new T.Mesh(new T.SphereGeometry(.018,10,8),new T.MeshBasicMaterial({color:0x223654,depthTest:false}));
          dot.renderOrder=4; joint.add(dot);
        }
      }
      renderer.render(scene,cam);
      const card=document.createElement('div');
      card.style.cssText='border-radius:18px;overflow:hidden;background:'+colors[names.indexOf(name)];
      card.innerHTML='<img style="display:block;width:100%" src="'+renderer.domElement.toDataURL()+'"><div style="padding:14px 20px;background:#ffffffa6;font-weight:700;text-transform:capitalize">'+label+'</div>';
      grid.append(card);
      scene.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
      rig.dispose();
    }
    studio.insertAdjacentHTML('beforeend','<div style="margin-top:19px;color:#496173">Original skinned models &nbsp; / &nbsp; '+(skeleton?'16 joints per rig':'MLV runtime geometry')+' &nbsp; / &nbsp; For owner review</div>');
    document.body.replaceChildren(studio);
  };
  return stats;
}
