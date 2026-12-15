import { Text } from '@react-three/drei';
import { EntryDoor, ExhibitFrame, FacadeCourses, Pendant, PlantCluster, WindowBay, motifForId } from './facades';
import type { ModulePlacement, Vec3 } from './types';

const MAT = {
  steel: '#6b7280',
  masonry: '#8b6f5c',
  warmBrick: '#a16207',
  shade: '#d6d3d1',
  timber: '#92400e',
  water: '#0e7490',
  landscape: '#3f6212',
  plaza: '#a8a29e',
  canopy: '#fbbf24',
  glass: '#93c5fd',
  polar: '#e2e8f0',
  module: '#d6c7a1',
  asphalt: '#44403c',
  rail: '#57534e',
};

function BoxMesh({
  args,
  position,
  color,
  rotationY = 0,
}: {
  args: Vec3;
  position?: Vec3;
  color: string;
  rotationY?: number;
}) {
  return (
    <mesh position={position || [0, 0, 0]} rotation={[0, rotationY, 0]} castShadow={false} receiveShadow={false}>
      <boxGeometry args={args} />
      <meshStandardMaterial color={color} roughness={0.85} metalness={0.05} />
    </mesh>
  );
}

/** Flat site plate — not a room placeholder. */
export function TerrainPlate({ size, color }: { size: Vec3; color: string }) {
  return (
    <mesh position={[0, -0.02, 0]} receiveShadow={false}>
      <boxGeometry args={[size[0], 0.06, size[2]]} />
      <meshStandardMaterial color={color} roughness={1} />
    </mesh>
  );
}

export function StreetEdge({ position, size, rotationY = 0 }: { position: Vec3; size: Vec3; rotationY?: number }) {
  return <BoxMesh args={[size[0], 0.08, size[2]]} position={[position[0], 0.04, position[2]]} color={MAT.asphalt} rotationY={rotationY} />;
}

export function TransitEdge({ position, size }: { position: Vec3; size: Vec3 }) {
  return (
    <group position={position}>
      <BoxMesh args={[size[0], 0.06, size[2]]} position={[0, 0.03, 0]} color={MAT.rail} />
      <BoxMesh args={[size[0] * 0.9, 0.12, 0.08]} position={[0, 0.12, -size[2] * 0.2]} color="#78716c" />
      <BoxMesh args={[size[0] * 0.9, 0.12, 0.08]} position={[0, 0.12, size[2] * 0.2]} color="#78716c" />
    </group>
  );
}

export function WaterEdge({ position, size }: { position: Vec3; size: Vec3 }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[size[0], size[2]]} />
        <meshStandardMaterial color={MAT.water} roughness={0.35} metalness={0.2} transparent opacity={0.85} />
      </mesh>
      <BoxMesh args={[size[0], 0.15, 0.35]} position={[0, 0.1, size[2] * 0.45]} color="#78716c" />
    </group>
  );
}

export function LandscapeZone({ position, size, color }: { position: Vec3; size: Vec3; color?: string }) {
  return (
    <group position={position}>
      <BoxMesh args={[size[0], 0.08, size[2]]} position={[0, 0.04, 0]} color={color || '#3f4a32'} />
      <PlantCluster position={[0, 0.08, 0]} spread={Math.min(size[0], size[2]) * 0.35} />
    </group>
  );
}

export function PublicPlaza({ position, size }: { position: Vec3; size: Vec3 }) {
  return (
    <group position={position}>
      <BoxMesh args={[size[0], 0.1, size[2]]} position={[0, 0.05, 0]} color={MAT.plaza} />
      {[-0.33, 0, 0.33].map((t) => (
        <BoxMesh key={t} args={[0.04, 0.12, size[2] * 0.92]} position={[t * size[0], 0.08, 0]} color="#78716c" />
      ))}
      <PlantCluster position={[-size[0] * 0.32, 0.1, -size[2] * 0.2]} spread={0.8} />
    </group>
  );
}

export function Courtyard({ position, size, color }: { position: Vec3; size: Vec3; color?: string }) {
  return (
    <group position={position}>
      <BoxMesh args={[size[0], 0.08, size[2]]} position={[0, 0.04, 0]} color={color || '#c4a574'} />
      <PlantCluster position={[0, 0.08, 0]} spread={Math.min(size[0], size[2]) * 0.28} />
      <BoxMesh args={[size[0] * 0.55, 0.08, 0.35]} position={[0, 0.1, 0]} color="#a8a29e" />
    </group>
  );
}

