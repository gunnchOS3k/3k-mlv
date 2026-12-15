import type { Vec3 } from './types';

/**
 * Stylized elevation parts for the planning twin.
 * Teal and gold read at chase-camera distance, in the same family as Scout,
 * Folio, and Pulse. These are authored interpretations, not surveyed openings.
 */

function Solid({
  args,
  position,
  color,
  roughness = 0.72,
  metalness = 0.08,
  emissive,
  rotationY = 0,
}: {
  args: Vec3;
  position?: Vec3;
  color: string;
  roughness?: number;
  metalness?: number;
  emissive?: string;
  rotationY?: number;
}) {
  return (
    <mesh position={position || [0, 0, 0]} rotation={[0, rotationY, 0]} castShadow={false}>
      <boxGeometry args={args} />
      <meshStandardMaterial
        color={color}
        roughness={roughness}
        metalness={metalness}
        emissive={emissive || '#000000'}
        emissiveIntensity={emissive ? 0.35 : 0}
      />
    </mesh>
  );
}

/** Recessed opening with a light mullion, not a flat color slab. */
export function WindowBay({
  width,
  height,
  position,
  glass = '#9fd6d2',
}: {
  width: number;
  height: number;
  position: Vec3;
  glass?: string;
}) {
  const w = Math.max(0.28, width);
  const h = Math.max(0.28, height);
  return (
    <group position={position}>
      <Solid args={[w, h, 0.08]} position={[0, 0, -0.03]} color="#1c1917" />
      <Solid args={[w * 0.78, h * 0.72, 0.03]} position={[0, 0, 0.02]} color={glass} roughness={0.18} metalness={0.25} />
      <Solid args={[0.035, h * 0.72, 0.04]} position={[0, 0, 0.045]} color="#f8f1e3" />
      <Solid args={[w * 0.78, 0.03, 0.04]} position={[0, 0, 0.045]} color="#f8f1e3" />
    </group>
  );
}

export function EntryDoor({
  width,
  height,
  position,
}: {
  width: number;
  height: number;
  position: Vec3;
}) {
  const w = Math.max(0.42, Math.min(1.05, width));
  const h = Math.max(0.7, height);
  return (
    <group position={position}>
      <Solid args={[w * 1.18, h * 1.08, 0.1]} color="#292524" />
      <Solid args={[w * 0.72, h * 0.86, 0.06]} position={[0, -h * 0.04, 0.05]} color="#7c4a2d" roughness={0.8} />
      <Solid args={[0.07, 0.07, 0.04]} position={[w * 0.22, 0, 0.1]} color="#fbbf24" metalness={0.45} roughness={0.35} />
      <mesh position={[0, h * 0.48, 0.12]}>
        <sphereGeometry args={[0.055, 10, 8]} />
        <meshStandardMaterial color="#fde68a" emissive="#fbbf24" emissiveIntensity={0.7} roughness={0.35} />
      </mesh>
    </group>
  );
}

/** Courses or ribs so a wall is not one flat color slab. */
export function FacadeCourses({
  width,
  height,
  position,
  rhythm = 'masonry',
}: {
  width: number;
  height: number;
  position: Vec3;
  rhythm?: 'masonry' | 'rib' | 'timber' | 'seam';
}) {
  const w = Math.max(0.4, width);
  const h = Math.max(0.4, height);
  if (rhythm === 'rib' || rhythm === 'seam') {
    const count = rhythm === 'seam' ? 4 : 5;
    return (
      <group position={position}>
        {Array.from({ length: count }, (_, index) => {
          const t = (index / (count - 1) - 0.5) * 0.86;
          return (
            <Solid
              key={t}
              args={[rhythm === 'seam' ? 0.03 : 0.05, h * 0.88, 0.03]}
              position={[t * w, 0, 0]}
              color={rhythm === 'seam' ? '#94a3b8' : '#e7e5e4'}
            />
          );
        })}
      </group>
    );
  }
  const count = rhythm === 'timber' ? 4 : 5;
  return (
    <group position={position}>
      {Array.from({ length: count }, (_, index) => {
        const t = (index / (count - 1) - 0.5) * 0.78;
        return (
          <Solid
            key={t}
            args={[w * 0.92, rhythm === 'timber' ? 0.05 : 0.028, 0.025]}
            position={[0, t * h, 0]}
            color={rhythm === 'timber' ? '#78350f' : '#44403c'}
          />
        );
      })}
    </group>
  );
}

