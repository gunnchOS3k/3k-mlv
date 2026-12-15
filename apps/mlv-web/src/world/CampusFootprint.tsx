import { CAMPUS_SCENES } from '../three/architecture/scenes';

/** Compact plan of the arrival massing. It does not replace the walkable scene minimap. */
export default function CampusFootprint({
  slug,
  position,
}: {
  slug: string;
  position: [number, number, number];
}) {
  const scene = CAMPUS_SCENES[slug];
  if (!scene) return null;
  const mods = scene.modules.filter((item) => item.kind !== 'terrain');
  const xs = mods.flatMap((item) => [item.position[0] - item.size[0] / 2, item.position[0] + item.size[0] / 2, position[0]]);
  const zs = mods.flatMap((item) => [item.position[2] - item.size[2] / 2, item.position[2] + item.size[2] / 2, position[2]]);
  const minX = Math.min(...xs) - 1.2;
  const maxX = Math.max(...xs) + 1.2;
  const minZ = Math.min(...zs) - 1.2;
  const maxZ = Math.max(...zs) + 1.2;
  return (
    <svg
      data-campus-footprint={slug}
      viewBox={`${minX} ${minZ} ${maxX - minX} ${maxZ - minZ}`}
      aria-label={`${slug} planning-twin footprint`}
      style={{
        position: 'absolute', top: 8, right: 8, width: 132, height: 132,
        background: 'rgba(12,10,9,0.78)', borderRadius: 8, pointerEvents: 'none',
      }}
    >
      {mods.map((item) => (
        <rect
          key={item.id}
          x={item.position[0] - item.size[0] / 2}
          y={item.position[2] - item.size[2] / 2}
          width={item.size[0]}
          height={item.size[2]}
          fill={item.kind === 'truth_label' ? '#7f1d1d' : '#d6d3d1'}
          opacity={0.9}
        >
          <title>{item.trace || item.id}</title>
        </rect>
      ))}
      <circle cx={position[0]} cy={position[2]} r={0.35} fill="#f87171" />
    </svg>
  );
}