export function CoveredWalk({ position, size, rotationY = 0 }: { position: Vec3; size: Vec3; rotationY?: number }) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <BoxMesh args={[size[0], 0.08, size[2]]} position={[0, size[1], 0]} color={MAT.shade} />
      <BoxMesh args={[0.12, size[1], 0.12]} position={[-size[0] * 0.45, size[1] * 0.5, -size[2] * 0.4]} color="#78716c" />
      <BoxMesh args={[0.12, size[1], 0.12]} position={[size[0] * 0.45, size[1] * 0.5, -size[2] * 0.4]} color="#78716c" />
      <BoxMesh args={[0.12, size[1], 0.12]} position={[-size[0] * 0.45, size[1] * 0.5, size[2] * 0.4]} color="#78716c" />
      <BoxMesh args={[0.12, size[1], 0.12]} position={[size[0] * 0.45, size[1] * 0.5, size[2] * 0.4]} color="#78716c" />
    </group>
  );
}

export function Arcade({ position, size }: { position: Vec3; size: Vec3 }) {
  return (
    <group position={position}>
      <BoxMesh args={[size[0], size[1] * 0.2, size[2]]} position={[0, size[1] * 0.9, 0]} color={MAT.masonry} />
      {[-0.4, -0.15, 0.15, 0.4].map((t, i) => (
        <BoxMesh key={i} args={[0.18, size[1] * 0.8, 0.18]} position={[t * size[0], size[1] * 0.4, 0]} color={MAT.masonry} />
      ))}
    </group>
  );
}

export function RaisedWalkway({ position, size, rotationY = 0 }: { position: Vec3; size: Vec3; rotationY?: number }) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <BoxMesh args={[size[0], 0.12, size[2]]} position={[0, size[1], 0]} color="#a8a29e" />
      <BoxMesh args={[0.15, size[1], 0.15]} position={[-size[0] * 0.4, size[1] * 0.5, 0]} color="#78716c" />
      <BoxMesh args={[0.15, size[1], 0.15]} position={[size[0] * 0.4, size[1] * 0.5, 0]} color="#78716c" />
    </group>
  );
}

/** Long-span shed with optional sawtooth roof language. */
export function WorkshopShed({
  position,
  size,
  color,
  sawtooth = true,
}: {
  position: Vec3;
  size: Vec3;
  color?: string;
  sawtooth?: boolean;
}) {
  const c = color || MAT.steel;
  return (
    <group position={position}>
      <BoxMesh args={[size[0], size[1] * 0.62, size[2]]} position={[0, size[1] * 0.31, 0]} color={c} />
      <FacadeCourses width={size[0] * 0.9} height={size[1] * 0.5} position={[0, size[1] * 0.32, size[2] * 0.51]} rhythm="rib" />
      <EntryDoor width={Math.min(0.9, size[0] * 0.12)} height={size[1] * 0.28} position={[size[0] * 0.28, size[1] * 0.16, size[2] * 0.52]} />
      <BoxMesh args={[size[0] * 0.42, size[1] * 0.34, 0.08]} position={[-size[0] * 0.12, size[1] * 0.2, size[2] * 0.5]} color="#1e293b" />
      {[-0.18, -0.06, 0.06].map((t) => (
        <BoxMesh key={t} args={[0.04, size[1] * 0.3, 0.04]} position={[(t - 0.12) * size[0], size[1] * 0.2, size[2] * 0.55]} color="#fbbf24" />
      ))}
      <WindowBay width={size[0] * 0.7} height={0.16} position={[0, size[1] * 0.58, size[2] * 0.5]} glass="#e2e8f0" />
      {sawtooth
        ? [-0.3, 0, 0.3].map((t, i) => (
            <mesh key={i} position={[t * size[0], size[1] * 0.85, 0]} rotation={[0, 0, 0.35]}>
              <boxGeometry args={[size[0] * 0.28, 0.18, size[2] * 0.95]} />
              <meshStandardMaterial color="#94a3b8" roughness={0.7} />
            </mesh>
          ))
        : (
          <BoxMesh args={[size[0] * 1.02, 0.2, size[2] * 1.02]} position={[0, size[1] * 0.72, 0]} color="#64748b" />
        )}
    </group>
  );
}

