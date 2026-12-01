/**
 * GameEngine - Main game orchestrator
 *
 * Responsibilities:
 * - Tick loop (10 ticks/second)
 * - Tank management
 * - Projectile processing
 * - Power-up collection
 * - Score tracking
 * - State broadcasting
 */

import { Tank, TankState, FireEvent, MoveDirection, RotateDirection } from './Tank';
import { Grid, GridState, GridConfig, PowerUp, VisibleEntity } from './Grid';
import { ProjectileState, createProjectile } from './Projectile';

export interface GameConfig {
  tickRate: number; // Ticks per second
  projectileDamage: number;
  projectileRange: number;
  respawnTime: number; // Seconds before respawn (0 = no respawn)
  winScore: number; // Score to win (0 = no win condition)
  matchDuration: number; // Seconds (0 = infinite)
}

export const DEFAULT_GAME_CONFIG: GameConfig = {
  tickRate: 10,
  projectileDamage: 25,
  projectileRange: 15,
  respawnTime: 5,
  winScore: 5,
  matchDuration: 180, // 3 minutes
};

export interface Score {
  [tankId: string]: number;
}

export interface TankStats {
  shotsFired: number;
  shotsHit: number;
  damageDealt: number;
  kills: number;
  deaths: number;
  powerUpsCollected: number;
  survivalTime: number; // Seconds alive during match
}

export interface MatchStats {
  [tankId: string]: TankStats;
}

export interface GameState {
  tick: number;
  gameId?: string;
  round?: number;
  timeRemaining: number;
  scoreLimit: number;
  status: 'waiting' | 'running' | 'stopped' | 'finished';
  demoMode: boolean;
  winner: string | null;
  tanks: TankState[];
  grid: GridState;
  projectiles: ProjectileState[];
  score: Score;
  events: GameEvent[];
  matchStats?: MatchStats; // Only populated when game is finished
}

export interface GameEvent {
  type: 'hit' | 'kill' | 'powerup' | 'spawn' | 'gameover';
  tick: number;
  data: any;
}

export interface SpectatorState extends GameState {
  visibility: {
    [tankId: string]: {
      visibleCells: string[];
    };
  };
}

type StateUpdateCallback = (state: SpectatorState) => void;

export class GameEngine {
  private config: GameConfig;
  private grid: Grid;
  private tanks: Map<string, Tank> = new Map();
  private projectiles: ProjectileState[] = [];
  private score: Score = {};
  private events: GameEvent[] = [];
  private tick: number = 0;
  private timeRemaining: number;
  private status: 'waiting' | 'running' | 'stopped' | 'finished' = 'waiting';
  private winner: string | null = null;
  private tickInterval: NodeJS.Timeout | null = null;
  private onStateUpdate: StateUpdateCallback | null = null;
  private respawnTimers: Map<string, number> = new Map();
  private demoMode: boolean = false;
  private onDemoRestart: (() => void) | null = null;
  private matchStats: MatchStats = {};
  private gameId?: string;
  private round = 1;
  private roundDuration = 0;

  constructor(config: Partial<GameConfig> = {}) {
    this.config = { ...DEFAULT_GAME_CONFIG, ...config };
    this.grid = new Grid();
    this.timeRemaining = this.config.matchDuration;
  }

  // --- Setup ---

  /**
   * Tank info for multiplayer setup
   */
  static readonly DEFAULT_COLORS = ['#4ecca3', '#e94560', '#ffd93d', '#a855f7', '#00bfff', '#ff6b35'];

  /**
   * Initialize a new game with two tanks (legacy - for backwards compatibility)
   */
  setup(tank1Id: string = 'tank1', tank2Id: string = 'tank2'): void {
    this.setupMultiplayer([
      { id: tank1Id, name: 'Alpha', color: GameEngine.DEFAULT_COLORS[0] },
      { id: tank2Id, name: 'Omega', color: GameEngine.DEFAULT_COLORS[1] },
    ]);
  }

