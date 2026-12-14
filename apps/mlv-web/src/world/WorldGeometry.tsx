import type { ReactNode } from 'react';
import type { AuthoredProp } from './worldDefs';
import { ExhibitFrame, Pendant, motifForId, type ExhibitMotif } from '../three/architecture/facades';

function Part({
  args,
  position,
  color,
  roughness = 0.75,
}: {
  args: [number, number, number];
  position?: [number, number, number];
  color: string;
  roughness?: number;
}) {
  return (
    <mesh position={position || [0, 0, 0]}>
      <boxGeometry args={args} />
      <meshStandardMaterial color={color} roughness={roughness} />
    </mesh>
  );
}

function Desk({ prop }: { prop: AuthoredProp }) {
  const [w, h, d] = prop.size;
  const top = h / 2 - 0.05;
  const leg = Math.max(0.2, h - 0.1);
  const insetX = Math.max(0.06, w / 2 - 0.08);
  const insetZ = Math.max(0.06, d / 2 - 0.08);
  return (
    <group>
      <Part args={[w, 0.08, d]} position={[0, top, 0]} color={prop.color} />
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], index) => (
        <Part key={index} args={[0.07, leg, 0.07]} position={[sx * insetX, top - leg / 2, sz * insetZ]} color="#44403c" />
      ))}
    </group>
  );
}

function Bench({ prop }: { prop: AuthoredProp }) {
  const [w, h, d] = prop.size;
  return (
    <group>
      <Part args={[w, Math.min(0.1, h * 0.25), d]} position={[0, h / 2 - 0.06, 0]} color={prop.color} />
      <Part args={[0.08, h * 0.7, d * 0.7]} position={[-w * 0.35, 0, 0]} color="#57534e" />
      <Part args={[0.08, h * 0.7, d * 0.7]} position={[w * 0.35, 0, 0]} color="#57534e" />
    </group>
  );
}

function Sofa({ prop }: { prop: AuthoredProp }) {
  const [w, h, d] = prop.size;
  return (
    <group>
      <Part args={[w * 0.92, h * 0.42, d * 0.82]} position={[0, -h * 0.12, 0.04]} color={prop.color} />
      <Part args={[w * 0.92, h * 0.42, d * 0.18]} position={[0, h * 0.12, -d * 0.36]} color="#3f3f46" />
      <Part args={[d * 0.16, h * 0.55, d * 0.72]} position={[-w * 0.42, 0, 0]} color="#3f3f46" />
      <Part args={[d * 0.16, h * 0.55, d * 0.72]} position={[w * 0.42, 0, 0]} color="#3f3f46" />
    </group>
  );
}

function Bed({ prop }: { prop: AuthoredProp }) {
  const [w, h, d] = prop.size;
  return (
    <group>
      <Part args={[w, h * 0.35, d]} position={[0, -h * 0.2, 0]} color="#78716c" />
      <Part args={[w * 0.92, h * 0.28, d * 0.88]} position={[0, h * 0.05, 0]} color={prop.color} />
    </group>
  );
}

function Rack({ prop }: { prop: AuthoredProp }) {
  const [w, h, d] = prop.size;
  return (
    <group>
      <Part args={[0.06, h, 0.06]} position={[-w * 0.42, 0, -d * 0.36]} color="#292524" />
      <Part args={[0.06, h, 0.06]} position={[w * 0.42, 0, -d * 0.36]} color="#292524" />
      <Part args={[0.06, h, 0.06]} position={[-w * 0.42, 0, d * 0.36]} color="#292524" />
      <Part args={[0.06, h, 0.06]} position={[w * 0.42, 0, d * 0.36]} color="#292524" />
      {[-0.28, 0, 0.28].map((t) => (
        <Part key={t} args={[w * 0.86, 0.05, d * 0.8]} position={[0, t * h, 0]} color={prop.color} />
      ))}
    </group>
  );
}