export function LearningHall({ position, size, color, language }: { position: Vec3; size: Vec3; color?: string; language?: string }) {
  const body = color || MAT.warmBrick;
  const h = size[1];
  if (language === 'pavilion') {
    return (
      <group position={position}>
        <BoxMesh args={[size[0], h * 0.42, size[2]]} position={[0, h * 0.21, 0]} color={body} />
        <BoxMesh args={[size[0] * 1.28, 0.1, size[2] * 1.4]} position={[0, h * 0.52, 0]} color="#78716c" />
        <BoxMesh args={[0.14, h * 0.55, 0.14]} position={[-size[0] * 0.42, h * 0.28, -size[2] * 0.42]} color={MAT.timber} />
        <BoxMesh args={[0.14, h * 0.55, 0.14]} position={[size[0] * 0.42, h * 0.28, size[2] * 0.42]} color={MAT.timber} />
        <BoxMesh args={[0.14, h * 0.55, 0.14]} position={[-size[0] * 0.42, h * 0.28, size[2] * 0.42]} color={MAT.timber} />
        <BoxMesh args={[0.14, h * 0.55, 0.14]} position={[size[0] * 0.42, h * 0.28, -size[2] * 0.42]} color={MAT.timber} />
        <FacadeCourses width={size[0] * 0.7} height={h * 0.28} position={[0, h * 0.28, size[2] * 0.51]} rhythm="timber" />
        <EntryDoor width={0.7} height={h * 0.4} position={[0, h * 0.2, size[2] * 0.22]} />
        {[-0.35, 0, 0.35].map((t) => (
          <BoxMesh key={t} args={[size[0] * 0.22, 0.06, size[2] * 0.55]} position={[t * size[0], h * 0.58, 0]} color="#92400e" />
        ))}
        <Pendant position={[0, h * 0.62, 0]} />
      </group>
    );
  }
  if (language === 'stilted') {
    return (
      <group position={position}>
        <BoxMesh args={[0.18, h * 0.48, 0.18]} position={[-size[0] * 0.38, h * 0.22, -size[2] * 0.32]} color="#78716c" />
        <BoxMesh args={[0.18, h * 0.48, 0.18]} position={[size[0] * 0.38, h * 0.22, size[2] * 0.32]} color="#78716c" />
        <BoxMesh args={[0.18, h * 0.48, 0.18]} position={[-size[0] * 0.38, h * 0.22, size[2] * 0.32]} color="#78716c" />
        <BoxMesh args={[0.18, h * 0.48, 0.18]} position={[size[0] * 0.38, h * 0.22, -size[2] * 0.32]} color="#78716c" />
        <BoxMesh args={[size[0], h * 0.46, size[2]]} position={[0, h * 0.7, 0]} color={body} />
        <BoxMesh args={[size[0] * 1.12, 0.12, size[2] * 1.2]} position={[0, h * 0.98, 0]} color="#57534e" />
        <mesh position={[0, h * 1.12, 0]} rotation={[0.42, 0, 0]}>
          <boxGeometry args={[size[0] * 1.16, 0.08, size[2] * 0.72]} />
          <meshStandardMaterial color="#155e75" roughness={0.7} />
        </mesh>
        <FacadeCourses width={size[0] * 0.8} height={h * 0.28} position={[0, h * 0.72, size[2] * 0.52]} rhythm="timber" />
        <WindowBay width={size[0] * 0.28} height={h * 0.16} position={[-size[0] * 0.22, h * 0.72, size[2] * 0.54]} />
        <WindowBay width={size[0] * 0.28} height={h * 0.16} position={[size[0] * 0.22, h * 0.72, size[2] * 0.54]} />
        <BoxMesh args={[size[0] * 0.92, 0.08, 0.05]} position={[0, h * 0.5, size[2] * 0.56]} color="#e7e5e4" />
        <BoxMesh args={[0.05, 0.28, size[2] * 0.9]} position={[-size[0] * 0.48, h * 0.62, 0]} color="#e7e5e4" />
        <BoxMesh args={[0.05, 0.28, size[2] * 0.9]} position={[size[0] * 0.48, h * 0.62, 0]} color="#e7e5e4" />
      </group>
    );
  }
  if (language === 'brick-grid') {
    return (
      <group position={position}>
        <BoxMesh args={size} position={[0, h * 0.5, 0]} color={body} />
        {[-0.34, 0, 0.34].map((t, i) => (
          <BoxMesh key={i} args={[0.14, h * 0.92, size[2] * 1.02]} position={[t * size[0], h * 0.46, 0]} color="#44403c" />
        ))}
        <BoxMesh args={[size[0] * 1.04, 0.16, size[2] * 1.04]} position={[0, h + 0.05, 0]} color="#292524" />
        <FacadeCourses width={size[0] * 0.84} height={h * 0.7} position={[0, h * 0.48, size[2] * 0.51]} rhythm="masonry" />
        <WindowBay width={size[0] * 0.16} height={h * 0.18} position={[-size[0] * 0.18, h * 0.72, size[2] * 0.53]} />
        <WindowBay width={size[0] * 0.16} height={h * 0.18} position={[size[0] * 0.18, h * 0.72, size[2] * 0.53]} />
        <WindowBay width={size[0] * 0.16} height={h * 0.22} position={[-size[0] * 0.18, h * 0.42, size[2] * 0.53]} />
        <WindowBay width={size[0] * 0.16} height={h * 0.22} position={[size[0] * 0.18, h * 0.42, size[2] * 0.53]} />
        <EntryDoor width={size[0] * 0.22} height={h * 0.32} position={[0, h * 0.18, size[2] * 0.53]} />
      </group>
    );
  }
  return (
    <group position={position}>
      <BoxMesh args={[size[0], h * 0.78, size[2]]} position={[0, h * 0.39, 0]} color={body} />
      {[-1, 1].map((sx) => [-1, 1].map((sz) => (
        <BoxMesh key={`${sx}${sz}`} args={[0.22, h * 0.82, 0.22]} position={[sx * size[0] * 0.48, h * 0.41, sz * size[2] * 0.48]} color="#44403c" />
      )))}
      <FacadeCourses width={size[0] * 0.86} height={h * 0.55} position={[0, h * 0.4, size[2] * 0.51]} rhythm="masonry" />
      <BoxMesh args={[size[0] * 1.06, 0.12, size[2] * 1.08]} position={[0, h * 0.84, 0]} color="#44403c" />
      <BoxMesh args={[size[0] * 0.55, 0.22, size[2] * 0.55]} position={[0, h * 1.02, 0]} color="#57534e" />
      <WindowBay width={size[0] * 0.42} height={h * 0.1} position={[0, h * 1.02, size[2] * 0.3]} glass="#dbeafe" />
      <BoxMesh args={[size[0] * 0.28, 0.08, size[2] * 0.38]} position={[0, h * 0.48, size[2] * 0.66]} color="#44403c" />
      <BoxMesh args={[0.1, h * 0.48, 0.1]} position={[-size[0] * 0.12, h * 0.24, size[2] * 0.78]} color="#57534e" />
      <BoxMesh args={[0.1, h * 0.48, 0.1]} position={[size[0] * 0.12, h * 0.24, size[2] * 0.78]} color="#57534e" />
      <WindowBay width={size[0] * 0.7} height={h * 0.08} position={[0, h * 0.7, size[2] * 0.52]} glass="#dbeafe" />
      <WindowBay width={size[0] * 0.14} height={h * 0.18} position={[-size[0] * 0.32, h * 0.4, size[2] * 0.53]} />
      <WindowBay width={size[0] * 0.14} height={h * 0.18} position={[size[0] * 0.32, h * 0.4, size[2] * 0.53]} />
      <WindowBay width={size[0] * 0.14} height={h * 0.18} position={[-size[0] * 0.16, h * 0.4, size[2] * 0.53]} />
      <WindowBay width={size[0] * 0.14} height={h * 0.18} position={[size[0] * 0.16, h * 0.4, size[2] * 0.53]} />
      <EntryDoor width={size[0] * 0.1} height={Math.min(h * 0.28, 2.1)} position={[0, h * 0.16, size[2] * 0.53]} />
      <Pendant position={[0, h * 0.7, 0]} />
    </group>
  );
}