  /**
   * Initialize a new game with N tanks (2-6 players)
   */
  setupMultiplayer(tanks: Array<{ id: string; name: string; color: string; registered?: boolean }>, gameId?: string): void {
    if (tanks.length < 2 || tanks.length > 6) {
      throw new Error('Game requires 2-6 players');
    }

    this.gameId = gameId;
    // Get spawn positions for all players
    const spawnPositions = this.grid.getSpawnPositionsForPlayers(tanks.length);

    // Generate obstacles avoiding all spawn zones
    const spawnZones = spawnPositions.map(s => ({ x: s.x, y: s.y }));
    this.grid.generateObstacles(spawnZones);

    // Create tanks at their spawn positions
    for (let i = 0; i < tanks.length; i++) {
      const tankInfo = tanks[i];
      const spawn = spawnPositions[i];

      const tank = new Tank(tankInfo.id, spawn.x, spawn.y, tankInfo.name, tankInfo.color);
      if (gameId) tank.registered = tankInfo.registered ?? false;
      tank.chassisRotation = spawn.angle;

      this.tanks.set(tankInfo.id, tank);
      this.score[tankInfo.id] = 0;
      this.matchStats[tankInfo.id] = this.createEmptyStats();
    }

    this.events.push({
      type: 'spawn',
      tick: this.tick,
      data: { tanks: tanks.map(t => t.id) },
    });
  }

  /**
   * Set callback for state updates
   */
  onUpdate(callback: StateUpdateCallback): void {
    this.onStateUpdate = callback;
  }

  // --- Game Control ---

  needsRegistration(tankId: string): boolean {
    return this.tanks.get(tankId)?.registered === false;
  }

  registerTank(tankId: string, name: string): 'ok' | 'invalid-slot' | 'already-registered' | 'duplicate-name' {
    const tank = this.tanks.get(tankId);
    if (!tank || tank.registered === undefined) return 'invalid-slot';
    if (tank.registered) return tank.name === name ? 'ok' : 'already-registered';
    if (this.status !== 'waiting') return 'invalid-slot';
    if ([...this.tanks.values()].some(other => other.registered && other.name.toLowerCase() === name.toLowerCase())) {
      return 'duplicate-name';
    }
    tank.name = name;
    tank.registered = true;
    return 'ok';
  }

  start(): boolean {
    if (this.status !== 'waiting') return false;
    if (this.gameId) {
      const players = [...this.tanks.values()].filter(tank => tank.registered);
      if (players.length < 2) return false;

      for (const [tankId, tank] of this.tanks) {
        if (tank.registered) continue;
        this.tanks.delete(tankId);
        delete this.score[tankId];
        delete this.matchStats[tankId];
      }
      const spawn = this.events.find(event => event.type === 'spawn');
      if (spawn) spawn.data.tanks = players.map(tank => tank.id);
      this.roundDuration = this.timeRemaining;
    }
    this.status = 'running';
    this.tickInterval = setInterval(() => this.processTick(), 1000 / this.config.tickRate);
    return true;
  }

  playAgain(): boolean {
    if (!this.gameId || this.status !== 'finished' || this.demoMode) return false;
    const players = [...this.tanks.values()].filter(tank => tank.registered);
    if (players.length < 2) return false;

    const gameId = this.gameId;
    const round = this.round + 1;
    const duration = this.roundDuration;
    this.reset();
    this.setupMultiplayer(players, gameId);
    this.round = round;
    this.setTime(duration);
    return this.start();
  }

  stop(): void {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }

  pause(): void {
    if (this.status !== 'running') return;
    this.stop();
    this.status = 'stopped';
  }

  resume(): void {
    if (this.status !== 'stopped') return;
    this.status = 'running';
    this.tickInterval = setInterval(() => this.processTick(), 1000 / this.config.tickRate);
  }

  setTime(seconds: number): void {
    if (this.status === 'waiting' || this.status === 'stopped') {
      this.timeRemaining = Math.max(0, Math.min(seconds, 3600)); // Max 1 hour
    }
  }

  setScoreLimit(limit: number): void {
    if (this.status === 'waiting' || this.status === 'stopped') {
      this.config.winScore = Math.max(1, Math.min(limit, 99)); // 1-99
    }
  }

  getScoreLimit(): number {
    return this.config.winScore;
  }

