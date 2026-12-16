import { Canvas } from '@react-three/fiber';
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import AvatarStudio from './AvatarStudio';
import { rememberLook, restoreLook, restoreWardrobe } from './avatarLook.mjs';
import AccessibilityDirectNav from './AccessibilityDirectNav';
import AvatarController from './AvatarController';
import { AVATAR_COLLISION_RADIUS } from './CollisionWorld';
import { restoreGalleryPosition } from './galleryInteriors.mjs';
import { restoreGaryLearningPosition, restoreGhanaGalleryPosition } from './campusInteriors.mjs';
import { restoreHomePosition, visibleHomeInteractions } from './homeInteriors.mjs';
import { nextGamepadFrame, readGamepad } from './GamepadControls';
import type { PadAxes } from './GamepadControls';
import InteractionPrompt from './InteractionPrompt';
import { shouldAcceptActivation, trackWorldMovementKey, worldKeyboardAllowed } from './interactionFocus.mjs';
import MobileControls from './MobileControls';
import CampusFootprint from './CampusFootprint';
import SceneMinimap from './SceneMinimap';
import ThirdPersonCamera from './ThirdPersonCamera';
import TransitionManager from './TransitionManager';
import WorldGeometry from './WorldGeometry';
import { runInteraction } from './InteractionSystem';
import { nearestInteractable } from './ProximitySystem';
import { loadWorldState, saveWorldState } from './WorldState';
import { readReturnContext } from './ReturnContext';
import { entrySceneForWorld, sceneById } from './worldDefs';
import VicinityRoute from './VicinityRoute';
import {
  destinationForShortcut,
  pushDestinationHistory,
  readDestinationHistory,
  sceneHash,
  transitionDestination,
  writeDestinationHistory,
} from './vicinityDestinations.mjs';
import type { WorldDefinition, WorldEntry, WorldInteractable, WorldMode, WorldSceneId } from './types';

type HomePrivacy = {
  ok?: boolean;
  private_creations_visible?: boolean;
  visiting_other_home?: boolean;
  private_score?: string | null;
  wardrobe?: { item_id?: string | null; label?: string } | null;
};

type Props = {
  avatarOwner?: string;
  initialWorld?: WorldEntry;
  initialScene?: WorldSceneId | null;
  campusSlug?: string;
  onStatus?: (message: string) => void;
  onSceneChange?: (sceneId: WorldSceneId) => void;
  onSignOut?: () => void | Promise<void>;
  onPrivateFile?: (destination: string) => void;
  onPublicFile?: (destination: string) => void;
  onGallery?: (destination: string) => void;
  onNetworkTwin?: (destination: string) => void;
  homePrivacy?: HomePrivacy | null;
  modalOpen?: boolean;
  planningSlot?: ReactNode;
  /** Optional accepted-main exterior massing for an arrival scene. */
  massing?: ReactNode;
};

function initialDefinition(initialWorld: WorldEntry, initialScene: WorldSceneId | null | undefined, campusSlug?: string): WorldDefinition {
  return (initialScene ? sceneById(initialScene) : undefined)
    || entrySceneForWorld(initialWorld, campusSlug);
}