export function LabBlock({ position, size, color, accent }: { position: Vec3; size: Vec3; color?: string; accent?: string }) {
  const glass = accent || MAT.glass;
  return (
    <group position={position}>
      <BoxMesh args={[size[0], size[1] * 0.86, size[2]]} position={[0, size[1] * 0.43, 0]} color={color || MAT.steel} />
      <FacadeCourses width={size[0] * 0.88} height={size[1] * 0.6} position={[0, size[1] * 0.46, size[2] * 0.51]} rhythm="rib" />
      <BoxMesh args={[size[0] * 1.04, 0.1, size[2] * 1.04]} position={[0, size[1] * 0.9, 0]} color="#334155" />
      {[-0.28, 0.28].map((t) => (
        <WindowBay key={t} width={size[0] * 0.22} height={size[1] * 0.28} position={[t * size[0], size[1] * 0.55, size[2] * 0.52]} glass={glass} />
      ))}
      <EntryDoor width={size[0] * 0.2} height={size[1] * 0.4} position={[0, size[1] * 0.22, size[2] * 0.52]} />
      <Pendant position={[0, size[1] * 0.78, 0]} />
    </group>
  );
}

export function CommunityHall({ position, size, color, language }: { position: Vec3; size: Vec3; color?: string; language?: string }) {
  const body = color || '#b45309';
  if (language === 'showcase-shed') {
    return (
      <group position={position}>
        <BoxMesh args={[size[0], size[1] * 0.72, size[2]]} position={[0, size[1] * 0.36, 0]} color={body} />
        <BoxMesh args={[size[0] * 1.08, 0.16, size[2] * 0.45]} position={[0, size[1] * 0.82, size[2] * 0.15]} color="#64748b" rotationY={0} />
        <WindowBay width={size[0] * 0.55} height={size[1] * 0.22} position={[0, size[1] * 0.42, size[2] * 0.52]} />
        <EntryDoor width={size[0] * 0.18} height={size[1] * 0.28} position={[0, size[1] * 0.16, size[2] * 0.52]} />
      </group>
    );
  }
  return (
    <group position={position}>
      <BoxMesh args={[size[0], size[1] * 0.72, size[2]]} position={[0, size[1] * 0.36, 0]} color={body} />
      <BoxMesh args={[size[0] * 1.08, 0.12, size[2] * 1.12]} position={[0, size[1] * 0.78, 0]} color="#92400e" />
      <WindowBay width={size[0] * 0.22} height={size[1] * 0.22} position={[-size[0] * 0.24, size[1] * 0.42, size[2] * 0.52]} />
      <WindowBay width={size[0] * 0.22} height={size[1] * 0.22} position={[size[0] * 0.24, size[1] * 0.42, size[2] * 0.52]} />
      <EntryDoor width={size[0] * 0.2} height={size[1] * 0.34} position={[0, size[1] * 0.18, size[2] * 0.52]} />
    </group>
  );
}

