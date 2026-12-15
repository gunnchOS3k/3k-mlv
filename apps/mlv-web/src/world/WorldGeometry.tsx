import type { ReactNode } from 'react';
import { Text } from '@react-three/drei';
import type { AuthoredProp } from './worldDefs';
import { Chair, ExhibitFrame, Pendant, WindowBay, exhibitProvenance, motifForId, type ExhibitMotif } from '../three/architecture/facades';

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
      <Part args={[Math.min(0.34, w * 0.28), 0.04, 0.22]} position={[-w * 0.18, top + 0.04, 0]} color="#0f766e" />
      <Part args={[Math.min(0.34, w * 0.28), 0.02, 0.04]} position={[-w * 0.18, top + 0.07, 0.08]} color="#fbbf24" />
      <Chair position={[0, -h / 2, d * 0.55]} />
    </group>
  );
}

function LabBench({ prop }: { prop: AuthoredProp }) {
  const [w, h, d] = prop.size;
  return (
    <group>
      <Part args={[w, 0.1, d]} position={[0, h * 0.12, 0]} color={prop.color} />
      <Part args={[w * 0.88, 0.06, d * 0.8]} position={[0, -h * 0.22, 0]} color="#292524" />
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], index) => (
        <Part key={index} args={[0.07, h * 0.55, 0.07]} position={[sx * (w * 0.4), -h * 0.12, sz * (d * 0.36)]} color="#44403c" />
      ))}
      <Part args={[w * 0.26, h * 0.22, 0.08]} position={[w * 0.18, h * 0.28, 0]} color="#0f172a" />
      <Part args={[w * 0.18, h * 0.12, 0.02]} position={[w * 0.18, h * 0.28, 0.05]} color="#67e8f9" />
      <Chair position={[0, -h / 2, d * 0.62]} color="#1e3a8a" />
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
  const wide = w >= 2.2;
  const frameW = wide ? w * 0.26 : Math.min(w, 1.4);
  const frameH = Math.min(h * 0.78, 1.6);
  const note = exhibitProvenance(prop.id);
  return (
    <group>
      <Part args={[w * 0.96, 0.1, Math.max(0.4, d * 0.8)]} position={[0, -h / 2 + 0.08, 0]} color="#44403c" />
      {wide ? (
        <>
          <ExhibitFrame width={frameW} height={frameH} position={[-w * 0.3, 0.12, 0]} motif={motif} />
          <ExhibitFrame width={frameW} height={frameH} position={[0, 0.18, 0.05]} motif={motif === 'folio' ? 'stripes' : 'folio'} />
          <ExhibitFrame width={frameW} height={frameH} position={[w * 0.3, 0.12, 0]} motif={motif === 'chevron' ? 'arch' : 'chevron'} />
        </>
      ) : (
        <ExhibitFrame width={frameW} height={frameH} position={[0, 0.1, 0]} motif={motif} />
      )}
      <Part args={[Math.min(w * 0.72, 2.4), 0.18, 0.04]} position={[0, -h / 2 + 0.32, 0.22]} color="#fef3c7" />
      <Text position={[0, -h / 2 + 0.32, 0.26]} fontSize={0.055} color="#1c1917" anchorX="center" maxWidth={Math.min(w * 0.68, 2.2)}>
        {note}
      </Text>
    </group>
  );
}

function PanelProp({ prop }: { prop: AuthoredProp }) {
  const [w, h, d] = prop.size;
  const face = d / 2 + 0.02;
  return (
    <group>
      <Part args={[w, h, Math.max(d, 0.06)]} color="#7c4a2d" />
      <Part args={[w * 0.82, h * 0.7, 0.02]} position={[0, 0.04, face]} color="#f8fafc" />
      {[-0.28, -0.08, 0.12].map((t) => (
        <Part key={t} args={[w * 0.62, 0.02, 0.015]} position={[0, t * h, face + 0.02]} color="#0f766e" />
      ))}
      <Part args={[w * 0.16, h * 0.28, 0.02]} position={[w * 0.22, 0.08, face + 0.02]} color="#fbbf24" />
      <Part args={[w * 0.46, 0.05, 0.02]} position={[0, -h * 0.28, face + 0.02]} color="#d6a34a" />
    </group>
  );
}

function campusSlugFromId(id: string): string {
  const known = ['graham-land', 'geelong', 'germany', 'guyana', 'ghana', 'gaza', 'gary'];
  return known.find((slug) => id.startsWith(slug)) || '';
}

