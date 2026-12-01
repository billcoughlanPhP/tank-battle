/**
 * Grid - The game battlefield
 *
 * Features:
 * - Obstacle placement
 * - Power-up spawning
 * - Collision detection
 * - Line of sight calculation
 */

export enum CellType {
  Empty = 0,
  Obstacle = 1,
}

export enum Elevation {
  Low = 0,      // Valley/depression
  Normal = 1,   // Ground level
  High = 2,     // Hill/elevated
}

export type PowerUpType = 'health' | 'shield' | 'speed' | 'rapidfire' | 'emp';

export interface PowerUp {
  id: string;
  type: PowerUpType;
  x: number;
  y: number;
  amount: number; // For health: HP amount. For others: duration in seconds
}

export interface GridConfig {
  width: number;
  height: number;
  obstacleCount: number;
  powerUpSpawnInterval: number; // Seconds between spawns
  maxPowerUps: number;
}

export const DEFAULT_GRID_CONFIG: GridConfig = {
  width: 30,
  height: 30,
  obstacleCount: 20,        // More obstacles = pathfinding challenge
  powerUpSpawnInterval: 6,  // More power-ups on bigger map
  maxPowerUps: 8,
};

export interface VisibleEntity {
  type: 'tank' | 'obstacle' | 'powerup';
  x: number;
  y: number;
  data?: any;
}

export interface GridState {
  width: number;
  height: number;
  cells: CellType[][];
  elevation: Elevation[][];  // Height map: 0=low, 1=normal, 2=high
  powerUps: PowerUp[];
}

export class Grid {
  public readonly width: number;
  public readonly height: number;
  private cells: CellType[][];
  private elevation: Elevation[][];
  private powerUps: Map<string, PowerUp> = new Map();
  private config: GridConfig;
  private powerUpIdCounter: number = 0;
  private timeSinceLastSpawn: number = 0;

  constructor(config: Partial<GridConfig> = {}) {
    this.config = { ...DEFAULT_GRID_CONFIG, ...config };
    this.width = this.config.width;
    this.height = this.config.height;

    // Initialize empty grid
    this.cells = Array(this.height)
      .fill(null)
      .map(() => Array(this.width).fill(CellType.Empty));

    // Initialize elevation (all normal by default)
    this.elevation = Array(this.height)
      .fill(null)
      .map(() => Array(this.width).fill(Elevation.Normal));

    // Generate terrain with hills and valleys
    this.generateTerrain();
  }