export function GalleryHall({ position, size, color, language, id = '' }: { position: Vec3; size: Vec3; color?: string; language?: string; id?: string }) {
  const body = color || '#78716c';
  const motif = language === 'standards' ? 'folio' : motifForId(id);
  const frames = (
    <>
      <ExhibitFrame width={size[0] * 0.28} height={size[1] * 0.32} position={[-size[0] * 0.22, size[1] * 0.48, size[2] * 0.2]} motif={motif} />
      <ExhibitFrame width={size[0] * 0.28} height={size[1] * 0.32} position={[size[0] * 0.22, size[1] * 0.48, size[2] * 0.12]} motif={motif === 'folio' ? 'stripes' : 'chevron'} />
      <Pendant position={[0, size[1] * 0.82, 0]} />
    </>
  );
  if (language === 'standards') {
    return (
      <group position={position}>
        <BoxMesh args={[size[0], size[1] * 0.86, size[2]]} position={[0, size[1] * 0.43, 0]} color={body} />
        <BoxMesh args={[0.16, size[1] * 0.9, size[2] * 1.02]} position={[-size[0] * 0.38, size[1] * 0.45, 0]} color="#44403c" />
        <BoxMesh args={[0.16, size[1] * 0.9, size[2] * 1.02]} position={[size[0] * 0.38, size[1] * 0.45, 0]} color="#44403c" />
        <BoxMesh args={[size[0] * 1.02, 0.14, size[2] * 1.02]} position={[0, size[1] * 0.92, 0]} color="#292524" />
        <WindowBay width={size[0] * 0.22} height={size[1] * 0.28} position={[-size[0] * 0.18, size[1] * 0.5, size[2] * 0.52]} />
        <WindowBay width={size[0] * 0.22} height={size[1] * 0.28} position={[size[0] * 0.18, size[1] * 0.5, size[2] * 0.52]} />
        <EntryDoor width={size[0] * 0.16} height={size[1] * 0.32} position={[0, size[1] * 0.18, size[2] * 0.52]} />
        {frames}
      </group>
    );
  }
  return (
    <group position={position}>
        <BoxMesh args={[size[0], size[1] * 0.62, size[2]]} position={[0, size[1] * 0.31, 0]} color={body} />
        <FacadeCourses width={size[0] * 0.8} height={size[1] * 0.4} position={[0, size[1] * 0.34, size[2] * 0.51]} rhythm="masonry" />
        <BoxMesh args={[size[0] * 0.72, size[1] * 0.28, size[2] * 0.72]} position={[0, size[1] * 0.78, 0]} color="#e7e5e4" />
      <WindowBay width={size[0] * 0.42} height={size[1] * 0.14} position={[0, size[1] * 0.86, size[2] * 0.38]} glass="#dbeafe" />
      <WindowBay width={size[0] * 0.24} height={size[1] * 0.2} position={[-size[0] * 0.22, size[1] * 0.4, size[2] * 0.52]} />
      <EntryDoor width={size[0] * 0.18} height={size[1] * 0.26} position={[size[0] * 0.12, size[1] * 0.16, size[2] * 0.52]} />
      {frames}
    </group>
  );
}

export function RepairBay({ position, size }: { position: Vec3; size: Vec3 }) {
  return (
    <group position={position}>
      <BoxMesh args={[size[0], size[1] * 0.86, size[2]]} position={[0, size[1] * 0.43, 0]} color="#57534e" />
      <WindowBay width={size[0] * 0.62} height={size[1] * 0.36} position={[0, size[1] * 0.48, size[2] * 0.52]} glass="#7dd3fc" />
      <EntryDoor width={size[0] * 0.22} height={size[1] * 0.4} position={[0, size[1] * 0.2, size[2] * 0.52]} />
      <BoxMesh args={[size[0] * 0.45, 0.08, 0.28]} position={[0, size[1] * 0.42, size[2] * 0.15]} color="#d6d3d1" />
    </group>
  );
}

