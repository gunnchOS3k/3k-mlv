import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { createAvatar } from './avatarRig.mjs';

export type Look = Record<string, string>;
export type Motion = { current: { moving: boolean; running: boolean } };

export default function CharacterAvatar({look, action='idle', reduced=false, motion, seated=false}: {
  look: Look; action?: string; reduced?: boolean; motion?: Motion; seated?: boolean;
}) {
  const rig = useMemo(() => createAvatar(look), [look]);
  const elapsed = useRef(0);
  useEffect(() => () => rig.dispose(), [rig]);
  useFrame((_, dt) => {
    const anim = seated ? 'sit' : motion?.current.moving ? (motion.current.running ? 'run' : 'walk') : action;
    elapsed.current += Math.min(dt, .08);
    rig.pose(anim, reduced ? 0 : elapsed.current, reduced);
  });
  return <primitive object={rig.mesh} dispose={null} />;
}