  /**
   * Generate terrain with hills (high) and valleys (low)
   * Rules:
   * - Small clusters (radius 1-2)
   * - Minimum 4 cells apart (for tank passage)
   * - More features, but smaller
   * - Keep spawn areas (corners) clear
   */
  private generateTerrain(): void {
    const minSpacing = 4; // Minimum gap between terrain features for tank passage
    const spawnClearance = 6; // Keep corners clear for tank spawns
    const placedFeatures: Array<{ x: number; y: number; type: 'hill' | 'valley' }> = [];

    // Helper: Check if position is far enough from existing features and spawn points
    const canPlace = (cx: number, cy: number): boolean => {
      // Check spawn corners (top-left, bottom-right typically)
      const corners = [
        { x: 0, y: 0 },
        { x: this.width - 1, y: 0 },
        { x: 0, y: this.height - 1 },
        { x: this.width - 1, y: this.height - 1 },
      ];
      for (const corner of corners) {
        const dist = Math.sqrt((cx - corner.x) ** 2 + (cy - corner.y) ** 2);
        if (dist < spawnClearance) return false;
      }

      // Check distance from other features
      for (const feature of placedFeatures) {
        const dist = Math.sqrt((cx - feature.x) ** 2 + (cy - feature.y) ** 2);
        if (dist < minSpacing + 2) return false; // +2 for feature radius
      }
      return true;
    };

    // Place a feature with random shape
    const placeFeature = (cx: number, cy: number, elevation: Elevation): void => {
      const shapeType = Math.floor(Math.random() * 4); // 0-3

      if (shapeType === 0) {
        // Circle (small)
        const radius = 1 + Math.floor(Math.random() * 2);
        for (let y = cy - radius; y <= cy + radius; y++) {
          for (let x = cx - radius; x <= cx + radius; x++) {
            if (y >= 0 && y < this.height && x >= 0 && x < this.width) {
              const dist = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);
              if (dist <= radius) {
                this.elevation[y][x] = elevation;
              }
            }
          }
        }
      } else if (shapeType === 1) {
        // Rectangle (horizontal or vertical)
        const horizontal = Math.random() > 0.5;
        const length = 3 + Math.floor(Math.random() * 3); // 3-5
        const width = 1 + Math.floor(Math.random() * 2);  // 1-2
        const halfL = Math.floor(length / 2);
        const halfW = Math.floor(width / 2);

        for (let dy = -halfW; dy <= halfW; dy++) {
          for (let dx = -halfL; dx <= halfL; dx++) {
            const x = cx + (horizontal ? dx : dy);
            const y = cy + (horizontal ? dy : dx);
            if (y >= 0 && y < this.height && x >= 0 && x < this.width) {
              this.elevation[y][x] = elevation;
            }
          }
        }
      } else if (shapeType === 2) {
        // L-shape
        const size = 2 + Math.floor(Math.random() * 2); // 2-3
        const rotation = Math.floor(Math.random() * 4); // 0-3

        for (let i = 0; i < size; i++) {
          // Horizontal part
          let x1 = cx + i, y1 = cy;
          // Vertical part
          let x2 = cx, y2 = cy + i;

          // Rotate based on rotation value
          if (rotation === 1) { x1 = cx - i; x2 = cx; y2 = cy - i; }
          else if (rotation === 2) { x1 = cx - i; y1 = cy; x2 = cx; y2 = cy - i; }
          else if (rotation === 3) { x1 = cx + i; y2 = cy - i; }

          if (y1 >= 0 && y1 < this.height && x1 >= 0 && x1 < this.width) {
            this.elevation[y1][x1] = elevation;
          }
          if (y2 >= 0 && y2 < this.height && x2 >= 0 && x2 < this.width) {
            this.elevation[y2][x2] = elevation;
          }
        }
      } else {
        // Arc / half-circle
        const radius = 2 + Math.floor(Math.random() * 2); // 2-3
        const startAngle = Math.random() * Math.PI * 2;
        const arcLength = Math.PI * (0.5 + Math.random() * 0.5); // 90-180 degrees

        for (let angle = startAngle; angle < startAngle + arcLength; angle += 0.2) {
          for (let r = radius - 1; r <= radius; r++) {
            const x = Math.round(cx + Math.cos(angle) * r);
            const y = Math.round(cy + Math.sin(angle) * r);
            if (y >= 0 && y < this.height && x >= 0 && x < this.width) {
              this.elevation[y][x] = elevation;
            }
          }
        }
      }
    };

    // Try to place hills (various shapes)
    const hillAttempts = 30;
    const targetHills = 5 + Math.floor(Math.random() * 3);
    let hillsPlaced = 0;

    for (let i = 0; i < hillAttempts && hillsPlaced < targetHills; i++) {
      const cx = 4 + Math.floor(Math.random() * (this.width - 8));
      const cy = 4 + Math.floor(Math.random() * (this.height - 8));

      if (canPlace(cx, cy)) {
        placeFeature(cx, cy, Elevation.High);
        placedFeatures.push({ x: cx, y: cy, type: 'hill' });
        hillsPlaced++;
      }
    }

    // Try to place valleys (various shapes)
    const valleyAttempts = 20;
    const targetValleys = 3 + Math.floor(Math.random() * 2);
    let valleysPlaced = 0;