export function SolarCanopy({ position, size, language }: { position: Vec3; size: Vec3; language?: string }) {
  if (language === 'shade') {
    const posts: Array<[number, number]> = [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42], [0, -0.42], [0, 0.42]];
    return (
      <group position={position}>
        {posts.map(([x, z]) => (
          <BoxMesh key={`${x}${z}`} args={[0.14, size[1], 0.14]} position={[x * size[0], size[1] * 0.5, z * size[2]]} color="#78350f" />
        ))}
        <BoxMesh args={[size[0], 0.12, 0.16]} position={[0, size[1], -size[2] * 0.42]} color="#92400e" />
        <BoxMesh args={[size[0], 0.12, 0.16]} position={[0, size[1], size[2] * 0.42]} color="#92400e" />
        <BoxMesh args={[0.16, 0.12, size[2]]} position={[-size[0] * 0.42, size[1], 0]} color="#92400e" />
        <BoxMesh args={[0.16, 0.12, size[2]]} position={[size[0] * 0.42, size[1], 0]} color="#92400e" />
        {[-0.28, -0.1, 0.1, 0.28].map((t) => (
          <BoxMesh key={t} args={[size[0] * 0.78, 0.05, 0.14]} position={[0, size[1] - 0.02, t * size[2]]} color="#fbbf24" />
        ))}
      </group>
    );
  }
  return (
    <group position={position}>
      <BoxMesh args={[size[0], 0.08, size[2]]} position={[0, size[1], 0]} color={MAT.canopy} />
      <BoxMesh args={[0.12, size[1], 0.12]} position={[-size[0] * 0.4, size[1] * 0.5, -size[2] * 0.35]} color="#78716c" />
      <BoxMesh args={[0.12, size[1], 0.12]} position={[size[0] * 0.4, size[1] * 0.5, size[2] * 0.35]} color="#78716c" />
      {[-0.25, 0, 0.25].map((t, i) => (
        <BoxMesh key={i} args={[size[0] * 0.28, 0.04, size[2] * 0.7]} position={[t * size[0], size[1] + 0.06, 0]} color="#1e3a8a" />
      ))}
    </group>
  );
}

export function MediaStudio({ position, size }: { position: Vec3; size: Vec3 }) {
  return (
    <group position={position}>
      <BoxMesh args={[size[0], size[1] * 0.82, size[2]]} position={[0, size[1] * 0.41, 0]} color="#334155" />
      <BoxMesh args={[size[0] * 1.08, 0.1, size[2] * 1.08]} position={[0, size[1] * 0.86, 0]} color="#1e293b" />
      <mesh position={[0, size[1] + 0.16, 0]}>
        <sphereGeometry args={[0.16, 12, 10]} />
        <meshStandardMaterial color="#ef4444" emissive="#b91c1c" emissiveIntensity={0.25} />
      </mesh>
      <WindowBay width={size[0] * 0.28} height={size[1] * 0.22} position={[0, size[1] * 0.5, size[2] * 0.52]} />
      <EntryDoor width={size[0] * 0.22} height={size[1] * 0.36} position={[size[0] * 0.28, size[1] * 0.2, size[2] * 0.52]} />
    </group>
  );
}

export function OperationsRoom({ position, size }: { position: Vec3; size: Vec3 }) {
  return (
    <group position={position}>
      <BoxMesh args={[size[0], size[1] * 0.86, size[2]]} position={[0, size[1] * 0.43, 0]} color="#1e293b" />
      <WindowBay width={size[0] * 0.55} height={size[1] * 0.28} position={[0, size[1] * 0.55, size[2] * 0.52]} glass="#67e8f9" />
      <EntryDoor width={size[0] * 0.2} height={size[1] * 0.34} position={[0, size[1] * 0.18, size[2] * 0.52]} />
    </group>
  );
}

export function TemporaryLearningModule({ position, size, color }: { position: Vec3; size: Vec3; color?: string }) {
  return (
    <group position={position}>
      <BoxMesh args={[size[0], size[1] * 0.78, size[2]]} position={[0, size[1] * 0.39, 0]} color={color || MAT.module} />
      <BoxMesh args={[size[0] * 1.16, 0.08, size[2] * 1.2]} position={[0, size[1] * 0.86, 0]} color="#c4b08a" />
      <mesh position={[0, size[1] * 0.72, size[2] * 0.78]} rotation={[0.55, 0, 0]}>
        <boxGeometry args={[size[0] * 0.92, 0.04, size[2] * 0.55]} />
        <meshStandardMaterial color="#d6c7a1" roughness={0.85} />
      </mesh>
      <FacadeCourses width={size[0] * 0.8} height={size[1] * 0.45} position={[0, size[1] * 0.4, size[2] * 0.51]} rhythm="seam" />
      <WindowBay width={size[0] * 0.28} height={size[1] * 0.22} position={[-size[0] * 0.18, size[1] * 0.48, size[2] * 0.52]} />
      <EntryDoor width={size[0] * 0.24} height={size[1] * 0.4} position={[size[0] * 0.18, size[1] * 0.22, size[2] * 0.52]} />
      <BoxMesh args={[0.06, 0.16, 0.06]} position={[-size[0] * 0.42, 0.08, size[2] * 0.42]} color="#78716c" />
      <BoxMesh args={[0.06, 0.16, 0.06]} position={[size[0] * 0.42, 0.08, size[2] * 0.42]} color="#78716c" />
    </group>
  );
}

