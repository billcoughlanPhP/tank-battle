// === CONFIG ===
export const CELL_SIZE = 28;
export const CANVAS_PADDING = 5;

// Default colors - will be overridden by tank.color from server
export const DEFAULT_TANK_NAMES = ['ALPHA', 'BRAVO', 'CHARLIE', 'DELTA', 'ECHO', 'FOXTROT'];
export const DEFAULT_TANK_COLORS = ['#4ecca3', '#e94560', '#ffd93d', '#a855f7', '#00bfff', '#ff6b35'];

export const COLORS = {
  background: '#2a3a2a',
  gridLine: '#3a4a3a',
  gridDot: '#4a5a4a',
  obstacle: '#5a6a7a',
  obstacleBorder: '#7a8a9a',

  // Tank fallbacks (used in demo mode)
  tank1Body: '#4ecca3',
  tank1Dark: '#2d8a6e',
  tank1Light: '#7fffd4',
  tank1Vision: 'rgba(78, 204, 163, 0.12)',
  tank1VisionBorder: 'rgba(78, 204, 163, 0.4)',

  tank2Body: '#e94560',
  tank2Dark: '#a33045',
  tank2Light: '#ff6b8a',
  tank2Vision: 'rgba(233, 69, 96, 0.12)',
  tank2VisionBorder: 'rgba(233, 69, 96, 0.4)',

  bothVision: 'rgba(168, 85, 247, 0.15)',
  fog: 'rgba(0, 0, 0, 0.7)',

  powerupHealth: '#4ecca3',
  powerupShield: '#00bfff',
  powerupSpeed: '#a855f7',
  powerupRapidfire: '#ffd93d',
  powerupEmp: '#ff4444',

  projectile: '#ffffff',
  explosion: '#ff6b35',
  muzzleFlash: '#ffff00',
};

// Cache for tank color lookups
const tankColorCache = new Map();

/**
 * Generate color variants from hex color
 * @param {string} hexColor - Hex color like '#4ecca3'
 * @returns {{ body: string, dark: string, light: string, vision: string, visionBorder: string }}
 */
export function getTankColorsFromHex(hexColor) {
  const r = parseInt(hexColor.slice(1, 3), 16);
  const g = parseInt(hexColor.slice(3, 5), 16);
  const b = parseInt(hexColor.slice(5, 7), 16);

  // Dark variant (60% brightness)
  const dark = `rgb(${Math.floor(r * 0.6)}, ${Math.floor(g * 0.6)}, ${Math.floor(b * 0.6)})`;

  // Light variant (130% brightness, capped at 255)
  const light = `rgb(${Math.min(255, Math.floor(r * 1.3))}, ${Math.min(255, Math.floor(g * 1.3))}, ${Math.min(255, Math.floor(b * 1.3))})`;

  // Vision cone colors
  const vision = `rgba(${r}, ${g}, ${b}, 0.12)`;
  const visionBorder = `rgba(${r}, ${g}, ${b}, 0.4)`;

  return { body: hexColor, dark, light, vision, visionBorder };
}

/**
 * Get tank colors - uses tank.color if available, otherwise fallback
 * @param {object} tank - Tank object with optional .color property
 * @returns {{ body: string, dark: string, light: string, vision: string, visionBorder: string }}
 */
export function getTankColors(tank) {
  // Use tank.color from server if available
  if (tank.color) {
    if (!tankColorCache.has(tank.color)) {
      tankColorCache.set(tank.color, getTankColorsFromHex(tank.color));
    }
    return tankColorCache.get(tank.color);
  }

  // Fallback to hardcoded colors for legacy/demo mode
  if (tank.id === 'tank1') {
    return {
      body: COLORS.tank1Body,
      dark: COLORS.tank1Dark,
      light: COLORS.tank1Light,
      vision: COLORS.tank1Vision,
      visionBorder: COLORS.tank1VisionBorder,
    };
  }
  return {
    body: COLORS.tank2Body,
    dark: COLORS.tank2Dark,
    light: COLORS.tank2Light,
    vision: COLORS.tank2Vision,
    visionBorder: COLORS.tank2VisionBorder,
  };
}

/**
 * Clear the tank color cache (useful for testing)
 */
export function clearTankColorCache() {
  tankColorCache.clear();
}