    for (let i = 0; i < valleyAttempts && valleysPlaced < targetValleys; i++) {
      const cx = 4 + Math.floor(Math.random() * (this.width - 8));
      const cy = 4 + Math.floor(Math.random() * (this.height - 8));

      if (canPlace(cx, cy)) {
        placeFeature(cx, cy, Elevation.Low);
        placedFeatures.push({ x: cx, y: cy, type: 'valley' });
        valleysPlaced++;
      }
    }
  }

  /**
   * Get elevation at a position
   */
  getElevationAt(x: number, y: number): Elevation {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || ix >= this.width || iy < 0 || iy >= this.height) {
      return Elevation.Normal;
    }
    return this.elevation[iy][ix];
  }

  // --- Setup ---

  /**
   * Generate random obstacles, avoiding spawn zones
   */
  generateObstacles(spawnPositions: Array<{ x: number; y: number }>): void {
    const safeZoneRadius = 3;
    let placed = 0;

    while (placed < this.config.obstacleCount) {
      const x = Math.floor(Math.random() * this.width);
      const y = Math.floor(Math.random() * this.height);

      // Check if in safe zone around spawn points
      const inSafeZone = spawnPositions.some(
        (spawn) => Math.abs(spawn.x - x) < safeZoneRadius && Math.abs(spawn.y - y) < safeZoneRadius
      );

      if (!inSafeZone && this.cells[y][x] === CellType.Empty) {
        this.cells[y][x] = CellType.Obstacle;
        placed++;
      }
    }
  }

  /**
   * Get spawn positions for two tanks (opposite corners) - legacy method
   */
  getSpawnPositions(): [{ x: number; y: number }, { x: number; y: number }] {
    return [
      { x: 2, y: 2 },
      { x: this.width - 3, y: this.height - 3 },
    ];
  }

  /**
   * Get spawn positions for N tanks (distributed around edges)
   */
  getSpawnPositionsForPlayers(count: number): Array<{ x: number; y: number; angle: number }> {
    const margin = 3;
    const positions: Array<{ x: number; y: number; angle: number }> = [];

    // Predefined spawn positions around the map edges
    // Each position has an angle pointing toward center
    const spawnPoints = [
      { x: margin, y: margin, angle: 135 },                           // Top-left, face SE
      { x: this.width - margin, y: this.height - margin, angle: 315 }, // Bottom-right, face NW
      { x: this.width - margin, y: margin, angle: 225 },               // Top-right, face SW
      { x: margin, y: this.height - margin, angle: 45 },               // Bottom-left, face NE
      { x: Math.floor(this.width / 2), y: margin, angle: 180 },        // Top-center, face S
      { x: Math.floor(this.width / 2), y: this.height - margin, angle: 0 }, // Bottom-center, face N
    ];

    for (let i = 0; i < Math.min(count, 6); i++) {
      positions.push(spawnPoints[i]);
    }

    return positions;
  }

  // --- Power-Ups ---

  /**
   * Tick power-up spawning
   */
  tickPowerUps(deltaTime: number): PowerUp | null {
    this.timeSinceLastSpawn += deltaTime;

    if (
      this.timeSinceLastSpawn >= this.config.powerUpSpawnInterval &&
      this.powerUps.size < this.config.maxPowerUps
    ) {
      this.timeSinceLastSpawn = 0;
      return this.spawnRandomPowerUp();
    }

    return null;
  }

  private spawnRandomPowerUp(): PowerUp | null {
    // Find empty cell
    const emptyCells: Array<{ x: number; y: number }> = [];
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (this.cells[y][x] === CellType.Empty && !this.getPowerUpAt(x, y)) {
          emptyCells.push({ x, y });
        }
      }
    }

    if (emptyCells.length === 0) return null;

    const pos = emptyCells[Math.floor(Math.random() * emptyCells.length)];

    // Weighted random selection - health is more common
    const typeWeights: Array<{ type: PowerUpType; weight: number; amount: number }> = [
      { type: 'health', weight: 30, amount: 30 },      // 30 HP heal
      { type: 'shield', weight: 20, amount: 10 },      // 10 sec shield
      { type: 'speed', weight: 20, amount: 8 },        // 8 sec speed boost
      { type: 'rapidfire', weight: 15, amount: 8 },    // 8 sec rapid fire
      { type: 'emp', weight: 15, amount: 3 },          // 3 sec EMP (applies to enemy)
    ];

    const totalWeight = typeWeights.reduce((sum, t) => sum + t.weight, 0);
    let random = Math.random() * totalWeight;

    let selected = typeWeights[0];
    for (const tw of typeWeights) {
      random -= tw.weight;
      if (random <= 0) {
        selected = tw;
        break;
      }
    }

    const powerUp: PowerUp = {
      id: `powerup-${this.powerUpIdCounter++}`,
      type: selected.type,
      x: pos.x,
      y: pos.y,
      amount: selected.amount,
    };

    this.powerUps.set(powerUp.id, powerUp);
    return powerUp;
  }

  getPowerUpAt(x: number, y: number): PowerUp | null {
    for (const powerUp of this.powerUps.values()) {
      if (Math.floor(powerUp.x) === Math.floor(x) && Math.floor(powerUp.y) === Math.floor(y)) {
        return powerUp;
      }
    }
    return null;
  }

  collectPowerUp(id: string): PowerUp | null {
    const powerUp = this.powerUps.get(id);
    if (powerUp) {
      this.powerUps.delete(id);
      return powerUp;
    }
    return null;
  }

  // --- Collision Detection ---

  /**
   * Check if a position is valid (in bounds and not blocked)
   */
  isValidPosition(x: number, y: number, tankRadius: number = 0.4): boolean {
    // Check bounds
    if (x - tankRadius < 0 || x + tankRadius >= this.width) return false;
    if (y - tankRadius < 0 || y + tankRadius >= this.height) return false;

    // Check cell collision (check all cells the tank might touch)
    const minCellX = Math.floor(x - tankRadius);
    const maxCellX = Math.floor(x + tankRadius);
    const minCellY = Math.floor(y - tankRadius);
    const maxCellY = Math.floor(y + tankRadius);

    for (let cy = minCellY; cy <= maxCellY; cy++) {
      for (let cx = minCellX; cx <= maxCellX; cx++) {
        if (cy >= 0 && cy < this.height && cx >= 0 && cx < this.width) {
          if (this.cells[cy][cx] === CellType.Obstacle) {
            return false;
          }
        }
      }
    }

    return true;
  }

  /**
   * Check if movement from one position to another is valid
   */
  validateMove(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    tankRadius: number = 0.4
  ): { valid: boolean; x: number; y: number } {
    if (this.isValidPosition(toX, toY, tankRadius)) {
      return { valid: true, x: toX, y: toY };
    }

    // Try to slide along walls
    if (this.isValidPosition(toX, fromY, tankRadius)) {
      return { valid: true, x: toX, y: fromY };
    }
    if (this.isValidPosition(fromX, toY, tankRadius)) {
      return { valid: true, x: fromX, y: toY };
    }

    return { valid: false, x: fromX, y: fromY };
  }

  // --- Line of Sight ---

  /**
   * Calculate what a tank can see from its position
   * Takes elevation into account - tanks on higher ground see further,
   * while hills and elevated terrain block vision from lower positions
   */
  calculateVisibility(
    tankX: number,
    tankY: number,
    turretAngle: number,
    viewRange: number,
    viewAngle: number,
    otherTanks: Array<{ id: string; x: number; y: number; alive: boolean }>
  ): {
    visibleCells: Set<string>;
    visibleEntities: VisibleEntity[];
  } {
    const visibleCells = new Set<string>();
    const visibleEntities: VisibleEntity[] = [];

    // Get observer's elevation for line-of-sight calculations
    const observerElevation = this.getElevationAt(tankX, tankY);

    // Cast rays within view cone
    const halfAngle = viewAngle / 2;
    const rayCount = Math.ceil(viewAngle / 2); // One ray per 2 degrees

    for (let i = 0; i <= rayCount; i++) {
      const angle = turretAngle - halfAngle + (viewAngle * i) / rayCount;
      this.castRay(tankX, tankY, angle, viewRange, visibleCells, observerElevation);
    }

    // Check which entities are in visible cells
    for (const tank of otherTanks) {
      if (!tank.alive) continue;
      const cellKey = `${Math.floor(tank.x)},${Math.floor(tank.y)}`;
      if (visibleCells.has(cellKey)) {
        visibleEntities.push({
          type: 'tank',
          x: tank.x,
          y: tank.y,
          data: { id: tank.id },
        });
      }
    }

    for (const powerUp of this.powerUps.values()) {
      const cellKey = `${Math.floor(powerUp.x)},${Math.floor(powerUp.y)}`;
      if (visibleCells.has(cellKey)) {
        visibleEntities.push({
          type: 'powerup',
          x: powerUp.x,
          y: powerUp.y,
          data: powerUp,
        });
      }
    }

    return { visibleCells, visibleEntities };
  }

  /**
   * Cast a single ray and mark visible cells
   * Now includes elevation-based line of sight blocking:
   * - Higher elevation blocks view from lower positions
   * - Tanks on hills can see over normal and low terrain
   */
  private castRay(
    startX: number,
    startY: number,
    angleDeg: number,
    maxDistance: number,
    visibleCells: Set<string>,
    observerElevation: Elevation
  ): void {
    const angleRad = ((angleDeg - 90) * Math.PI) / 180; // -90 because 0° is North
    const dx = Math.cos(angleRad);
    const dy = Math.sin(angleRad);

    let x = startX;
    let y = startY;
    let distance = 0;
    const step = 0.5; // Step size for ray marching

    // Track the highest elevation encountered so far (for realistic occlusion)
    let maxElevationSeen = observerElevation;

    while (distance < maxDistance) {
      const cellX = Math.floor(x);
      const cellY = Math.floor(y);

      // Check bounds
      if (cellX < 0 || cellX >= this.width || cellY < 0 || cellY >= this.height) {
        break;
      }

      const cellElevation = this.elevation[cellY][cellX];

      // Elevation-based blocking:
      // If we encounter terrain higher than what we've seen AND higher than observer,
      // it blocks further vision
      if (cellElevation > observerElevation && cellElevation > maxElevationSeen) {
        // Mark this elevated cell as visible (we can see the hill itself)
        visibleCells.add(`${cellX},${cellY}`);
        // But stop the ray here - can't see past the hill
        break;
      }

      // Track the highest point along the ray
      if (cellElevation > maxElevationSeen) {
        maxElevationSeen = cellElevation;
      }

      visibleCells.add(`${cellX},${cellY}`);

      // Check for obstacle (buildings/structures always block)
      if (this.cells[cellY][cellX] === CellType.Obstacle) {
        break;
      }

      x += dx * step;
      y += dy * step;
      distance += step;
    }
  }

  /**
   * Check if there's line of sight between two points (for projectiles)
   * Now includes elevation-based blocking - projectiles can't fly through hills
   */
  hasLineOfSight(x1: number, y1: number, x2: number, y2: number): boolean {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const steps = Math.ceil(distance * 2);

    // Get elevation at start and end points
    const startElevation = this.getElevationAt(x1, y1);
    const endElevation = this.getElevationAt(x2, y2);
    // Projectile travels at the higher of the two elevations
    const projectileElevation = Math.max(startElevation, endElevation);

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = x1 + dx * t;
      const y = y1 + dy * t;
      const cellX = Math.floor(x);
      const cellY = Math.floor(y);

      if (cellX < 0 || cellX >= this.width || cellY < 0 || cellY >= this.height) {
        return false;
      }

      if (this.cells[cellY][cellX] === CellType.Obstacle) {
        return false;
      }

      // Check elevation blocking - terrain higher than projectile path blocks it
      const cellElevation = this.elevation[cellY][cellX];
      if (cellElevation > projectileElevation) {
        return false;
      }
    }

    return true;
  }

  // --- Projectile Collision ---

  /**
   * Trace a projectile path and return hit info
   * Now includes elevation-based blocking - projectiles hit terrain that's higher than them
   */
  traceProjectile(
    startX: number,
    startY: number,
    angleDeg: number,
    maxDistance: number,
    tanks: Array<{ id: string; x: number; y: number; alive: boolean }>
  ): {
    hit: boolean;
    hitType: 'tank' | 'obstacle' | 'terrain' | 'none';
    hitPosition: { x: number; y: number };
    hitTankId?: string;
    path: Array<{ x: number; y: number }>;
  } {
    const angleRad = ((angleDeg - 90) * Math.PI) / 180;
    const dx = Math.cos(angleRad);
    const dy = Math.sin(angleRad);

    let x = startX;
    let y = startY;
    let distance = 0;
    const step = 0.2;
    const path: Array<{ x: number; y: number }> = [];
    const tankHitRadius = 0.5;

    // Projectile travels at the elevation of its starting position
    const projectileElevation = this.getElevationAt(startX, startY);

    while (distance < maxDistance) {
      path.push({ x, y });

      const cellX = Math.floor(x);
      const cellY = Math.floor(y);

      // Check bounds
      if (cellX < 0 || cellX >= this.width || cellY < 0 || cellY >= this.height) {
        return { hit: false, hitType: 'none', hitPosition: { x, y }, path };
      }

      // Check obstacle hit (buildings always block)
      if (this.cells[cellY][cellX] === CellType.Obstacle) {
        return { hit: true, hitType: 'obstacle', hitPosition: { x, y }, path };
      }

      // Check terrain elevation hit - projectile hits terrain higher than its flight path
      const cellElevation = this.elevation[cellY][cellX];
      if (cellElevation > projectileElevation) {
        return { hit: true, hitType: 'terrain', hitPosition: { x, y }, path };
      }

      // Check tank hit
      for (const tank of tanks) {
        if (!tank.alive) continue;
        const dist = Math.sqrt((tank.x - x) ** 2 + (tank.y - y) ** 2);
        if (dist < tankHitRadius) {
          return {
            hit: true,
            hitType: 'tank',
            hitPosition: { x: tank.x, y: tank.y },
            hitTankId: tank.id,
            path,
          };
        }
      }

      x += dx * step;
      y += dy * step;
      distance += step;
    }

    return { hit: false, hitType: 'none', hitPosition: { x, y }, path };
  }

  // --- State Export ---

  getState(): GridState {
    return {
      width: this.width,
      height: this.height,
      cells: this.cells.map((row) => [...row]),
      elevation: this.elevation.map((row) => [...row]),
      powerUps: Array.from(this.powerUps.values()),
    };
  }

  getCellAt(x: number, y: number): CellType {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) {
      return CellType.Obstacle; // Out of bounds = obstacle
    }
    return this.cells[Math.floor(y)][Math.floor(x)];
  }
}
