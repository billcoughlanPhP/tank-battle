/**
 * Tank - Represents a player's tank in the game
 *
 * Features:
 * - Separate chassis and turret rotation
 * - Health points
 * - Fire cooldown
 * - Visibility/scan capability
 */

export interface TankConfig {
  maxHp: number;
  moveSpeed: number;           // Grid units per second
  chassisRotationSpeed: number; // Degrees per second
  turretRotationSpeed: number;  // Degrees per second
  fireCooldown: number;         // Seconds between shots
  viewRange: number;            // Grid units
  viewAngle: number;            // Degrees (cone of vision)
}

export const DEFAULT_TANK_CONFIG: TankConfig = {
  maxHp: 100,
  moveSpeed: 3,                 // 3 tiles per second
  chassisRotationSpeed: 120,    // Faster turning
  turretRotationSpeed: 240,     // Fast turret
  fireCooldown: 0.8,            // Slightly faster shooting
  viewRange: 20,                // Can see 20 tiles - long range!
  viewAngle: 45,                // 45 degree cone - realistic frontal view
};

export interface ActiveEffects {
  shield: number;      // Remaining seconds (blocks next hit)
  speedBoost: number;  // Remaining seconds (1.5x speed)
  rapidFire: number;   // Remaining seconds (2x fire rate)
  empDisabled: number; // Remaining seconds (can't rotate turret)
}

export interface TankState {
  id: string;
  registered?: boolean;
  name: string;                   // Display name (bot name)
  color: string;                  // Hex color from lobby
  x: number;
  y: number;
  chassisRotation: number;      // 0-360, 0 = North
  turretRotation: number;       // 0-360, relative to chassis
  hp: number;
  alive: boolean;
  fireCooldownRemaining: number;
  effects: ActiveEffects;
}

export type MoveDirection = 'forward' | 'backward';
export type RotateDirection = 'left' | 'right';

export class Tank {
  public readonly id: string;
  public registered?: boolean;
  public name: string;
  public color: string;
  public x: number;
  public y: number;
  public chassisRotation: number;
  public turretRotation: number;
  public hp: number;
  public alive: boolean;
  public fireCooldownRemaining: number;
  public effects: ActiveEffects;

  private config: TankConfig;

  // Pending commands (executed on next tick)
  private pendingMove: MoveDirection | null = null;
  private pendingChassisRotate: RotateDirection | null = null;
  private pendingTurretRotate: number | null = null; // Target angle
  private pendingFire: boolean = false;

  constructor(id: string, x: number, y: number, name: string = id, color: string = '#ffffff', config: Partial<TankConfig> = {}) {
    this.id = id;
    this.name = name;
    this.color = color;
    this.x = x;
    this.y = y;
    this.chassisRotation = 0;
    this.turretRotation = 0;
    this.config = { ...DEFAULT_TANK_CONFIG, ...config };
    this.hp = this.config.maxHp;
    this.alive = true;
    this.fireCooldownRemaining = 0;
    this.effects = {
      shield: 0,
      speedBoost: 0,
      rapidFire: 0,
      empDisabled: 0,
    };
  }

  // --- Command Queue (called by API) ---

  queueMove(direction: MoveDirection): void {
    if (!this.alive) return;
    this.pendingMove = direction;
  }

  queueChassisRotate(direction: RotateDirection): void {
    if (!this.alive) return;
    this.pendingChassisRotate = direction;
  }

  queueTurretRotate(targetAngle: number): void {
    if (!this.alive) return;
    // Normalize to 0-360
    this.pendingTurretRotate = ((targetAngle % 360) + 360) % 360;
  }

  queueFire(): boolean {
    if (!this.alive) return false;
    if (this.fireCooldownRemaining > 0) return false;
    this.pendingFire = true;
    return true;
  }

  // --- Tick Processing ---