  private gridConfig: Partial<GridConfig> = {};

  /**
   * Set grid configuration for next reset/setup
   * Call this before reset() or setupMultiplayer()
   */
  setGridConfig(config: Partial<GridConfig>): void {
    this.gridConfig = config;
  }

  getGridConfig(): Partial<GridConfig> {
    return this.gridConfig;
  }

  reset(): void {
    this.stop();
    this.tanks.clear();
    this.gameId = undefined;
    this.round = 1;
    this.roundDuration = 0;
    this.projectiles = [];
    this.score = {};
    this.events = [];
    this.tick = 0;
    this.timeRemaining = this.config.matchDuration;
    this.status = 'waiting';
    this.winner = null;
    this.respawnTimers.clear();
    this.grid = new Grid(this.gridConfig);
    this.matchStats = {};
  }

  private createEmptyStats(): TankStats {
    return {
      shotsFired: 0,
      shotsHit: 0,
      damageDealt: 0,
      kills: 0,
      deaths: 0,
      powerUpsCollected: 0,
      survivalTime: 0,
    };
  }

  // --- Tank Commands (API Interface) ---

  tankMove(tankId: string, direction: MoveDirection): boolean {
    const tank = this.tanks.get(tankId);
    if (!tank || !tank.alive) return false;
    tank.queueMove(direction);
    return true;
  }

  tankRotateChassis(tankId: string, direction: RotateDirection): boolean {
    const tank = this.tanks.get(tankId);
    if (!tank || !tank.alive) return false;
    tank.queueChassisRotate(direction);
    return true;
  }

  tankRotateTurret(tankId: string, targetAngle: number): boolean {
    const tank = this.tanks.get(tankId);
    if (!tank || !tank.alive) return false;
    tank.queueTurretRotate(targetAngle);
    return true;
  }

  tankFire(tankId: string): boolean {
    const tank = this.tanks.get(tankId);
    if (!tank || !tank.alive) return false;
    return tank.queueFire();
  }

  /**
   * Get what a tank can currently see
   */
  tankScan(tankId: string): { visible: VisibleEntity[]; position: { x: number; y: number } } | null {
    const tank = this.tanks.get(tankId);
    if (!tank || !tank.alive) return null;

    const otherTanks = Array.from(this.tanks.values())
      .filter((t) => t.id !== tankId)
      .map((t) => ({ id: t.id, x: t.x, y: t.y, alive: t.alive }));

    const { visibleEntities } = this.grid.calculateVisibility(
      tank.x,
      tank.y,
      tank.getAbsoluteTurretAngle(),
      tank.getViewRange(),
      tank.getViewAngle(),
      otherTanks
    );

    return {
      visible: visibleEntities,
      position: { x: tank.x, y: tank.y },
    };
  }

  // --- Tick Processing ---