function ExhibitProp({ prop }: { prop: AuthoredProp }) {
  const [w, h, d] = prop.size;
  const motif = motifForId(prop.id) as ExhibitMotif;
  return (
    <group>
      <Part args={[w * 0.72, 0.1, Math.max(0.35, d * 0.7)]} position={[0, -h / 2 + 0.08, 0]} color="#44403c" />
      <ExhibitFrame width={Math.min(w, 1.4)} height={Math.min(h * 0.72, 1.5)} position={[0, 0.08, 0]} motif={motif} />
    </group>
  );
}

function PanelProp({ prop }: { prop: AuthoredProp }) {
  const [w, h, d] = prop.size;
  return (
    <group>
      <Part args={[w, h, Math.max(d, 0.06)]} color="#7c4a2d" />
      <Part args={[w * 0.82, h * 0.7, 0.02]} position={[0, 0.04, d / 2 + 0.01]} color="#f6efe2" />
      <Part args={[w * 0.5, 0.045, 0.02]} position={[0, -h * 0.22, d / 2 + 0.02]} color="#0f766e" />
      <Part args={[w * 0.28, 0.045, 0.02]} position={[0, -h * 0.08, d / 2 + 0.02]} color="#fbbf24" />
    </group>
  );
}

function WindowProp({ prop }: { prop: AuthoredProp }) {
  const [w, h] = prop.size;
  return (
    <group>
      <Part args={[w, h, 0.06]} color="#1c1917" />
      <mesh position={[0, 0, 0.03]}>
        <boxGeometry args={[w * 0.74, h * 0.68, 0.02]} />
        <meshStandardMaterial color="#9fd6d2" transparent opacity={0.55} roughness={0.15} metalness={0.2} />
      </mesh>
      <Part args={[0.03, h * 0.68, 0.03]} position={[0, 0, 0.04]} color="#f8f1e3" />
    </group>
  );
}

function assemblyFor(prop: AuthoredProp): ReactNode {
  const label = `${prop.label || ''} ${prop.id}`.toLowerCase();
  if (prop.kind === 'window') return <WindowProp prop={prop} />;
  if (prop.kind === 'wayfinding' && prop.size[1] > 0.45 && prop.size[2] < 0.4) return <PanelProp prop={prop} />;
  if (prop.kind !== 'furniture' && prop.kind !== 'fixture' && prop.kind !== 'art') return null;
  if (prop.id.includes('bed-cover')) return null;
  if (/sofa|listening-seat/.test(label)) return <Sofa prop={prop} />;
  if (/bed-base|\bbed\b/.test(label)) return <Bed prop={prop} />;
  if (/bench|seating/.test(label) && !/lab|work|desk/.test(label)) return <Bench prop={prop} />;
  if (/plinth|showcase|exhibit|gallery case|display|demonstration model|reference model/.test(label)
    || (prop.id.includes('-gallery-') && prop.id.endsWith('-feature'))) {
    return <ExhibitProp prop={prop} />;
  }
  const thin = Math.min(prop.size[0], prop.size[2]);
  if (thin < 0.45 && prop.size[1] > 0.8 && /wall|board|panel|screen|dashboard|sign|wayfinding/.test(label)) {
    return <PanelProp prop={prop} />;
  }
  if ((/rack|cabinet|shelf|storage|console|kit/.test(label) || prop.kind === 'fixture') && prop.size[1] > 0.9 && thin > 0.45) {
    return <Rack prop={prop} />;
  }
  if (prop.kind === 'furniture' || /desk|table|workbench|worktable/.test(label)) return <Desk prop={prop} />;
  return null;
}

