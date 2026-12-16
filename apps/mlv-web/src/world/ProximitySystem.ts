import type { WorldInteractable } from './types';

/** Same-floor band. A 4 cm plate still matches. A 0.62 m raised room does not match the ground. */
export const SAME_FLOOR_VERTICAL = 0.45;

export function nearestInteractable(
  pos: [number, number, number],
  items: WorldInteractable[],
  radius = 1.6,
  maxVertical = SAME_FLOOR_VERTICAL,
): WorldInteractable | null {
  let best: WorldInteractable | null = null;
  let bestD = radius;
  for (const it of items) {
    const dx = it.position[0] - pos[0];
    const dy = it.position[1] - pos[1];
    const dz = it.position[2] - pos[2];
    if (Math.abs(dy) > maxVertical) continue;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d <= bestD) {
      bestD = d;
      best = it;
    }
  }
  return best;
}