  private processTick(): void {
    if (this.status !== 'running') return;

    const deltaTime = 1 / this.config.tickRate;
    this.tick++;
    this.events = []; // Clear events from last tick

    // Update time (but not in demo mode - demo runs forever)
    if (this.config.matchDuration > 0 && !this.demoMode) {
      this.timeRemaining -= deltaTime;
      if (this.timeRemaining <= 0) {
        this.endGame();
        return;
      }
    }

    // Process respawn timers
    this.processRespawns(deltaTime);

    // Track survival time for alive tanks
    for (const tank of this.tanks.values()) {
      if (tank.alive && this.matchStats[tank.id]) {
        this.matchStats[tank.id].survivalTime += deltaTime;
      }
    }

    // Run demo bot AI if in demo mode
    this.processDemoBots();

    // Tick all tanks
    const fireEvents: FireEvent[] = [];
    for (const tank of this.tanks.values()) {
      const fireEvent = tank.tick(deltaTime);
      if (fireEvent) {
        fireEvents.push(fireEvent);
      }

      // Validate and apply movement
      const pending = tank.getPendingPosition();
      if (pending) {
        const result = this.grid.validateMove(tank.x, tank.y, pending.newX, pending.newY);
        if (result.valid) {
          tank.applyMove(result.x, result.y);
        }
        tank.clearPendingPosition();
      }

      // Check power-up collection
      if (tank.alive) {
        const powerUp = this.grid.getPowerUpAt(tank.x, tank.y);
        if (powerUp) {
          this.collectPowerUp(tank, powerUp);
        }
      }
    }

    // Process fire events
    for (const fireEvent of fireEvents) {
      // Track shot fired
      if (this.matchStats[fireEvent.tankId]) {
        this.matchStats[fireEvent.tankId].shotsFired++;
      }
      this.processFireEvent(fireEvent);
    }

    // Tick projectiles (visual decay)
    this.projectiles = this.projectiles
      .map((p) => ({ ...p, ticksRemaining: p.ticksRemaining - 1 }))
      .filter((p) => p.ticksRemaining > 0);

    // Tick power-up spawning
    const newPowerUp = this.grid.tickPowerUps(deltaTime);
    if (newPowerUp) {
      this.events.push({
        type: 'powerup',
        tick: this.tick,
        data: { action: 'spawn', powerUp: newPowerUp },
      });
    }

    // Check win condition
    if (this.config.winScore > 0) {
      for (const [tankId, score] of Object.entries(this.score)) {
        if (score >= this.config.winScore) {
          this.winner = tankId;
          this.endGame();
          return;
        }
      }
    }

    // Broadcast state
    this.broadcastState();
  }

  private processFireEvent(event: FireEvent): void {
    const shootingTank = this.tanks.get(event.tankId);
    if (!shootingTank) return;

    const otherTanks = Array.from(this.tanks.values())
      .filter((t) => t.id !== event.tankId)
      .map((t) => ({ id: t.id, x: t.x, y: t.y, alive: t.alive }));

    const result = this.grid.traceProjectile(
      event.x,
      event.y,
      event.angle,
      this.config.projectileRange,
      otherTanks
    );

    // Create visual projectile
    const projectile = createProjectile(event.tankId, result.path, result.hitPosition, result.hitType);
    this.projectiles.push(projectile);

    // Process hit (skip damage in demo mode - tanks are invulnerable)
    if (result.hit && result.hitType === 'tank' && result.hitTankId && !this.demoMode) {
      const hitTank = this.tanks.get(result.hitTankId);
      if (hitTank && hitTank.alive) {
        const damageResult = hitTank.takeDamage(this.config.projectileDamage);

        if (damageResult.shieldBlocked) {
          // Shield blocked the hit - still counts as a hit for accuracy
          if (this.matchStats[event.tankId]) {
            this.matchStats[event.tankId].shotsHit++;
          }
          this.events.push({
            type: 'hit',
            tick: this.tick,
            data: {
              shooter: event.tankId,
              target: result.hitTankId,
              damage: 0,
              blocked: true,
              position: result.hitPosition,
            },
          });
        } else if (damageResult.damaged) {
          // Track hit and damage
          if (this.matchStats[event.tankId]) {
            this.matchStats[event.tankId].shotsHit++;
            this.matchStats[event.tankId].damageDealt += this.config.projectileDamage;
          }
          this.events.push({
            type: 'hit',
            tick: this.tick,
            data: {
              shooter: event.tankId,
              target: result.hitTankId,
              damage: this.config.projectileDamage,
              blocked: false,
              position: result.hitPosition,
            },
          });

          // Check for kill
          if (!hitTank.alive) {
            this.score[event.tankId]++;
            // Track kill and death
            if (this.matchStats[event.tankId]) {
              this.matchStats[event.tankId].kills++;
            }
            if (this.matchStats[result.hitTankId]) {
              this.matchStats[result.hitTankId].deaths++;
            }
            this.events.push({
              type: 'kill',
              tick: this.tick,
              data: { killer: event.tankId, victim: result.hitTankId },
            });

            // Start respawn timer
            if (this.config.respawnTime > 0) {
              this.respawnTimers.set(result.hitTankId, this.config.respawnTime);
            }
          }
        }
      }
    }
  }