export function PolarResearchModule({ position, size }: { position: Vec3; size: Vec3 }) {
  return (
    <group position={position}>
      <BoxMesh args={[size[0], size[1] * 0.7, size[2]]} position={[0, size[1] * 0.35, 0]} color={MAT.polar} />
      <FacadeCourses width={size[0] * 0.8} height={size[1] * 0.45} position={[0, size[1] * 0.36, size[2] * 0.51]} rhythm="seam" />
      <BoxMesh args={[size[0] * 0.32, size[1] * 0.42, 0.55]} position={[size[0] * 0.16, size[1] * 0.21, size[2] * 0.68]} color="#f8fafc" />
      <BoxMesh args={[0.1, size[1] * 0.28, 0.1]} position={[-size[0] * 0.42, size[1] * 0.14, size[2] * 0.42]} color="#64748b" />
      <BoxMesh args={[0.1, size[1] * 0.28, 0.1]} position={[size[0] * 0.42, size[1] * 0.14, -size[2] * 0.42]} color="#64748b" />
      <mesh position={[0, size[1] * 0.72, 0]} scale={[size[0] * 0.55, size[1] * 0.28, size[2] * 0.55]}>
        <sphereGeometry args={[1, 16, 12]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.4} />
      </mesh>
      <mesh position={[-size[0] * 0.18, size[1] * 0.42, size[2] * 0.51]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.16, 0.16, 0.06, 12]} />
        <meshStandardMaterial color="#bae6fd" metalness={0.2} roughness={0.2} />
      </mesh>
      <EntryDoor width={size[0] * 0.2} height={size[1] * 0.36} position={[size[0] * 0.16, size[1] * 0.2, size[2] * 0.68 + 0.28]} />
      <BoxMesh args={[0.12, size[1] * 0.45, 0.12]} position={[size[0] * 0.55, size[1] * 0.7, 0]} color="#64748b" />
    </group>
  );
}

export function AntennaMast({ position, size }: { position: Vec3; size: Vec3 }) {
  return (
    <group position={position}>
      <BoxMesh args={[0.12, size[1], 0.12]} position={[0, size[1] * 0.5, 0]} color="#94a3b8" />
      <mesh position={[0, size[1], 0]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[size[0] * 0.4, size[0] * 0.4, 0.06, 12]} />
        <meshStandardMaterial color="#e2e8f0" />
      </mesh>
    </group>
  );
}

export function PortGantry({ position, size }: { position: Vec3; size: Vec3 }) {
  return (
    <group position={position}>
      <BoxMesh args={[0.2, size[1], 0.2]} position={[-size[0] * 0.45, size[1] * 0.5, 0]} color="#475569" />
      <BoxMesh args={[0.2, size[1], 0.2]} position={[size[0] * 0.45, size[1] * 0.5, 0]} color="#475569" />
      <BoxMesh args={[size[0], 0.2, 0.2]} position={[0, size[1], 0]} color="#64748b" />
      <BoxMesh args={[0.15, 0.8, 0.15]} position={[0, size[1] - 0.5, 0]} color="#f59e0b" />
    </group>
  );
}

export function BridgeSpan({ position, size, rotationY = 0 }: { position: Vec3; size: Vec3; rotationY?: number }) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <BoxMesh args={[size[0], 0.15, size[2]]} position={[0, size[1], 0]} color="#a8a29e" />
      <BoxMesh args={[0.12, size[1], 0.12]} position={[-size[0] * 0.45, size[1] * 0.5, 0]} color="#78716c" />
      <BoxMesh args={[0.12, size[1], 0.12]} position={[size[0] * 0.45, size[1] * 0.5, 0]} color="#78716c" />
    </group>
  );
}

export function WayfindingMarker({ position, label }: { position: Vec3; label?: string }) {
  return (
    <group position={position}>
      <BoxMesh args={[0.12, 1.4, 0.12]} position={[0, 0.7, 0]} color="#44403c" />
      <BoxMesh args={[1.25, 0.42, 0.08]} position={[0.55, 1.25, 0]} color="#fef3c7" />
      {label && (
        <Text position={[0.55, 1.25, 0.06]} fontSize={0.1} color="#1c1917" anchorX="center" maxWidth={1.15}>
          {label}
        </Text>
      )}
    </group>
  );
}

