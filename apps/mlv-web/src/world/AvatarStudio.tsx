import { Canvas } from '@react-three/fiber';
import { useLayoutEffect, useRef, useState } from 'react';
import CharacterAvatar, { type Look } from './CharacterAvatar';
import { choices, directions, labels, outfits, readOutfit, saveOutfit } from './avatarLook.mjs';
import { actions } from './avatarRig.mjs';
import './avatarStudio.css';

type Shelf = Array<{palette: string; ids:string[]} | null>;
export default function AvatarStudio({initial, wardrobe, reduced, close}: {
  initial: Look; wardrobe:Shelf; reduced: boolean; close: (look?: Look, slots?:Shelf) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft,setDraft] = useState(initial);
  const [slots,setSlots]=useState(wardrobe);
  const [message,setMessage]=useState('');
  const [yaw,setYaw] = useState(0);
  const [pose,setPose] = useState('idle');
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  },[]);
  return <dialog className="mlv-studio" ref={dialog} aria-labelledby="studio-title"
    onCancel={e=>{ e.preventDefault(); close(); }}>
    <header><h2 id="studio-title">My 3k avatar</h2><button onClick={()=>close()}>Cancel</button></header>
    <div className="mlv-studio-body">
      <div className="mlv-studio-view">
        <div className="mlv-studio-portrait" role="img" aria-label={Object.values(draft).join(', ')+', '+pose}>
          <Canvas onCreated={({camera})=>camera.lookAt(0,.94,0)} camera={{position:[0,1.02,3.54],fov:34}} dpr={[1,1.6]} gl={{antialias:true}}>
            <hemisphereLight args={['#fffaff','#cedfff',1.65]} />
            <directionalLight position={[-3,4,4]} intensity={2.15} />
            <directionalLight position={[3,2,-3]} intensity={2.7} color="#b0f0ff" />
            <group rotation={[0,yaw*Math.PI/180,0]}>
              <CharacterAvatar look={draft} action={pose} reduced={reduced} />
            </group>
            <mesh rotation={[-Math.PI/2,0,0]} position={[0,-.012,0]}>
              <circleGeometry args={[.53,48]}/><meshBasicMaterial color="#628a94" transparent opacity={.28}/>
            </mesh>
          </Canvas>
        </div>
        <div className="mlv-studio-row">
          <label>Turn<input type="range" min="-180" max="180" step="5" value={yaw} onChange={e=>setYaw(+e.target.value)}/></label>
          <label>Pose<select value={pose} onChange={e=>setPose(e.target.value)}>
            {actions.map(a=><option key={a}>{a}</option>)}
          </select></label>
        </div>
      </div>
      <div className="mlv-studio-controls">
        <h3>Quick looks</h3>
        <div className="mlv-studio-row">{Object.entries(directions).map(([name,look])=>
          <button key={name} onClick={()=>setDraft(look)}>{name}</button>)}</div>
        <h3>Dress for the day</h3>
        <div className="mlv-studio-row">{Object.entries(outfits).map(([name,look])=>
          <button key={name} onClick={()=>setDraft({...draft,...look})}>{name}</button>)}</div>
        <h3>My outfits</h3>
        <p>Keep three outfits in this tab. Loading one keeps your body, hair, glasses and hearing aids. Choose Wear this look to save changes.</p>
        {slots.map((entry,i)=>{
          const clothes=readOutfit(entry);
          const name='outfit '+(i+1);
          return <div className="mlv-studio-row" key={i}>
            <button disabled={!clothes} onClick={()=>clothes && setDraft({...draft,...clothes})}>
              {clothes?'Load '+name+' · '+clothes.jacket+' '+clothes.cut:'Empty '+name}
            </button>
            <button onClick={()=>{
              setSlots(slots.map((s,k)=>k===i?saveOutfit(draft):s));
              setMessage('Staged '+name+'. Choose Wear this look to save.');
            }}>{clothes?'Replace ':'Store '}{name}</button>
            {clothes && <button onClick={()=>{
              setSlots(slots.map((s,k)=>k===i?null:s));
              setMessage('Cleared '+name+' in this preview.');
            }}>Clear {name}</button>}
          </div>;
        })}
        <p role="status">{message}</p>
        {draft.hearing!=='None' && draft.accessory==='Headphones' && <p>Headphones rest on your collar to leave your hearing aids visible.</p>}
        <details>
          <summary>Get Dolled Up</summary>
          <div className="mlv-studio-fields">{Object.entries(choices).map(([name,values])=>
            <label key={name}>{labels[name as keyof typeof labels]}
              <select value={draft[name]} onChange={e=>setDraft({...draft,[name]:e.target.value})}>
                {values.map(v=><option key={v}>{v}</option>)}
              </select>
            </label>)}</div>
        </details>
        <p>Your look stays in this tab until sign-out. Other visitors cannot see it. These clothes and shoes are for MLV only.</p>
      </div>
    </div>
    <footer><button onClick={()=>{setDraft(initial);setSlots(wardrobe);setMessage('');}}>Undo changes</button><button className="apply" onClick={()=>close(draft,slots)}>Wear this look</button></footer>
  </dialog>;
}