  private processRespawns(deltaTime: number): void {
    for (const [tankId, timeLeft] of this.respawnTimers.entries()) {
      const newTime = timeLeft - deltaTime;
      if (newTime <= 0) {
        this.respawnTank(tankId);
        this.respawnTimers.delete(tankId);
      } else {
        this.respawnTimers.set(tankId, newTime);
      }
    }
  }

  private respawnTank(tankId: string): void {
    const tank = this.tanks.get(tankId);
    if (!tank) return;

    // Find the tank's index to get its original spawn position
    const tankIds = Array.from(this.tanks.keys());
    const tankIndex = tankIds.indexOf(tankId);
    const spawnPositions = this.grid.getSpawnPositionsForPlayers(tankIds.length);
    const spawnPos = spawnPositions[tankIndex] || spawnPositions[0];

    tank.x = spawnPos.x;
    tank.y = spawnPos.y;
    tank.hp = 100;
    tank.alive = true;
    tank.chassisRotation = spawnPos.angle;
    tank.turretRotation = 0;

    this.events.push({
      type: 'spawn',
      tick: this.tick,
      data: { tank: tankId },
    });
  }

  private collectPowerUp(tank: Tank, powerUp: PowerUp): void {
    const collected = this.grid.collectPowerUp(powerUp.id);
    if (!collected) return;

    switch (powerUp.type) {
      case 'health':
        tank.heal(powerUp.amount);
        break;
      case 'shield':
        tank.applyShield(powerUp.amount);
        break;
      case 'speed':
        tank.applySpeedBoost(powerUp.amount);
        break;
      case 'rapidfire':
        tank.applyRapidFire(powerUp.amount);
        break;
      case 'emp':
        // EMP applies to the OTHER tank!
        for (const otherTank of this.tanks.values()) {
          if (otherTank.id !== tank.id && otherTank.alive) {
            otherTank.applyEmp(powerUp.amount);
            this.events.push({
              type: 'powerup',
              tick: this.tick,
              data: { action: 'emp_hit', tankId: tank.id, targetId: otherTank.id, duration: powerUp.amount },
            });
          }
        }
        break;
    }

    // Track power-up collection
    if (this.matchStats[tank.id]) {
      this.matchStats[tank.id].powerUpsCollected++;
    }

    this.events.push({
      type: 'powerup',
      tick: this.tick,
      data: { action: 'collect', tankId: tank.id, powerUp },
    });
  }

  private endGame(): void {
    this.status = 'finished';
    this.stop();

    // Determine winner if not already set
    if (!this.winner) {
      let highScore = -1;
      for (const [tankId, score] of Object.entries(this.score)) {
        if (score > highScore) {
          highScore = score;
          this.winner = tankId;
        } else if (score === highScore) {
          this.winner = null; // Tie
        }
      }
    }

    this.events.push({
      type: 'gameover',
      tick: this.tick,
      data: { winner: this.winner, score: this.score },
    });

    this.broadcastState();

    // Auto-restart in demo mode after a delay
    if (this.demoMode && this.onDemoRestart) {
      setTimeout(() => {
        if (this.demoMode) {
          this.onDemoRestart?.();
        }
      }, 5000); // 5 second delay before restart
    }
  }

  // --- State Export ---

  private broadcastState(): void {
    if (this.onStateUpdate) {
      this.onStateUpdate(this.getSpectatorState());
    }
  }

  getState(): GameState {
    const state: GameState = {
      tick: this.tick,
      ...(this.gameId ? { gameId: this.gameId, round: this.round } : {}),
      timeRemaining: Math.max(0, this.timeRemaining),
      scoreLimit: this.config.winScore,
      status: this.status,
      demoMode: this.demoMode,
      winner: this.winner,
      tanks: Array.from(this.tanks.values()).map((t) => t.getState()),
      grid: this.grid.getState(),
      projectiles: [...this.projectiles],
      score: { ...this.score },
      events: [...this.events],
    };

    // Include match stats when game is finished
    if (this.status === 'finished') {
      state.matchStats = { ...this.matchStats };
    }

    return state;
  }