  /**
   * Process one game tick
   * @param deltaTime - Time since last tick in seconds
   * @returns FireEvent if tank fired this tick, null otherwise
   */
  tick(deltaTime: number): FireEvent | null {
    if (!this.alive) return null;

    // Update effect timers
    this.effects.shield = Math.max(0, this.effects.shield - deltaTime);
    this.effects.speedBoost = Math.max(0, this.effects.speedBoost - deltaTime);
    this.effects.rapidFire = Math.max(0, this.effects.rapidFire - deltaTime);
    this.effects.empDisabled = Math.max(0, this.effects.empDisabled - deltaTime);

    // Update cooldowns (rapid fire = 2x faster)
    if (this.fireCooldownRemaining > 0) {
      const cooldownRate = this.effects.rapidFire > 0 ? 2 : 1;
      this.fireCooldownRemaining = Math.max(0, this.fireCooldownRemaining - deltaTime * cooldownRate);
    }

    // Process chassis rotation
    if (this.pendingChassisRotate) {
      const rotationAmount = this.config.chassisRotationSpeed * deltaTime;
      if (this.pendingChassisRotate === 'left') {
        this.chassisRotation = (this.chassisRotation - rotationAmount + 360) % 360;
      } else {
        this.chassisRotation = (this.chassisRotation + rotationAmount) % 360;
      }
      this.pendingChassisRotate = null;
    }

    // Process turret rotation (blocked by EMP)
    if (this.pendingTurretRotate !== null && this.effects.empDisabled <= 0) {
      const currentAbsolute = (this.chassisRotation + this.turretRotation) % 360;
      const target = this.pendingTurretRotate;
      const diff = this.shortestRotation(currentAbsolute, target);
      const maxRotation = this.config.turretRotationSpeed * deltaTime;

      if (Math.abs(diff) <= maxRotation) {
        // Reached target
        this.turretRotation = (target - this.chassisRotation + 360) % 360;
        this.pendingTurretRotate = null;
      } else {
        // Rotate towards target
        const rotationAmount = Math.sign(diff) * maxRotation;
        this.turretRotation = (this.turretRotation + rotationAmount + 360) % 360;
      }
    } else if (this.effects.empDisabled > 0) {
      // Clear pending rotation if EMP'd
      this.pendingTurretRotate = null;
    }

    // Process movement (will be validated by Grid)
    let moveResult: { newX: number; newY: number } | null = null;
    if (this.pendingMove) {
      // Speed boost = 1.5x speed
      const speedMultiplier = this.effects.speedBoost > 0 ? 1.5 : 1;
      const moveAmount = this.config.moveSpeed * deltaTime * speedMultiplier;
      const radians = (this.chassisRotation - 90) * (Math.PI / 180); // -90 because 0° is North

      let dx = Math.cos(radians) * moveAmount;
      let dy = Math.sin(radians) * moveAmount;

      if (this.pendingMove === 'backward') {
        dx = -dx;
        dy = -dy;
      }

      moveResult = { newX: this.x + dx, newY: this.y + dy };
      this.pendingMove = null;
    }

    // Process fire
    let fireEvent: FireEvent | null = null;
    if (this.pendingFire && this.fireCooldownRemaining <= 0) {
      const absoluteTurretAngle = (this.chassisRotation + this.turretRotation) % 360;
      fireEvent = {
        tankId: this.id,
        x: this.x,
        y: this.y,
        angle: absoluteTurretAngle,
      };
      // Rapid fire = shorter cooldown
      const cooldownMultiplier = this.effects.rapidFire > 0 ? 0.5 : 1;
      this.fireCooldownRemaining = this.config.fireCooldown * cooldownMultiplier;
      this.pendingFire = false;
    }

    // Apply movement if provided (Grid will call applyMove after validation)
    if (moveResult) {
      // Store for Grid to validate and apply
      (this as any)._pendingPosition = moveResult;
    }

    return fireEvent;
  }

  /**
   * Apply validated movement (called by Grid after collision check)
   */
  applyMove(newX: number, newY: number): void {
    this.x = newX;
    this.y = newY;
  }

  /**
   * Get pending position for Grid validation
   */
  getPendingPosition(): { newX: number; newY: number } | null {
    return (this as any)._pendingPosition || null;
  }

  clearPendingPosition(): void {
    (this as any)._pendingPosition = null;
  }

  // --- Damage ---

  /**
   * Take damage. Returns true if damage was applied, false if blocked by shield.
   */
  takeDamage(amount: number): { damaged: boolean; shieldBlocked: boolean } {
    if (!this.alive) return { damaged: false, shieldBlocked: false };

    // Shield blocks one hit completely
    if (this.effects.shield > 0) {
      this.effects.shield = 0; // Shield consumed
      return { damaged: false, shieldBlocked: true };
    }

    this.hp = Math.max(0, this.hp - amount);
    if (this.hp <= 0) {
      this.alive = false;
    }
    return { damaged: true, shieldBlocked: false };
  }

  heal(amount: number): void {
    if (!this.alive) return;
    this.hp = Math.min(this.config.maxHp, this.hp + amount);
  }

  // --- Power-Up Effects ---

  applyShield(duration: number = 10): void {
    this.effects.shield = duration;
  }

  applySpeedBoost(duration: number = 8): void {
    this.effects.speedBoost = duration;
  }

  applyRapidFire(duration: number = 8): void {
    this.effects.rapidFire = duration;
  }

  applyEmp(duration: number = 3): void {
    this.effects.empDisabled = duration;
  }

  // --- Vision ---

  /**
   * Get the absolute turret angle (for calculating line of sight)
   */
  getAbsoluteTurretAngle(): number {
    return (this.chassisRotation + this.turretRotation) % 360;
  }

  getViewRange(): number {
    return this.config.viewRange;
  }

  getViewAngle(): number {
    return this.config.viewAngle;
  }

  // --- State Export ---

  getState(): TankState {
    return {
      id: this.id,
      ...(this.registered === undefined ? {} : { registered: this.registered }),
      name: this.name,
      color: this.color,
      x: this.x,
      y: this.y,
      chassisRotation: this.chassisRotation,
      turretRotation: this.turretRotation,
      hp: this.hp,
      alive: this.alive,
      fireCooldownRemaining: this.fireCooldownRemaining,
      effects: { ...this.effects },
    };
  }

  // --- Helpers ---

  private shortestRotation(from: number, to: number): number {
    const diff = to - from;
    if (diff > 180) return diff - 360;
    if (diff < -180) return diff + 360;
    return diff;
  }
}

export interface FireEvent {
  tankId: string;
  x: number;
  y: number;
  angle: number;
}
