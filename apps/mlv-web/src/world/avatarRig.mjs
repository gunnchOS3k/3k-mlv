import { AnimationClip, QuaternionKeyframeTrack, VectorKeyframeTrack, Bone, BufferGeometry, Color, Float32BufferAttribute, MeshStandardMaterial,
  Skeleton, SkinnedMesh, Uint16BufferAttribute } from 'three';
import { checkedLook, defaultLook, choices, equippedItems } from './avatarLook.mjs';

// Original MLV model. Metres, +Y up, +Z forward. Each profile is drawn in bind space.
// Fit is baked into garment patterns and joint locations, never the world collider.
const palettes = {
  Lagoon: [0x147e83, 0x123454, 0xffcb63], Saffron: [0xe79425, 0x5c3041, 0xffefbb],
  Iris: [0x8569d1, 0x352659, 0x8debd5], Ember: [0xc54343, 0x4a2037, 0xffd77b],
  Night: [0x24364b, 0x101725, 0x86def7],
};
export function createAvatar(input) {
  const look = checkedLook(input) ?? defaultLook;
  const skin = [0x915338,0x552f26,0x713e2d,0xb56e4c,0xd6915c,0xe4af7d,0xf4bf9d,0xffdec9][choices.complexion.indexOf(look.complexion)];
  const hair = [0x231e2a,0x553129,0xa44227,0xdfb164,0xd6d3cc,0x66318a][choices.tone.indexOf(look.tone)];
  const [cloth, trim, signal] = palettes[look.jacket];
  const [shoulder, waist, hip, girth] = {
    Classic: [.212,.161,.183,1], Narrow: [.185,.139,.159,.89],
    Broad: [.252,.18,.189,1.1], Full: [.243,.218,.224,1.19],
  }[look.fit];
  const pants = 0x263856, ink = 0x19192a, white = 0xfff5dc;
  const gear = Object.fromEntries(equippedItems(look).map(item=>[item.slot,item.label]));
  const zip = ['Varsity','Blazer','Cardigan','Track'].includes(gear.cut);
  const formal = ['Blazer','Cardigan'].includes(gear.cut);
  const pulse = look.silhouette==='Pulse', folio=look.silhouette==='Folio';
  const xyz = [], rgb = [], ids = [], weights = [], indices = [], bones = [], joints = {}, origins = [];
  function joint(name, parent, x, y, z=0) {
    const b = new Bone();
    b.name = name;
    b.position.set(x,y,z);
    if (parent != null) {
      const p = origins[parent];
      b.position.x -= p[0]; b.position.y -= p[1]; b.position.z -= p[2];
      bones[parent].add(b);
    }
    origins.push([x,y,z]);
    joints[name] = b;
    return bones.push(b)-1;
  }
  // Rows: height, half width, depth, center X/Z, optional secondary bone and weight.
  function loft(b, color, rows, n=16) {
    const c = new Color(color);
    const start = xyz.length/3;
    for (const [y,w,d,x=0,z=0,b2=b,t=0] of rows) {
      for (let j=0;j<n;j++) {
        const a = j*Math.PI*2/n;
        xyz.push(x+w*Math.sin(a),y,z+d*Math.cos(a));
        rgb.push(c.r,c.g,c.b); ids.push(b,b2,0,0); weights.push(1-t,t,0,0);
      }
    }
    for (let r=1;r<rows.length;r++) {
      const i = start+(r-1)*n;
      for (let j=0;j<n;j++) {
        const a=i+j, k=i+(j+1)%n;
        indices.push(a,k,a+n,k,k+n,a+n);
      }
    }
    const end=start+(rows.length-1)*n;
    for (let j=1;j<n-1;j++) indices.push(start,start+j+1,start+j,end,end+j,end+j+1);
  }
  function oval(b,c,x,y,z,w,h,d,n=10) {
    loft(b,c,[-.99,-.76,-.4,0,.4,.76,.99].map(k=>{
      const q=Math.sqrt(1-k*k);
      return [y+h*k,w*q,d*q,x,z];
    }),n);
  }
  // Curved facial strokes, spectacle rims and temples follow their own paths.
  function stroke(b,color,path,r) {
    const c=new Color(color), start=xyz.length/3;
    // Reuse the first profile at closed spectacle rims. Smooth its tangent
    // across the join. Open strokes terminate in two oriented end caps.
    const loop=path[0].every((v,k)=>Math.abs(v-path.at(-1)[k])<1e-8);
    const count=path.length-(loop?1:0);
    for(let i=0;i<count;i++) {
      const [x,y,z]=path[i], a=path[loop?(i+count-1)%count:Math.max(0,i-1)];
      const d=path[loop?(i+1)%count:Math.min(count-1,i+1)];
      const dx=d[0]-a[0],dy=d[1]-a[1],dz=d[2]-a[2];
      const yaw=Math.atan2(dy,dx), pitch=Math.atan2(dz,Math.hypot(dx,dy));
      for(let j=0;j<8;j++) {
        const h=r*Math.sin(j*Math.PI/4), w=r*Math.cos(j*Math.PI/4);
        xyz.push(x-w*Math.sin(yaw)-h*Math.sin(pitch)*Math.cos(yaw),
          y+w*Math.cos(yaw)-h*Math.sin(pitch)*Math.sin(yaw),z+h*Math.cos(pitch));
        ids.push(b,0,0,0);weights.push(1,0,0,0);rgb.push(c.r,c.g,c.b);
        const k=start+8*i+j,l=start+8*i+(j+1)%8;
        if(i) indices.push(k-8,l-8,k,l-8,l,k);
      }
    }
    const end=start+8*(count-1);
    if(loop) {
      for(let j=0;j<8;j++) {
        const k=(j+1)%8;
        indices.push(end+j,end+k,start+j,end+k,start+k,start+j);
      }
    } else {
      for(let j=1;j<7;j++) indices.push(start,start+j+1,start+j,end,end+j,end+j+1);
    }
  }
  const root = joint('pelvis',null,0,.845);
  const torso = joint('spine',root,0,1.02);
  const head = joint('head',torso,0,1.405);
  const eyes = joint('lids',head,0,1.585,.15);
  const depth = .13*girth;
  loft(root,pants,[[.757,hip*.85,depth*.75],[.825,hip,depth],[.938,waist,depth*.9]]);
  loft(root,cloth,[[.866,hip+.012,depth+.012],[.96,waist+.011,depth,0,0,torso,.3],
    [1.1,waist+.005,depth*.98,0,0,torso,.8],[1.245,shoulder-.006,depth,0,0,torso,1],
    [1.305,shoulder-.022,depth*.87,0,0,torso,1],[1.365,.088,.082,0,0,torso,1]],24);
  loft(root,trim,[[.848,hip+.012,depth+.01],[.885,hip+.015,depth+.015]],24);
  loft(torso,skin,[[1.308,.07,.07],[1.49,.074,.071]]);
  loft(torso,trim,[[1.335,.137,.11],[1.386,.103,.092]]);
  loft(torso,signal,[[1.36,.12,.104],[1.371,.116,.102]]);
  if (zip) loft(root,white,[[.875,.006,.004,0,depth+.016],[.96,.006,.004,0,depth+.002,torso,.3],
    [1.1,.006,.004,0,depth*.98+.002,torso,.8],[1.245,.006,.004,0,depth+.002,torso,1],
    [1.34,.006,.004,0,.104,torso,1]],6);
  else oval(torso,trim,0,1.026,depth*.87,waist*.78,.075,.036);
  // Twin offset chevrons, repeated on the back so the player can see the palette.
  for (const sign of [-1,1]) {
    if (sign===1 && formal) continue;
    const x = sign===1 ? .081 : 0, scale=sign===1 ? .5:1;
    for (const k of [-1,1]) {
      loft(torso,k===1?signal:white,[[-.055,0],[0,.046],[.055,0]].map(([dy,dx])=>
        [1.211+scale*dy,scale*.022,.009,x+scale*(dx+k*.031),sign*depth*(sign===1?.91:.972)]),6);
    }
  }
  if (formal) {
    loft(torso,white,[[1.13,.012,.01,0,depth],[1.25,.066,.016,0,depth-.006],[1.335,.076,.02,0,.098]]);
    for (const s of [-1,1]) loft(torso,trim,[[1.12,.01,.012,s*.012,depth],[1.244,.029,.016,s*.068,depth-.007],
      [1.27,.022,.016,s*.061,depth-.004],[1.30,.034,.013,s*.084,.104],[1.355,.018,.014,s*.072,.086]]);
    if(gear.cut==='Blazer') loft(torso,signal,[[1.17,.012,.007,0,depth+.013],[1.204,.027,.008,0,depth+.016],
      [1.30,.012,.007,0,.131],[1.331,.022,.01,0,.122]]);
    for(const y of [.946,1.03,1.108]) oval(torso,signal,.018,y,depth+.006,.01,.01,.006);
  } else if (gear.cut==='Pullover'||gear.cut==='Lounge') {
    loft(torso,gear.cut==='Lounge'?cloth:trim,[[1.145,.103,.044,0,-.122],[1.265,.19,.09,0,-.129],[1.377,.124,.092,0,-.083]]);
    for(const s of [-1,1]) loft(torso,white,[[1.211,.004,.004,.055*s,depth+.014],[1.27,.005,.005,.047*s,depth+.011],[1.36,.005,.005,.045*s,.105]],6);
  }
  if(gear.accessory==='Satchel') {
    loft(torso,trim,[[.893,.028,.012,-.161,depth],[1.12,.028,.012,0,depth+.023],[1.265,.027,.012,.094,depth],[1.337,.022,.04,.145,.054]]);
    loft(root,0x753e2c,[[.794,.11,.036,-.11,depth+.024],[.826,.135,.054,-.11,depth+.024],[.99,.128,.045,-.11,depth+.024]]);
    loft(root,0xc67436,[[.895,.111,.022,-.11,depth+.074],[.94,.135,.022,-.11,depth+.072],[.995,.13,.022,-.11,depth+.052]]);
    oval(root,signal,-.11,.91,depth+.098,.018,.021,.008);
  }
  // Face, jaw, nose and expressive features.
  loft(head,skin,[[1.409,.049,.066,0,.039],[1.437,.099,.1,0,.032],
    [1.49,.151,.138,0,.014],[1.562,.171,.157],[1.657,.169,.153,0,-.006],
    [1.725,.134,.127,0,-.012],[1.762,.075,.081,0,-.012],[1.772,.02,.03]],28);
  oval(head,skin,0,1.538,.154,.022,.025,.024);
  const smiling=look.expression==='Smile', surprise=look.expression==='Surprised';
  const arc=(width,height,curve,z)=>Array.from({length:17},(_,i)=>{
    const t=i/8-1;
    return [width*t,height+t*t*curve,z-.008*t*t];
  });
  if (surprise) oval(head,ink,0,1.486,.156,.021,.027,.007);
  else if(smiling) {
    loft(head,0x3b1a25,[[1.46,.01,.005,0,.151],[1.467,.031,.007,0,.154],
      [1.48,.046,.008,0,.153],[1.499,.055,.006,0,.15]]);
    loft(head,white,[[1.49,.038,.005,0,.157],[1.497,.047,.005,0,.155]]);
    oval(head,0xd46a70,0,1.471,.16,.022,.005,.003);
  } else stroke(head,0x431f28,arc(.037,1.48,.005,.157),.004);
  for (const s of [-1,1]) {
    oval(head,skin,s*.167,1.549,-.006,.032,.048,.029);
    if (look.hearing==='Both'||look.hearing===(s>0?'Left':'Right')) {
      oval(head,signal,s*.2,1.558,-.017,.018,.052,.033);
      oval(head,trim,s*.214,1.563,-.016,.008,.029,.02);
      oval(head,signal,s*.19,1.59,.005,.018,.012,.023);
    }
    const eyeH=surprise?.037:smiling?.029:.03;
    oval(eyes,white,s*.064,1.582,.144,.038,eyeH,.016,16);
    oval(eyes,0x60392b,s*.064,1.582,.156,.022,eyeH*.82,.009,16);
    oval(eyes,ink,s*.064,1.584,.161,.016,eyeH*.7,.008,16);
    oval(eyes,0xfffaff,s*.064-.005,1.592,.169,.006,.007,.003,6);
    stroke(head,ink,arc(.034,surprise?1.653:smiling?1.64:1.637,surprise?-.014:-.006,.151)
      .map(([x,y,z])=>[x+s*.066,y,z-s*x*.36]),.006);
    if(gear.accessory==='Headphones' && look.hearing!=='None') {
      // Rest the headset on the collar so neither side obscures hearing aids.
      // Parent the pads to the jacket instead of rotating them with the head.
      oval(torso,trim,s*.124,1.271,depth*.84,.047,.063,.042);
      oval(torso,signal,s*.124,1.271,depth*.84+.027,.04,.052,.026);
      oval(torso,cloth,s*.124,1.271,depth*.84+.042,.031,.04,.019);
      stroke(torso,trim,Array.from({length:18},(_,i)=>{
        const a=i*Math.PI/17;
        return [s*.129*Math.cos(a*.5),1.282+.065*Math.sin(a*.5),depth*.72-.22*Math.sin(a*.5)];
      }),.013);
    } else if(gear.accessory==='Headphones') {
      oval(head,trim,s*.196,1.558,-.013,.038,.078,.07);
      oval(head,signal,s*.226,1.558,-.013,.02,.061,.052);
      oval(head,cloth,s*.24,1.558,-.013,.012,.043,.035);
      loft(head,trim,[[1.55,.016,.025,s*.207,-.017],[1.67,.016,.025,s*.21,-.017],
        [1.772,.021,.025,s*.15,-.017],[1.812,.032,.026,0,-.017]]);
    }
    if (look.lenses!=='None') {
      const frame=look.lenses==='Ocean'?0x103951:0xab5013;
      stroke(head,frame,Array.from({length:41},(_,i)=>{
        const a=i*Math.PI/20;
        return [s*.065+.053*Math.sin(a),1.582+.045*Math.cos(a),.179];
      }),.0055);
      stroke(head,frame,[[s*.116,1.587,.179],[s*.14,1.587,.177],
        [s*.18,1.581,.029],[s*.183,1.576,.003]],.005);
      if(s===1) stroke(head,frame,[[-.015,1.584,.179],[0,1.59,.181],[.015,1.584,.179]],.005);
    }
    if (look.hair==='Twin buns') oval(head,hair,s*.158,1.748,-.055,.095,.104,.091,14);
  }
  if (look.hair!=='Bare') {
    loft(head,hair,[[1.565,.156,.102,0,-.083],[1.644,.18,.135,0,-.04],
      [1.677,.179,.169,0,-.012],[1.738,.149,.143,0,-.016],[1.777,.086,.099,0,-.01],[1.786,.027,.03]],22);
    if (look.hair==='Coils') {
      for (let ring=0;ring<3;ring++) for(let j=0;j<16-ring*5;j++) {
        const a=2*Math.PI*(j+ring*.5)/(16-ring*5), r=.153-.055*ring;
        oval(head,hair,r*Math.sin(a),1.687+.049*ring+.009*Math.cos(5*a),r*Math.cos(a)-.018,.055,.055,.055,8);
      }
    }
    if (look.hair==='Sweep') {
      for (let j=0;j<8;j++) oval(head,hair,.134-j*.032,1.68+j*.011,.069,.059,.067,.101);
    }
  }
  // Each articulated limb shares a continuous surface across the two joints.
  for (const s of [-1,1]) {
    const side = s===1?'L':'R', x=s*hip*.51, g=girth;
    const thigh=joint('hip'+side,root,x,.836);
    const shin=joint('knee'+side,thigh,x,.478,.018);
    const foot=joint('ankle'+side,shin,x,.126);
    const leg=(y,w,z,t)=>[y,w*g,w*g*1.06,x,z,shin,t];
    loft(thigh,pants,[leg(.107,.053,0,1),leg(.185,.064,-.003,1),leg(.309,.074,-.008,1),
      leg(.421,.063,.01,1),leg(.48,.069,.018,.48),leg(.545,.074,.013,0),
      leg(.692,.089,.004,0),leg(.808,.096,0,0),[.882,.085*g,.088*g,x,0,root,.7]]);
    const shoe=gear.footwear, boot=shoe==='Boots', soft=shoe==='Slippers', dress=shoe==='Loafers';
    const base=dress?0x512e2b:boot?trim:cloth;
    const width=.081*g;
    loft(foot,dress?ink:white,[[0,width*.93,.144,x,.047],[.015,width,.155,x,.047],[.044,width,.154,x,.047]],20);
    loft(foot,base,[[.036,width,.153,x,.047],[.073,width*.99,.15,x,.045],
      [.098,width*.94,.143,x,.043],[.123,width*.89,.108,x,.009],[boot?.217:.144,width*.88,.084,x,0]],20);
    if(boot||soft) loft(foot,soft?white:cloth,[[boot?.175:.103,width*1.06,.109,x,0],[boot?.226:.149,width*1.06,.11,x,0]]);
    if (!soft) for(let j=0;j<(dress?1:3);j++)
      stroke(foot,dress?signal:white,[-1,0,1].map(k=>[x+k*width*.56,.116+j*.012-Math.abs(k)*.008,.132-j*.02]),dress?.006:.004);
    const a=shoulder*s, e=a+s*.041, h=e+s*.015;
    const arm=joint('shoulder'+side,torso,a,1.259);
    const elbow=joint('elbow'+side,arm,e,1.012);
    const hand=joint('hand'+side,elbow,h,.809,.037);
    const sleeve=gear.cut==='Varsity'?white:cloth;
    loft(arm,sleeve,[[.797,.047*g,.052*g,h,.037,elbow,1],[.873,.059*g,.063*g,h,.02,elbow,1],
      [.978,.061*g,.065*g,e,.008,elbow,1],[1.012,.06*g,.064*g,e,0,elbow,.5],
      [1.074,.064*g,.064*g,a+s*.03],[1.202,.071*g,.076*g,a+s*.013],
      [1.274,.072*g,.074*g,a],[1.317,.056*g,.06*g,a-s*.016],[1.33,.022,.036,a-s*.025]]);
    for(const [y,c] of [[.801,trim],[.821,signal]]) loft(elbow,c,[[y,.055*g,.058*g,h,.036],[y+.021,.057*g,.061*g,h,.033]]);
    if(gear.cut==='Track') loft(arm,signal,[[.834,.009,.018,h+s*.054*g,.028,elbow,1],[1.012,.009,.018,e+s*.059*g,0,elbow,.5],[1.25,.01,.019,a+s*.077*g,0]]);
    loft(hand,skin,[[.683,.02,.031,h,.041],[.708,.032,.049,h,.04],[.774,.037,.051,h,.037],[.819,.032,.037,h,.037]]);
    oval(hand,skin,h-s*.017,.747,.085,.021,.036,.022);
    for (let j=0;j<4;j++) oval(hand,skin,h,.696,.005+j*.023,.024,.033+Math.sin(j)*.006,.013,7);
  }
  const geom = new BufferGeometry();
  geom.setAttribute('position',new Float32BufferAttribute(xyz,3));
  geom.setAttribute('color',new Float32BufferAttribute(rgb,3));
  geom.setAttribute('skinIndex',new Uint16BufferAttribute(ids,4));
  geom.setAttribute('skinWeight',new Float32BufferAttribute(weights,4));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  const mesh = new SkinnedMesh(geom,new MeshStandardMaterial({ vertexColors:true, roughness:.79 }));
  mesh.name='Vicinity_'+look.silhouette;
  mesh.add(bones[root]);
  mesh.updateMatrixWorld(true);
  mesh.bind(new Skeleton(bones));
  mesh.frustumCulled=false;
  mesh.userData.items=equippedItems(look).map(item=>item.id);
  const height=pulse?.88:folio?1.04:1;
  const headSize=pulse?1.46:folio?1.06:1.26;
  function pose(action='idle', time=0, still=false) {
    const walk=action==='walk'||action==='run', fast=action==='run', sit=action==='sit';
    const t=still?Math.PI/2:time*2*Math.PI/period(action), stride=walk?Math.sin(t)*(fast?.88:.49):0;
    const breath=still?0:Math.sin(t)*.012;
    const wave=action==='wave', reach=action==='reach', cheer=action==='cheer';
    joints.pelvis.scale.set(height,height,height);
    joints.pelvis.position.y=(.845-(sit?.357:0))*height;
    let sole=Infinity;
    joints.spine.rotation.set(fast?.19:breath,-stride*.22,wave?-.064:0);
    joints.head.scale.setScalar(headSize);
    joints.head.rotation.set(-breath-(fast?.1:0),walk?0:breath*3,wave?.1:0);
    joints.lids.scale.y=still?1:Math.max(.08,1-Math.pow(Math.max(0,Math.cos(t-Math.PI*.62)),140));
    for (const [s,side] of [[1,'L'],[-1,'R']]) {
      const swing=stride*s;
      joints['hip'+side].rotation.x=sit?-1.54:-swing;
      joints['knee'+side].rotation.x=sit?1.54:walk&&!still?Math.max(0,-s*Math.cos(t))*(fast?1.06:.53):0;
      const upper=joints['hip'+side].rotation.x, lower=upper+joints['knee'+side].rotation.x;
      joints['ankle'+side].rotation.x=walk?-lower*.8:0;
      const angle=lower+joints['ankle'+side].rotation.x;
      const y=.836-.358*Math.cos(upper)-.018*Math.sin(upper)-.352*Math.cos(lower)+.018*Math.sin(lower)
        -.126*Math.cos(angle)-.047*Math.sin(angle)-.144*Math.abs(Math.sin(angle));
      sole=Math.min(sole,y);
      const greet=wave&&s<0, point=reach&&s<0;
      const extend=point?(1-Math.cos(t))*.5:0;
      joints['shoulder'+side].rotation.set(point?-1.32*extend:sit?-.82:swing*.72,0,
        s*(cheer?2.64:greet?2.09+Math.sin(t)*.17:.105));
      joints['elbow'+side].rotation.set(point?-.14-.55*Math.sin(Math.PI*extend):greet?-.63:sit?-.69:fast?-1.04:-.14-Math.abs(swing)*.29,0,greet?-.64:0);
      joints['hand'+side].rotation.z=greet?.22*Math.sin(2*t):0;
    }
    // Place the supporting sole on the floor. A run has a short flight phase.
    if(walk) joints.pelvis.position.y+=height*((fast?.045*Math.abs(Math.sin(t)):0)-sole);
    mesh.updateMatrixWorld(true);
  }
  pose();
  return {mesh, pose, joints, dispose() { mesh.skeleton.dispose(); geom.dispose(); mesh.material.dispose(); }};
}

export const actions = ['idle','walk','run','sit','wave','cheer','reach'];
function period(action) { return ({walk:1.08,run:.72,wave:1.2,cheer:2,reach:2})[action]??3; }

// Sample the exact runtime joint transforms into portable glTF tracks.
export function animationClips(rig) {
  return actions.map(action=>{
    const duration=period(action), times=Array.from({length:49},(_,i)=>i*duration/48);
    const tracks=[];
    for(const bone of rig.mesh.skeleton.bones) {
      const q=[], p=[], s=[];
      for(const time of times) {
        rig.pose(action,time===duration?0:time);
        q.push(...bone.quaternion.toArray()); p.push(...bone.position.toArray()); s.push(...bone.scale.toArray());
      }
      tracks.push(new QuaternionKeyframeTrack(bone.name+'.quaternion',times,q));
      if(bone.name==='pelvis') tracks.push(new VectorKeyframeTrack(bone.name+'.position',times,p));
      if(['pelvis','head','lids'].includes(bone.name)) tracks.push(new VectorKeyframeTrack(bone.name+'.scale',times,s));
    }
    return new AnimationClip(action,duration,tracks);
  });
}
