import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import CharacterAvatar, { type Look } from './CharacterAvatar';
import { resolveLocomotion, type AABB, type WalkSurface } from './CollisionWorld';
import { readGamepad } from './GamepadControls';
import { locomotionDelta, turnYaw } from './cameraRig.mjs';

type Props = {
  position: [number, number, number];
  facing: number;
  onChange: (pos: [number, number, number], facing: number) => void;
  collisions: AABB[];
  walkSurfaces?: WalkSurface[];
  moveInput: { x: number; y: number };
  lookInput: { x: number; y: number };
  pitch: number;
  onPitchChange: (pitch: number) => void;
  seated?: boolean;
  movementKeys: { readonly current: ReadonlySet<string> };
  inputSuspended: boolean;
  look: Look; reducedMotion: boolean; gesture: string;
};

export default function AvatarController({ position, facing, onChange, collisions, walkSurfaces = [], moveInput, lookInput, pitch, onPitchChange, seated, movementKeys, inputSuspended, look, reducedMotion, gesture }: Props) {
  const motion = useRef({ moving: false, running: false });
  const waitForNeutralPad = useRef(false);
  useFrame((_, dt) => {
    motion.current.moving = false;
    if (seated || inputSuspended || document.hidden || !document.hasFocus()) {
      waitForNeutralPad.current = true;
      return;
    }
    const input = readGamepad();
    if (!input || !(input.moveX || input.moveY || input.lookX || input.lookY)) waitForNeutralPad.current = false;
    const pad = waitForNeutralPad.current ? null : input;
    const keys = movementKeys.current;
    let mx = moveInput.x + (pad?.moveX || 0);
    let my = moveInput.y + (pad?.moveY || 0);
    if (keys.has('w') || keys.has('arrowup')) my -= 1;
    if (keys.has('s') || keys.has('arrowdown')) my += 1;
    if (keys.has('a') || keys.has('arrowleft')) mx -= 1;
    if (keys.has('d') || keys.has('arrowright')) mx += 1;
    const yaw = turnYaw(facing, lookInput.x + (pad?.lookX || 0), dt);
    const pitchDelta = (lookInput.y + (pad?.lookY || 0)) * dt * 1.2;
    if (pitchDelta !== 0) onPitchChange(Math.max(-0.35, Math.min(0.9, pitch + pitchDelta)));
    const speed = 3.2;
    const [dx, dz] = locomotionDelta(yaw, -my, mx, speed * dt);
    const next = resolveLocomotion([position[0], position[1], position[2]], dx, dz, collisions, walkSurfaces);
    // Use actual swept displacement. Running changes the gait only.
    motion.current.moving = Math.hypot(next[0]-position[0],next[2]-position[2]) > .0001;
    motion.current.running = keys.has('shift');
    if (dx !== 0 || dz !== 0 || yaw !== facing) onChange(next, yaw);
  });

  return (
    <group position={position} rotation={[0, facing, 0]}>
      <CharacterAvatar look={look} action={gesture} motion={motion} seated={seated} reduced={reducedMotion} />
    </group>
  );
}