/** Seat used beside desks and lab benches. */
export function Chair({ position, color = '#0f766e' }: { position: Vec3; color?: string }) {
  return (
    <group position={position}>
      <Solid args={[0.36, 0.05, 0.36]} position={[0, 0.46, 0]} color={color} />
      <Solid args={[0.36, 0.32, 0.05]} position={[0, 0.66, -0.15]} color="#292524" />
      <Solid args={[0.04, 0.46, 0.04]} position={[-0.14, 0.23, -0.14]} color="#44403c" />
      <Solid args={[0.04, 0.46, 0.04]} position={[0.14, 0.23, -0.14]} color="#44403c" />
      <Solid args={[0.04, 0.46, 0.04]} position={[-0.14, 0.23, 0.14]} color="#44403c" />
      <Solid args={[0.04, 0.46, 0.04]} position={[0.14, 0.23, 0.14]} color="#44403c" />
    </group>
  );
}

export function Pendant({ position }: { position: Vec3 }) {
  return (
    <group position={position}>
      <mesh>
        <cylinderGeometry args={[0.015, 0.015, 0.35, 8]} />
        <meshStandardMaterial color="#44403c" />
      </mesh>
      <mesh position={[0, -0.24, 0]}>
        <sphereGeometry args={[0.09, 12, 10]} />
        <meshStandardMaterial color="#fde68a" emissive="#fbbf24" emissiveIntensity={0.55} roughness={0.35} />
      </mesh>
    </group>
  );
}

export type ExhibitMotif = 'chevron' | 'folio' | 'stripes' | 'arch' | 'river' | 'module' | 'ice';

/** Framed work with a motif and a plaque. Not a solid-color rectangle. */
export function ExhibitFrame({
  width,
  height,
  position,
  motif = 'chevron',
}: {
  width: number;
  height: number;
  position: Vec3;
  motif?: ExhibitMotif;
}) {
  const w = Math.max(0.45, width);
  const h = Math.max(0.55, height);
  return (
    <group position={position}>
      <Solid args={[w, h, 0.08]} color="#7c4a2d" roughness={0.78} />
      <Solid args={[w * 0.78, h * 0.72, 0.03]} position={[0, 0.04, 0.05]} color="#f6efe2" roughness={0.9} />
      <Motif w={w * 0.62} h={h * 0.5} motif={motif} />
      <Solid args={[w * 0.46, 0.07, 0.03]} position={[0, -h * 0.38, 0.07]} color="#d6a34a" metalness={0.35} roughness={0.4} />
    </group>
  );
}

