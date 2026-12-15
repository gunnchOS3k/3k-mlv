import { useMemo } from 'react';
import { Text } from '@react-three/drei';
import { renderModule, ProgramZoneMarker } from './modules';
import { CAMPUS_SCENES } from './scenes';
import { phaseAtLeast, resolvePhaseTier, type PhaseTier } from './types';

export default function CampusArchitecture({
  slug,
  phaseId,
  focusedProgramKey = null,
}: {
  slug: string;
  phaseId: string;
  /** Room key from specialty journey — highlights matching program zone (honest planning twin only). */
  focusedProgramKey?: string | null;
}) {
  const scene = CAMPUS_SCENES[slug];
  const tier = useMemo(() => resolvePhaseTier(slug, phaseId), [slug, phaseId]);

  if (!scene) return null;

  const massing = scene.phaseMassing[tier];
  const modules = useMemo(() => {
    const base = scene.modules.filter((m) => phaseAtLeast(tier, m.fromPhase));
    const extras = (massing.extraModules || []).filter((m) => phaseAtLeast(tier, m.fromPhase));
    return [...base, ...extras];
  }, [scene, tier, massing]);

  const zones = useMemo(
    () => scene.programZones.filter((z) => phaseAtLeast(tier, z.fromPhase)),
    [scene, tier],
  );

  const focusLabel = focusedProgramKey
    ? zones.find((z) => z.programKey === focusedProgramKey)?.name || focusedProgramKey
    : null;

  return (
    <group scale={massing.scale}>
      <color attach="background" args={[scene.background]} />
      {modules.map((m) => renderModule(m))}
      {zones.map((z) => (
        <ProgramZoneMarker
          key={z.id}
          position={z.position}
          name={z.name}
          focused={Boolean(focusedProgramKey && z.programKey === focusedProgramKey)}
        />
      ))}
      <group position={[7.4, 0, 3.6]}>
        <mesh position={[0, 0.85, 0]}>
          <boxGeometry args={[0.08, 1.7, 0.08]} />
          <meshStandardMaterial color="#44403c" />
        </mesh>
        <mesh position={[0.85, 1.45, 0]}>
          <boxGeometry args={[1.7, 0.9, 0.05]} />
          <meshStandardMaterial color="#1c1917" />
        </mesh>
        <Text position={[0.85, 1.72, 0.04]} fontSize={0.09} color="white" anchorX="center" maxWidth={1.55}>
          {scene.slug.replace('-', ' ').toUpperCase()} · {tierLabel(tier, slug)}
        </Text>
        <Text position={[0.85, 1.38, 0.04]} fontSize={0.045} color="#e7e5e4" anchorX="center" maxWidth={1.55}>
          {SOURCE_LINE[slug] || 'Planning interpretation. Exact geometry is not in the brief.'}
          {' '}PIXEL_7GC_CAMPUS_PASS=false · HUMAN_7GC_SPATIAL_FIDELITY_PASS=false
        </Text>
        {focusLabel && (
          <Text position={[0.85, 0.95, 0.04]} fontSize={0.05} color="#a7f3d0" anchorX="center" maxWidth={1.55}>
            Focused program: {focusLabel}
          </Text>
        )}
      </group>
    </group>
  );
}

const SOURCE_LINE: Record<string, string> = {
  gary: 'Provenance: B-GARY brief program. Civic hall is authored massing. IUNW tour identifies a building and does not measure this campus.',
  ghana: 'Provenance: B-GHANA brief program. Courtyard pavilions are authored. Nubuke is a labeled qualitative study, not this campus.',
  guyana: 'Provenance: B-GUYANA brief program. Raised river spine is authored. No surveyed flood geometry.',
  geelong: 'Provenance: B-GEELONG brief program. Workshop sheds are authored. JWA and RONE stay separate unrealized or historical layers.',
  germany: 'Provenance: B-GERMANY brief program. Ruhr hall grid is authored. Folkwang and Zollverein are references, not this building. Ruhr Museum page was not inspected.',
  gaza: 'Provenance: B-GAZA brief. Recovery modules only. No site coordinates. Palestinian Museum at Birzeit is not a Gaza floor plan.',
  'graham-land': 'Provenance: B-GRAHAM brief. Remote twin only. No WAIKE Antarctic station. Port Lockroy is a partner reference, not this module.',
};

function tierLabel(tier: PhaseTier, slug: string): string {
  if (slug === 'gaza') {
    if (tier === 'pilot') return 'RECOVERY NETWORK';
    if (tier === 'semi') return 'SEMI HUB';
    return 'RECOVERY HUB';
  }
  if (slug === 'graham-land') {
    if (tier === 'pilot') return 'REMOTE LAB';
    if (tier === 'semi') return 'TWIN STUDIO';
    return 'POLAR ED HUB';
  }
  if (tier === 'pilot') return 'PILOT';
  if (tier === 'semi') return 'SEMI';
  return 'FULL';
}