function TeachingBoard({ title }: { title: string }) {
  return (
    <group position={[0, 1.85, -5.42]}>
      <Part args={[3.4, 1.55, 0.08]} color="#44403c" />
      <Part args={[3.05, 1.22, 0.02]} position={[0, 0.04, 0.05]} color="#f8fafc" />
      {[-0.32, -0.08, 0.16, 0.38].map((t) => (
        <Part key={t} args={[2.2, 0.02, 0.015]} position={[-0.2, t, 0.07]} color="#0f766e" />
      ))}
      <Part args={[0.42, 0.5, 0.02]} position={[1.05, 0.1, 0.07]} color="#fbbf24" />
      <Text position={[0, 0.48, 0.08]} fontSize={0.09} color="#1c1917" anchorX="center" maxWidth={2.6}>
        {title}
      </Text>
    </group>
  );
}

const LEARNING_BOARD: Record<string, string> = {
  gary: 'Apprenticeship studio',
  ghana: 'Device-bar classroom',
  guyana: 'Raised classroom',
  geelong: 'Design and build studio',
  germany: 'Apprenticeship hall',
  gaza: 'Recovery learning module',
  'graham-land': 'Remote classroom · no station',
};

function LearningOpenings({ slug }: { slug: string }) {
  if (slug === 'ghana') {
    return (
      <group>
        {[-1.6, 0, 1.6].map((z) => (
          <Part key={z} args={[0.12, 2.4, 0.12]} position={[-5.55, 1.2, z]} color="#92400e" />
        ))}
        <Part args={[0.08, 0.1, 4.2]} position={[-5.55, 2.45, 0]} color="#78350f" />
      </group>
    );
  }
  if (slug === 'guyana') {
    return (
      <group position={[5.74, 1.15, 0.2]} rotation={[0, -Math.PI / 2, 0]}>
        <WindowBay width={2.4} height={0.7} position={[0, 0, 0]} glass="#67e8f9" />
      </group>
    );
  }
  if (slug === 'geelong') {
    return (
      <group position={[0, 2.55, -5.48]}>
        <WindowBay width={6.2} height={0.42} position={[0, 0, 0]} glass="#e2e8f0" />
      </group>
    );
  }
  if (slug === 'germany') {
    return (
      <group>
        {[-1.6, 1.6].map((x) => (
          <group key={x} position={[x, 1.7, -5.48]}>
            <WindowBay width={0.7} height={1.7} position={[0, 0, 0]} />
          </group>
        ))}
      </group>
    );
  }
  if (slug === 'gaza') {
    return (
      <group position={[0, 2.7, -5.48]}>
        <WindowBay width={1.1} height={0.28} position={[0, 0, 0]} glass="#fde68a" />
      </group>
    );
  }
  if (slug === 'graham-land') {
    return (
      <group position={[5.74, 1.85, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <WindowBay width={0.7} height={0.7} position={[0, 0, 0]} glass="#e2e8f0" />
      </group>
    );
  }
  return (
    <group>
      <group position={[0, 2.65, -5.48]}>
        <WindowBay width={5.4} height={0.36} position={[0, 0, 0]} glass="#dbeafe" />
      </group>
      <group position={[-5.74, 1.45, -1.4]} rotation={[0, Math.PI / 2, 0]}>
        <WindowBay width={1.6} height={0.9} position={[0, 0, 0]} />
      </group>
    </group>
  );
}

function Hang({ motif, position, width, height }: { motif: ExhibitMotif; position: [number, number, number]; width: number; height: number }) {
  return <ExhibitFrame motif={motif} width={width} height={height} position={position} />;
}

/** Gallery hangs are wall exhibits. They do not reuse the learning-room window pair. */
function GalleryHang({ slug, provenance }: { slug: string; provenance: string }) {
  const note = (
    <Text position={[0, 2.72, -5.35]} fontSize={0.07} color="#fef3c7" anchorX="center" maxWidth={6}>
      {provenance}
    </Text>
  );
  if (slug === 'ghana') {
    return (
      <group>
        {note}
        <Part args={[4.2, 0.08, 1.6]} position={[0, 2.9, 0]} color="#92400e" />
        <Hang motif="stripes" position={[-3.2, 1.7, -5.35]} width={1.3} height={1.5} />
        <Hang motif="chevron" position={[2.4, 1.55, -5.35]} width={1.5} height={1.2} />
      </group>
    );
  }
  if (slug === 'guyana') {
    return (
      <group>
        {note}
        <Part args={[3.2, 0.08, 1.4]} position={[0, 0.12, 1.4]} color="#0e7490" />
        <Hang motif="river" position={[-2.2, 1.6, -5.35]} width={1.6} height={1.1} />
        <Part args={[2.4, 0.55, 0.08]} position={[3.4, 1.1, -5.35]} color="#a16207" />
      </group>
    );
  }
  if (slug === 'geelong') {
    return (
      <group>
        {note}
        <Hang motif="folio" position={[-1.8, 1.7, -5.35]} width={1.2} height={1.4} />
        <Hang motif="chevron" position={[1.5, 1.85, -5.35]} width={1.1} height={1.6} />
        <Part args={[0.9, 1.2, 0.35]} position={[3.6, 0.7, -1.6]} color="#f97316" />
      </group>
    );
  }
  if (slug === 'germany') {
    return (
      <group>
        {note}
        {[-2.2, -0.6, 1.0, 2.6].map((x) => (
          <Hang key={x} motif="folio" position={[x, 1.65, -5.35]} width={0.7} height={0.95} />
        ))}
      </group>
    );
  }
  if (slug === 'gaza') {
    return (
      <group>
        {note}
        <Part args={[1.1, 0.7, 0.7]} position={[-3.6, 0.4, 1.2]} color="#d6c7a1" />
        <Part args={[0.9, 0.45, 0.6]} position={[-3.3, 0.95, 1.35]} color="#c4b08a" />
        <Hang motif="module" position={[1.8, 1.5, -5.35]} width={1.4} height={1.0} />
      </group>
    );
  }
  if (slug === 'graham-land') {
    return (
      <group>
        {note}
        <Part args={[1.8, 0.22, 1.4]} position={[-2.2, 0.16, -1.8]} color="#f8fafc" />
        <Part args={[0.12, 1.8, 0.12]} position={[-2.2, 1.1, -1.8]} color="#94a3b8" />
        <Hang motif="ice" position={[2.2, 1.7, -5.35]} width={1.2} height={1.3} />
      </group>
    );
  }
  return (
    <group>
      {note}
      <Part args={[8.5, 0.08, 0.08]} position={[0, 2.85, -2.2]} color="#44403c" />
      <Hang motif="chevron" position={[-2.4, 1.7, -5.35]} width={1.5} height={1.35} />
      <Hang motif="folio" position={[2.2, 1.55, -5.35]} width={1.2} height={1.15} />
      <Part args={[1.2, 0.7, 0.7]} position={[0, 0.4, -2.5]} color="#d6d3d1" />
    </group>
  );
}

function InteriorFinish({ props }: { props: AuthoredProp[] }) {
  const floor = props.find((prop) => prop.id.endsWith('-floor'));
  if (!floor) return null;
  const learning = floor.id.includes('-learning-');
  const gallery = floor.id.includes('-gallery-');
  if (!learning && !gallery) return null;
  const slug = campusSlugFromId(floor.id);
  if (gallery) return <GalleryHang slug={slug} provenance={exhibitProvenance(floor.id)} />;
  return (
    <group>
      <Part args={[11.4, 0.16, 0.06]} position={[0, 0.12, -5.46]} color="#292524" />
      <LearningOpenings slug={slug} />
      <TeachingBoard title={LEARNING_BOARD[slug] || 'Learning room'} />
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
  if (/lab|trainer|bench|workbench/.test(label) && prop.size[1] > 0.85) return <LabBench prop={prop} />;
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
        if (p.shape === 'gable') {
          return (
            <mesh key={p.id} position={p.position} rotation={[0, p.rotationY || 0, 0]}>
              <coneGeometry args={[Math.max(p.size[0], p.size[2]) / 2, p.size[1], 4]} />
              <meshStandardMaterial color={p.color} roughness={p.roughness ?? 0.75} />
            </mesh>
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
      {props.some((prop) => prop.id.includes('-learning-') && prop.id.includes('-shell-')) && (
        <group>
          <Pendant position={[-1.7, 2.75, -0.2]} />
          <Pendant position={[1.9, 2.7, 0.8]} />
        </group>
      )}
      <InteriorFinish props={props} />
    </group>
  );
}