function Motif({ w, h, motif }: { w: number; h: number; motif: ExhibitMotif }) {
  if (motif === 'folio') {
    return (
      <group position={[0, 0.04, 0.08]}>
        {[-0.28, -0.1, 0.08, 0.26].map((t) => (
          <Solid key={t} args={[w * 0.7, 0.025, 0.02]} position={[0, t * h, 0]} color="#0f766e" />
        ))}
      </group>
    );
  }
  if (motif === 'stripes') {
    return (
      <group position={[0, 0.04, 0.08]}>
        {[-0.3, 0, 0.3].map((t) => (
          <Solid key={t} args={[w * 0.16, h * 0.7, 0.02]} position={[t * w, 0, 0]} color={t === 0 ? '#fbbf24' : '#0f766e'} />
        ))}
      </group>
    );
  }
  if (motif === 'arch') {
    return (
      <group position={[0, 0.02, 0.08]}>
        <mesh>
          <torusGeometry args={[Math.min(w, h) * 0.28, 0.03, 8, 16, Math.PI]} />
          <meshStandardMaterial color="#0f766e" />
        </mesh>
        <Solid args={[w * 0.16, h * 0.35, 0.02]} position={[-w * 0.22, -h * 0.12, 0]} color="#fbbf24" />
        <Solid args={[w * 0.16, h * 0.35, 0.02]} position={[w * 0.22, -h * 0.12, 0]} color="#fbbf24" />
      </group>
    );
  }
  if (motif === 'river') {
    return (
      <group position={[0, 0.04, 0.08]}>
        {[-0.2, 0, 0.2].map((t, i) => (
          <mesh key={t} position={[0, t * h, 0]} rotation={[0, 0, 0.15 * (i - 1)]}>
            <boxGeometry args={[w * 0.72, 0.04, 0.02]} />
            <meshStandardMaterial color={i === 1 ? '#fbbf24' : '#0e7490'} />
          </mesh>
        ))}
      </group>
    );
  }
  if (motif === 'module') {
    return (
      <group position={[0, 0.04, 0.08]}>
        <Solid args={[w * 0.28, h * 0.42, 0.02]} position={[-w * 0.22, 0, 0]} color="#e7d7b1" />
        <Solid args={[w * 0.28, h * 0.28, 0.02]} position={[w * 0.18, -h * 0.08, 0]} color="#0f766e" />
        <mesh position={[w * 0.18, h * 0.22, 0]}>
          <sphereGeometry args={[0.06, 10, 8]} />
          <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={0.3} />
        </mesh>
      </group>
    );
  }
  if (motif === 'ice') {
    return (
      <group position={[0, 0.04, 0.08]}>
        <mesh>
          <sphereGeometry args={[Math.min(w, h) * 0.22, 12, 10]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.35} />
        </mesh>
        <Solid args={[0.04, h * 0.55, 0.02]} color="#64748b" />
      </group>
    );
  }
  return (
    <group position={[0, 0.05, 0.08]}>
      <Solid args={[w * 0.18, h * 0.42, 0.02]} position={[-w * 0.16, -0.02, 0]} rotationY={0.5} color="#0f766e" />
      <Solid args={[w * 0.18, h * 0.42, 0.02]} position={[w * 0.16, -0.02, 0]} rotationY={-0.5} color="#fbbf24" />
    </group>
  );
}

export function PlantCluster({ position, spread }: { position: Vec3; spread: number }) {
  const spots: Vec3[] = [
    [-0.35, 0, -0.2],
    [0.3, 0, 0.15],
    [0.05, 0, 0.4],
  ];
  return (
    <group position={position}>
      {spots.map((spot, index) => (
        <group key={index} position={[spot[0] * spread, 0, spot[2] * spread]}>
          <mesh position={[0, 0.22, 0]}>
            <cylinderGeometry args={[0.05, 0.07, 0.44, 8]} />
            <meshStandardMaterial color="#57534e" />
          </mesh>
          <mesh position={[0, 0.55, 0]}>
            <sphereGeometry args={[0.22 + index * 0.04, 12, 10]} />
            <meshStandardMaterial color={index === 1 ? '#3f6212' : '#4d7c0f'} roughness={0.9} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export function motifForId(id: string): ExhibitMotif {
  if (id.startsWith('gary')) return 'chevron';
  if (id.startsWith('gh')) return 'arch';
  if (id.startsWith('gy')) return 'river';
  if (id.startsWith('ge')) return 'stripes';
  if (id.startsWith('de')) return 'folio';
  if (id.startsWith('gz')) return 'module';
  return 'ice';
}

/** Short on-object citation. A reference is not occupancy and not a survey. */
export function exhibitProvenance(id: string): string {
  if (id.startsWith('graham-land')) return 'B-GRAHAM · remote twin · no WAIKE Antarctic station';
  if (id.startsWith('gary')) return 'B-GARY · authored civic hall · IUNW gallery is a reference';
  if (id.startsWith('ghana')) return 'B-GHANA · authored courtyards · Nubuke is a study';
  if (id.startsWith('guyana')) return 'B-GUYANA · authored river spine · no surveyed flood geometry';
  if (id.startsWith('geelong')) return 'B-GEELONG · authored sheds · JWA unrealized · RONE is not permanent';
  if (id.startsWith('germany')) return 'B-GERMANY · authored hall grid · Folkwang and Zollverein are references';
  if (id.startsWith('gaza')) return 'B-GAZA · recovery modules · no site coordinates';
  return 'Authored planning twin · not surveyed';
}