export default function WorldRuntime({
  avatarOwner,
  initialWorld = 'COMMONS',
  initialScene,
  campusSlug,
  onStatus,
  onSceneChange,
  onSignOut,
  onPrivateFile,
  onPublicFile,
  onGallery,
  onNetworkTwin,
  homePrivacy,
  modalOpen = false,
  planningSlot,
  massing,
}: Props) {
  const requestedDefinition = useMemo(
    () => initialDefinition(initialWorld, initialScene, campusSlug),
    [initialWorld, initialScene, campusSlug],
  );
  const [sceneId, setSceneId] = useState<WorldSceneId>(requestedDefinition.sceneId);
  const scene = sceneById(sceneId) || requestedDefinition;
  const privateCreationsVisible = homePrivacy?.private_creations_visible === true;
  const worldDef = useMemo(() => ({
    ...scene,
    interactables: visibleHomeInteractions(scene.sceneId, scene.interactables, privateCreationsVisible),
  }), [scene, privateCreationsVisible]);
  const [mode, setMode] = useState<WorldMode>('WORLD');
  const [pos, setPos] = useState<[number, number, number]>(worldDef.spawn);
  const [facing, setFacing] = useState(Math.PI);
  const [pitch, setPitch] = useState(0.46);
  const [move, setMove] = useState({ x: 0, y: 0 });
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [seated, setSeated] = useState(false);
  const [transition, setTransition] = useState(false);
  const [transitionLabel, setTransitionLabel] = useState('Entering…');
  const [reducedMotion, setReducedMotion] = useState(false);
  const [gamepadConnected, setGamepadConnected] = useState(false);
  const movementKeys = useRef(new Set<string>());
  const [wardrobe, setWardrobe] = useState(() => restoreWardrobe(avatarOwner));
  const [avatarLook, setAvatarLook] = useState(() => restoreLook(avatarOwner));
  const [editing, setEditing] = useState(false);
  const [gesture,setGesture] = useState('idle');
  const [lookNotice,setLookNotice] = useState('');
  const inputSuspended = transition || modalOpen || editing;
  useEffect(() => {
    if (gesture === 'idle') return;
    const timeout = window.setTimeout(()=>setGesture('idle'), gesture === 'reach' ? 700 : 2300);
    return () => window.clearTimeout(timeout);
  }, [gesture]);
  const suspendedRef = useRef(inputSuspended);
  suspendedRef.current = inputSuspended;
  const resetMotion = useCallback(() => {
    movementKeys.current.clear();
    setMove((axis) => axis.x || axis.y ? { x: 0, y: 0 } : axis);
    setLook((axis) => axis.x || axis.y ? { x: 0, y: 0 } : axis);
  }, []);

  useLayoutEffect(resetMotion, [resetMotion, mode, sceneId, requestedDefinition, inputSuspended, seated]);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const sceneRef = useRef(sceneId);
  const posRef = useRef(pos);
  const facingRef = useRef(facing);
  const hydratedRef = useRef(false);
  const transitionTimer = useRef(0);
  const activationStamp = useRef<{ id: string; at: number } | null>(null);
  posRef.current = pos;
  facingRef.current = facing;

  useEffect(() => {
    const target = requestedDefinition;
    const restorePosition = (position: [number, number, number]) => {
      const homeOrGallery = restoreHomePosition(
        target, restoreGalleryPosition(target, position, AVATAR_COLLISION_RADIUS), AVATAR_COLLISION_RADIUS,
      );
      const campus = restoreGaryLearningPosition(target, homeOrGallery, AVATAR_COLLISION_RADIUS);
      return restoreGhanaGalleryPosition(target, campus, AVATAR_COLLISION_RADIUS);
    };
    const fromScene = sceneRef.current;
    const saved = loadWorldState(target.id);
    const returnContext = readReturnContext();
    if (fromScene !== target.sceneId) {
      const decision = transitionDestination(readDestinationHistory(), {
        fromSceneId: fromScene,
        toSceneId: target.sceneId,
        fromPosition: posRef.current,
        fromFacing: facingRef.current,
        fromHash: window.location.hash,
        toHash: sceneHash(target.sceneId, window.location.hash),
      });
      writeDestinationHistory(decision.stack);
      sceneRef.current = target.sceneId;
      setSceneId(target.sceneId);
      setSeated(false);
      setMove({ x: 0, y: 0 });
      setLook({ x: 0, y: 0 });
      if (returnContext && returnContext.world === target.id && returnContext.zone === target.sceneId) {
        setPos(restorePosition(returnContext.avatarPosition));
        setFacing(returnContext.avatarFacing);
        onStatus?.(`Restored ${target.title} at ${returnContext.anchor}.`);
      } else if (decision.returning && decision.arrivalPosition) {
        setPos(restorePosition(decision.arrivalPosition));
        setFacing(decision.arrivalFacing ?? Math.PI);
        onStatus?.(`Returned to ${target.title}.`);
      } else {
        setPos(target.spawn);
        setFacing(Math.PI);
        onStatus?.(`Entered ${target.title}.`);
      }
      return;
    }
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
    setReducedMotion(saved.reducedMotion || prefersReducedMotion);
    if (returnContext && returnContext.world === target.id && returnContext.zone === target.sceneId) {
      setMode(saved.mode);
      setPos(restorePosition(returnContext.avatarPosition));
      setFacing(returnContext.avatarFacing);
      setSeated(false);
      onStatus?.(`Restored ${target.title} at ${returnContext.anchor}.`);
    } else if (saved.world === target.id && saved.zone === target.sceneId) {
      setMode(saved.mode);
      setPos(restorePosition(saved.avatarPosition));
      setFacing(saved.avatarFacing);
      setSeated(saved.seated);
      onStatus?.(`Restored saved position in ${target.title}.`);
    } else {
      setPos(target.spawn);
      setFacing(Math.PI);
      setSeated(false);
    }
    const history = readDestinationHistory();
    if (!history.length || history[history.length - 1].sceneId !== target.sceneId) {
      writeDestinationHistory(pushDestinationHistory(history, {
        sceneId: target.sceneId,
        hash: sceneHash(target.sceneId, window.location.hash),
      }));
    }
  }, [requestedDefinition, onStatus]);

  useEffect(() => () => window.clearTimeout(transitionTimer.current), []);

  useEffect(() => {
    saveWorldState({
      mode,
      world: worldDef.id,
      zone: worldDef.sceneId,
      avatarPosition: pos,
      avatarFacing: facing,
      seated,
      screenPower: false,
      returnContext: readReturnContext(),
      reducedMotion,
    });
  }, [mode, worldDef.id, worldDef.sceneId, pos, facing, seated, reducedMotion]);

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [sceneId]);

  const near = nearestInteractable(pos, worldDef.interactables);

  const navigateToScene = useCallback((targetSceneId: string) => {
    const target = sceneById(targetSceneId);
    if (!target) {
      onStatus?.(`Navigation blocked: unknown scene ${targetSceneId}.`);
      return;
    }
    if (target.sceneId === sceneRef.current) return;
    window.clearTimeout(transitionTimer.current);
    setTransitionLabel(`Entering ${target.title}`);
    setTransition(true);
    const complete = () => {
      onSceneChange?.(target.sceneId);
      setTransition(false);
    };
    if (reducedMotion) complete();
    else transitionTimer.current = window.setTimeout(complete, 280);
  }, [onSceneChange, onStatus, reducedMotion]);

  const activate = useCallback((item: WorldInteractable) => {
    if (item.targetScene) {
      const decision = shouldAcceptActivation(activationStamp.current, item.id, Date.now());
      activationStamp.current = decision.stamp;
      if (!decision.accept) return;
    }
    const returnContext = {
      world: worldDef.id,
      zone: worldDef.sceneId,
      anchor: item.worldReturnAnchor,
      avatarPosition: pos,
      avatarFacing: facing,
      session: `mlv-${Date.now()}`,
    };
    if (!item.targetScene && !seated) setGesture('reach');
    runInteraction(item, returnContext, {
      onNavigate: navigateToScene,
      onSeat: () => {
        setSeated((value) => !value);
        onStatus?.(seated ? 'Stood up.' : `Seated at ${item.label}.`);
      },
      onDoor: () => onStatus?.(`${item.label} has no configured destination.`),
      onRoom: (destination) => onStatus?.(`Room target ${destination} is not part of the authoritative graph.`),
      onPrivateFile: (destination) => {
        onPrivateFile?.(destination);
        onStatus?.('Opened the owner-private workspace. Nothing was published.');
      },
      onPublicFile: (destination) => {
        onPublicFile?.(destination);
        onStatus?.('Opened explicitly published public content only.');
      },
      onGallery: (destination) => {
        onGallery?.(destination);
        onStatus?.('Opened the source-backed gallery surface.');
      },
      onNetworkTwin: (destination) => {
        if (onNetworkTwin) onNetworkTwin(destination);
        else if (destination.startsWith('#')) window.location.hash = destination;
      },
      onLogoff: onSignOut,
      onStatus,
    });
  }, [worldDef.id, worldDef.sceneId, pos, facing, navigateToScene, onStatus, seated, onPrivateFile, onPublicFile, onGallery, onNetworkTwin, onSignOut]);

  const nearRef = useRef(near);
  const activateRef = useRef(activate);
  const previousPad = useRef<PadAxes | null>(null);
  nearRef.current = near;
  activateRef.current = activate;

  useEffect(() => {
    const clearKeys = () => movementKeys.current.clear();
    const onKeyUp = (event: KeyboardEvent) => movementKeys.current.delete(event.key.toLowerCase());
    const onKey = (event: KeyboardEvent) => {
      if (suspendedRef.current || !worldKeyboardAllowed(event, document)) {
        clearKeys();
        return;
      }
      if (event.key === 'Shift') movementKeys.current.add('shift');
      if (trackWorldMovementKey(movementKeys.current, event)) {
        event.preventDefault();
        return;
      }
      if (event.repeat) return;
      const target = event.target instanceof Element ? event.target : null;
      const interactiveElement = Boolean(target?.closest('button, a[href], [role="button"]'));
      const destination = destinationForShortcut(event.key);
      if (destination && !interactiveElement) {
        event.preventDefault();
        navigateToScene(destination.entryScene);
        return;
      }
      if ((event.key.toLowerCase() === 'e' || (event.key === 'Enter' && !interactiveElement)) && nearRef.current) {
        event.preventDefault();
        activateRef.current(nearRef.current);
      }
      if (event.key === 'Escape') {
        setSeated(false);
        resetMotion();
      }
    };
    const onVisibility = () => { if (document.hidden) resetMotion(); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', resetMotion);
    window.addEventListener('hashchange', resetMotion);
    window.addEventListener('popstate', resetMotion);
    document.addEventListener('focusin', clearKeys);
    document.addEventListener('compositionstart', clearKeys);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', resetMotion);
      window.removeEventListener('hashchange', resetMotion);
      window.removeEventListener('popstate', resetMotion);
      document.removeEventListener('focusin', clearKeys);
      document.removeEventListener('compositionstart', clearKeys);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [navigateToScene, resetMotion]);

  useEffect(() => {
    let frame = 0;
    let alive = true;
    const poll = () => {
      if (!alive) return;
      const step = nextGamepadFrame(previousPad.current, readGamepad());
      previousPad.current = step.nextPrevious;
      setGamepadConnected((connected) => (connected === step.connected ? connected : step.connected));
      const academicOpen = window.location.hash.includes('/mlv/academic/');
      const inputAvailable = !suspendedRef.current && document.hasFocus() && !document.hidden;
      if (inputAvailable && step.edges.interactPressed && nearRef.current && !academicOpen) {
        activateRef.current(nearRef.current);
      }
      if (inputAvailable && step.edges.backPressed) {
        setSeated(false);
        setMove({ x: 0, y: 0 });
        setLook({ x: 0, y: 0 });
        setMode((value) => (value === 'LIST' ? 'WORLD' : value));
      }
      if (inputAvailable && step.edges.menuPressed) setMode((value) => (value === 'LIST' ? 'WORLD' : 'LIST'));
      frame = window.requestAnimationFrame(poll);
    };
    frame = window.requestAnimationFrame(poll);
    return () => {
      alive = false;
      window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <section
      aria-label={`${worldDef.title} world runtime`}
      data-world-runtime="authoritative"
      data-scene-id={worldDef.sceneId}
      data-avatar-x={pos[0].toFixed(2)}
      data-avatar-y={pos[1].toFixed(2)}
      data-avatar-z={pos[2].toFixed(2)}
      data-avatar-facing={facing.toFixed(3)}
      data-proximity={near?.id || ''}
      data-proximity-capability={near?.capability || ''}
      data-gamepad-connected={gamepadConnected ? 'true' : 'false'}
      style={{ position: 'relative' }}
    >
      <h2 ref={headingRef} tabIndex={-1} className="mlv-world-heading">{worldDef.title}</h2>
      <p className="mlv-kicker">{worldDef.identity}</p>
      <VicinityRoute
        sceneId={worldDef.sceneId}
        campusSlug={worldDef.campusSlug}
        homePrivacy={homePrivacy}
        onNavigate={navigateToScene}
      />
      <div className="mlv-toolbar" role="toolbar" aria-label="World mode and motion settings">
        <button type="button" className="mlv-chip" aria-pressed={mode === 'WORLD'} onClick={() => setMode('WORLD')}>WORLD</button>
        <button type="button" className="mlv-chip" aria-pressed={mode === 'MAP'} onClick={() => setMode('MAP')}>MAP</button>
        <button type="button" className="mlv-chip" aria-pressed={mode === 'LIST'} onClick={() => setMode('LIST')}>LIST</button>
        <button type="button" className="mlv-chip" aria-pressed={reducedMotion} onClick={() => setReducedMotion((value) => !value)}>
          Reduced motion {reducedMotion ? 'on' : 'off'}
        </button>
        <button type="button" className="mlv-chip" onClick={()=>setEditing(true)}>My avatar</button>
        {mode==='WORLD' && !seated && <>
          <button type="button" className="mlv-chip" onClick={()=>setGesture('wave')}>Wave</button>
          <button type="button" className="mlv-chip" onClick={()=>setGesture('cheer')}>Cheer</button>
        </>}
        <span className="mlv-kicker">Scene: {worldDef.sceneId}</span>
      </div>

      {editing && <AvatarStudio initial={avatarLook} wardrobe={wardrobe} reduced={reducedMotion} close={(next,slots)=>{
        if(next) {
          setAvatarLook(next);
          if (slots) setWardrobe(slots);
          setLookNotice(rememberLook(avatarOwner,next,undefined,slots) ? 'Look saved in this tab.' : 'Storage unavailable. Look applied in memory only.');
        }
        setEditing(false);
      }} />}
      <span role="status">{lookNotice}</span>
      {mode === 'LIST' && <AccessibilityDirectNav items={worldDef.interactables} onSelect={activate} />}

      {mode === 'MAP' && (
        <div className="mlv-campus-map mlv-world-map" aria-label={`${worldDef.title} route map`}>
          {!massing && <SceneMinimap def={worldDef} position={pos} facing={facing} variant="plan" />}
          {planningSlot || (
            <>
              <h3>Routes from {worldDef.title}</h3>
              <ul>
                {worldDef.portals.map((portal) => <li key={portal.id}>{portal.label}</li>)}
              </ul>
            </>
          )}
        </div>
      )}

      {mode === 'WORLD' && (
        <div
          className="mlv-world-canvas"
          aria-label={`${worldDef.title} interactive 3D scene. Use W A S D or arrow keys to move, E or Enter to interact, and Escape to go back.`}
          tabIndex={0}
          style={{ height: 'min(70vh, 640px)', borderRadius: 12, overflow: 'hidden', position: 'relative' }}
        >
          <Canvas frameloop={editing ? 'never' : 'always'} camera={{ position: [0, 3, 8], fov: 55 }} style={{ width: '100%', height: '100%' }}>
            <ambientLight intensity={0.58} />
            <hemisphereLight args={['#dbeafe', '#292524', 0.42]} />
            <directionalLight position={[8, 14, 6]} intensity={1.05} />
            <Suspense fallback={null}>
              {massing || <WorldGeometry props={worldDef.props} />}
              <AvatarController look={avatarLook} gesture={gesture} reducedMotion={reducedMotion}
                position={pos}
                facing={facing}
                onChange={(nextPosition, nextFacing) => { setPos(nextPosition); setFacing(nextFacing); }}
                collisions={worldDef.collisions}
                walkSurfaces={worldDef.walkSurfaces}
                moveInput={move}
                lookInput={look}
                pitch={pitch}
                onPitchChange={setPitch}
                seated={seated}
                movementKeys={movementKeys}
                inputSuspended={inputSuspended}
              />
              <ThirdPersonCamera target={pos} yaw={facing} pitch={pitch} distance={6.4} collisions={worldDef.collisions} reducedMotion={reducedMotion} />
            </Suspense>
          </Canvas>
          {!massing && <SceneMinimap def={worldDef} position={pos} facing={facing} variant="inset" />}
          {massing && worldDef.campusSlug && <CampusFootprint slug={worldDef.campusSlug} position={pos} />}
          <MobileControls
            onMove={(x, y) => { if (!inputSuspended) setMove({ x, y }); }}
            onLook={(x, y) => { if (!inputSuspended) setLook({ x, y }); }}
            onInteract={() => { if (near && !inputSuspended) activate(near); }}
            onBack={() => {
              setSeated(false);
              setMove({ x: 0, y: 0 });
              setLook({ x: 0, y: 0 });
            }}
          />
          <InteractionPrompt
            visible={Boolean(near)}
            verb={near?.verb || ''}
            label={near?.label || ''}
            targetId={near?.id}
            gamepadConnected={gamepadConnected}
            onActivate={near ? () => activate(near) : undefined}
          />
          <TransitionManager active={transition} label={transitionLabel} />
        </div>
      )}
      <p className="mlv-kicker">
        Authored V1 scene · keyboard, pointer, touch, gamepad, and direct-list actions share one interaction path.
        {' '}Truth: {worldDef.truth.note}
      </p>
      <details>
        <summary>Scene provenance and controls</summary>
        <p>{worldDef.provenance.join(' · ')}</p>
        <p>Move: hold Shift while walking for a running gait at the same speed. W/A/S/D, arrows, left stick, or touch. Look: right stick or touch. Interact: E, Enter, pointer, A/cross, or INTERACT. The destination prompt stays in reach and does not take focus on approach. Menu: Start opens or closes the direct list. Back: Escape, B/circle, or BACK.</p>
      </details>
    </section>
  );
}