/** Side post. The plaque is narrow so it does not cross the arrival path. */
export function TruthLabel({ position, label }: { position: Vec3; label: string }) {
  return (
    <group position={position}>
      <BoxMesh args={[0.12, 1.45, 0.12]} position={[0, 0.72, 0]} color="#44403c" />
      <BoxMesh args={[1.55, 0.72, 0.06]} position={[0.78, 1.15, 0]} color="#7f1d1d" />
      <Text position={[0.78, 1.15, 0.05]} fontSize={0.075} color="#fef2f2" anchorX="center" maxWidth={1.4}>
        {label}
      </Text>
    </group>
  );
}

/**
 * Program zone marker — architectural zoning (building→wing→program), NOT a detached room cube.
 * Rendered as a low inset floor plate + tiny door marker inside a parent hall.
 */
export function ProgramZoneMarker({
  position,
  name,
  focused = false,
}: {
  position: Vec3;
  name: string;
  focused?: boolean;
}) {
  return (
    <group position={position}>
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[focused ? 1.35 : 1.1, focused ? 1.1 : 0.9]} />
        <meshStandardMaterial
          color={focused ? '#86efac' : '#fef9c3'}
          transparent
          opacity={focused ? 0.8 : 0.55}
        />
      </mesh>
      <BoxMesh args={[0.25, focused ? 0.7 : 0.55, 0.08]} position={[0, focused ? 0.35 : 0.28, 0.4]} color={focused ? '#166534' : '#78350f'} />
      <Text position={[0, focused ? 0.85 : 0.7, 0]} fontSize={0.1} color="white" anchorX="center" maxWidth={1.5}>
        {focused ? `▸ ${name}` : name}
      </Text>
    </group>
  );
}

export function renderModule(m: ModulePlacement) {
  const common = { position: m.position, size: m.size, color: m.color, rotationY: m.rotationY };
  switch (m.kind) {
    case 'terrain':
      return <TerrainPlate key={m.id} size={m.size} color={m.color || '#3f6212'} />;
    case 'street':
      return <StreetEdge key={m.id} {...common} />;
    case 'transit':
      return <TransitEdge key={m.id} position={m.position} size={m.size} />;
    case 'water':
      return <WaterEdge key={m.id} position={m.position} size={m.size} />;
    case 'landscape':
      return <LandscapeZone key={m.id} position={m.position} size={m.size} color={m.color} />;
    case 'plaza':
      return <PublicPlaza key={m.id} position={m.position} size={m.size} />;
    case 'courtyard':
      return <Courtyard key={m.id} position={m.position} size={m.size} color={m.color} />;
    case 'covered_walk':
      return <CoveredWalk key={m.id} {...common} />;
    case 'arcade':
      return <Arcade key={m.id} position={m.position} size={m.size} />;
    case 'raised_walk':
      return <RaisedWalkway key={m.id} {...common} />;
    case 'workshop_shed':
      return <WorkshopShed key={m.id} position={m.position} size={m.size} color={m.color} />;
    case 'learning_hall':
      return <LearningHall key={m.id} position={m.position} size={m.size} color={m.color} language={m.language} />;
    case 'lab_block':
      return <LabBlock key={m.id} position={m.position} size={m.size} color={m.color} accent={m.accent} />;
    case 'community_hall':
      return <CommunityHall key={m.id} position={m.position} size={m.size} color={m.color} language={m.language} />;
    case 'gallery_hall':
      return <GalleryHall key={m.id} id={m.id} position={m.position} size={m.size} color={m.color} language={m.language} />;
    case 'repair_bay':
      return <RepairBay key={m.id} position={m.position} size={m.size} />;
    case 'solar_canopy':
      return <SolarCanopy key={m.id} position={m.position} size={m.size} language={m.language} />;
    case 'media_studio':
      return <MediaStudio key={m.id} position={m.position} size={m.size} />;
    case 'operations':
      return <OperationsRoom key={m.id} position={m.position} size={m.size} />;
    case 'temporary_module':
      return <TemporaryLearningModule key={m.id} position={m.position} size={m.size} color={m.color} />;
    case 'polar_module':
      return <PolarResearchModule key={m.id} position={m.position} size={m.size} />;
    case 'antenna':
      return <AntennaMast key={m.id} position={m.position} size={m.size} />;
    case 'gantry':
      return <PortGantry key={m.id} position={m.position} size={m.size} />;
    case 'bridge':
      return <BridgeSpan key={m.id} {...common} />;
    case 'wayfinding':
      return <WayfindingMarker key={m.id} position={m.position} label={m.label} />;
    case 'truth_label':
      return <TruthLabel key={m.id} position={m.position} label={m.label || 'TRUTH'} />;
    default:
      return null;
  }
}