  getSpectatorState(): SpectatorState {
    const baseState = this.getState();

    // Calculate visibility for each tank
    const visibility: { [tankId: string]: { visibleCells: string[] } } = {};

    for (const tank of this.tanks.values()) {
      if (!tank.alive) {
        visibility[tank.id] = { visibleCells: [] };
        continue;
      }

      const otherTanks = Array.from(this.tanks.values())
        .filter((t) => t.id !== tank.id)
        .map((t) => ({ id: t.id, x: t.x, y: t.y, alive: t.alive }));

      const { visibleCells } = this.grid.calculateVisibility(
        tank.x,
        tank.y,
        tank.getAbsoluteTurretAngle(),
        tank.getViewRange(),
        tank.getViewAngle(),
        otherTanks
      );

      visibility[tank.id] = { visibleCells: Array.from(visibleCells) };
    }

    return {
      ...baseState,
      visibility,
    };
  }

  getTankIds(): string[] {
    return Array.from(this.tanks.keys());
  }

  // --- Demo Mode ---

  /**
   * Start demo mode with AI-controlled tanks
   */
  startDemo(): void {
    this.demoMode = true;
  }

  /**
   * Stop demo mode
   */
  stopDemo(): void {
    this.demoMode = false;
    this.stop();
  }

  /**
   * Check if demo mode is active
   */
  isDemoMode(): boolean {
    return this.demoMode;
  }

  /**
   * Set callback for demo restart (called when game ends in demo mode)
   */
  setDemoRestartCallback(callback: () => void): void {
    this.onDemoRestart = callback;
  }

  /**
   * Run demo bot AI for a tank
   * Simple behavior: move toward closest enemy, rotate turret to aim, fire when in sight
   */
  private runDemoBotTick(tankId: string): void {
    const tank = this.tanks.get(tankId);
    if (!tank || !tank.alive) return;

    // Find closest alive enemy tank
    let enemy: Tank | null = null;
    let minDist = Infinity;
    for (const otherTank of this.tanks.values()) {
      if (otherTank.id !== tankId && otherTank.alive) {
        const dx = otherTank.x - tank.x;
        const dy = otherTank.y - tank.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < minDist) {
          minDist = dist;
          enemy = otherTank;
        }
      }
    }
    if (!enemy) return;

    // Calculate angle to enemy
    const dx = enemy.x - tank.x;
    const dy = enemy.y - tank.y;
    const angleToEnemy = (Math.atan2(dy, dx) * 180 / Math.PI + 90 + 360) % 360;
    const distance = minDist;

    // Scan to see if enemy is visible
    const scanResult = this.tankScan(tankId);
    const canSeeEnemy = scanResult?.visible.some(v => v.type === 'tank' && v.data?.id === enemy.id) || false;

    // Random decision making (every few ticks to avoid jitter)
    const shouldAct = this.tick % 3 === 0;

    if (shouldAct) {
      // Rotate turret toward enemy
      tank.queueTurretRotate(angleToEnemy);

      // If enemy visible and close enough, fire!
      if (canSeeEnemy && distance < 12) {
        tank.queueFire();
      }

      // Movement: approach enemy but with some randomness
      const random = Math.random();
      if (distance > 8) {
        // Move toward enemy
        const chassisAngle = tank.chassisRotation;
        const angleDiff = ((angleToEnemy - chassisAngle + 540) % 360) - 180;

        if (Math.abs(angleDiff) > 30) {
          // Need to rotate chassis first
          tank.queueChassisRotate(angleDiff > 0 ? 'right' : 'left');
        } else {
          // Facing roughly right direction, move forward
          tank.queueMove('forward');
        }
      } else if (distance < 4) {
        // Too close, back up
        tank.queueMove('backward');
      } else if (random < 0.3) {
        // Random strafe
        tank.queueChassisRotate(random < 0.15 ? 'left' : 'right');
      } else if (random < 0.5) {
        // Random move
        tank.queueMove(random < 0.4 ? 'forward' : 'backward');
      }
    }
  }

  /**
   * Process demo bots each tick (called from processTick if demo mode)
   */
  processDemoBots(): void {
    if (!this.demoMode) return;

    for (const tankId of this.tanks.keys()) {
      this.runDemoBotTick(tankId);
    }
  }
}
