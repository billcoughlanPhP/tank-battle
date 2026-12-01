/**
 * Projectile - Visual representation of a shot
 *
 * Note: Damage is hitscan (instant), but projectile exists
 * for a few ticks for visual effect
 */

export interface ProjectileState {
  id: string;
  path: Array<{ x: number; y: number }>;
  hitPosition: { x: number; y: number };
  hitType: 'tank' | 'obstacle' | 'terrain' | 'none';
  ticksRemaining: number;
  tankId: string;
}

let projectileIdCounter = 0;

export function createProjectile(
  tankId: string,
  path: Array<{ x: number; y: number }>,
  hitPosition: { x: number; y: number },
  hitType: 'tank' | 'obstacle' | 'terrain' | 'none',
  displayTicks: number = 3
): ProjectileState {
  return {
    id: `proj-${projectileIdCounter++}`,
    path,
    hitPosition,
    hitType,
    ticksRemaining: displayTicks,
    tankId,
  };
}