function GalleryWingPiece({ prop }: { prop: AuthoredProp }) {
  const [w, h, d] = prop.size;
  if (prop.id === 'frame_local') {
    return (
      <group>
        <mesh position={[0, 0, 0]}>
          <boxGeometry args={[w * 1.15, h * 1.05, 0.16]} />
          <meshStandardMaterial color="#92400e" roughness={0.8} />
        </mesh>
        <mesh position={[0, 0, 0.1]}>
          <boxGeometry args={[w * 0.72, h * 0.62, 0.05]} />
          <meshStandardMaterial color="#f5e6c8" roughness={0.6} />
        </mesh>
      </group>
    );
  }
  if (prop.id === 'frame_museum') {
    return (
      <group>
        <mesh position={[0, h * 0.15, 0]}>
          <boxGeometry args={[w, h, 0.14]} />
          <meshStandardMaterial color="#e7e5e4" roughness={0.7} />
        </mesh>
        <mesh position={[0, h * 0.55, 0]}>
          <boxGeometry args={[w * 0.7, h * 0.18, 0.08]} />
          <meshStandardMaterial color="#93c5fd" roughness={0.25} metalness={0.2} />
        </mesh>
      </group>
    );
  }
  if (prop.id === 'frame_exchange') {
    return (
      <group>
        <mesh position={[0, -h * 0.2, 0]}>
          <boxGeometry args={[w, 0.12, d]} />
          <meshStandardMaterial color="#334155" roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.15, 0]}>
          <boxGeometry args={[w * 0.92, 0.08, d * 0.8]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.3} />
        </mesh>
      </group>
    );
  }
  if (prop.id === 'frame_public') {
    return (
      <group>
        <mesh>
          <boxGeometry args={[w, h, 0.08]} />
          <meshStandardMaterial color="#fef3c7" roughness={0.9} />
        </mesh>
        {[-0.3, 0, 0.3].map((t) => (
          <mesh key={t} position={[t * w, 0, 0.06]}>
            <boxGeometry args={[0.28, 0.36, 0.03]} />
            <meshStandardMaterial color="#b45309" />
          </mesh>
        ))}
      </group>
    );
  }
  if (prop.id === 'frame_mine') {
    return (
      <group>
        <mesh>
          <boxGeometry args={[w, h, d]} />
          <meshStandardMaterial color="#1e3a8a" roughness={0.65} />
        </mesh>
        <mesh position={[w * 0.28, 0, d * 0.52]}>
          <boxGeometry args={[0.08, 0.08, 0.04]} />
          <meshStandardMaterial color="#fbbf24" />
        </mesh>
      </group>
    );
  }
  return null;
}

/** WORLD-mode authored assemblies — campus massing is supplied separately. */
export default function WorldGeometry({ props }: { props: AuthoredProp[] }) {
  return (
    <group>
      {props.map((p) => {
        const galleryPiece = p.id.startsWith('frame_') ? <GalleryWingPiece prop={p} /> : null;
        if (galleryPiece) {
          return (
            <group key={p.id} position={p.position} rotation={[0, p.rotationY || 0, 0]}>
              {galleryPiece}
            </group>
          );
        }
        if (p.shape === 'cylinder') {
          return (
            <mesh key={p.id} position={p.position} rotation={[0, p.rotationY || 0, 0]}>
              <cylinderGeometry args={[p.size[0] / 2, p.size[2] / 2, p.size[1], 12]} />
              <meshStandardMaterial
                color={p.color}
                roughness={p.roughness ?? 0.85}
                metalness={p.metalness ?? 0.05}
                emissive={p.emissive || '#000000'}
                emissiveIntensity={p.emissive ? 0.15 : 0}
              />
            </mesh>
          );
        }
        const assembly = assemblyFor(p);
        if (assembly) {
          return (
            <group key={p.id} position={p.position} rotation={[0, p.rotationY || 0, 0]}>
              {assembly}
            </group>
          );
        }
        return (
          <mesh key={p.id} position={p.position} rotation={[0, p.rotationY || 0, 0]}>
            <boxGeometry args={p.size} />
            <meshStandardMaterial
              color={p.color}
              roughness={p.roughness ?? (p.kind === 'window' ? 0.2 : 0.85)}
              metalness={p.metalness ?? (p.kind === 'window' ? 0.3 : 0.05)}
              emissive={p.emissive || '#000000'}
              emissiveIntensity={p.emissive ? 0.15 : 0}
              transparent={p.kind === 'window' || typeof p.opacity === 'number'}
              opacity={p.opacity ?? (p.kind === 'window' ? 0.55 : 1)}
            />
          </mesh>
        );
      })}
      {props.some((prop) => prop.id.includes('-shell-')) && (
        <group>
          <Pendant position={[-1.7, 2.75, -0.2]} />
          <Pendant position={[1.9, 2.7, 0.8]} />
        </group>
      )}
    </group>
  );
}
