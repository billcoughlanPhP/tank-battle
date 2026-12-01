import { describe, it, expect, beforeEach } from 'vitest';
import { Tank, DEFAULT_TANK_CONFIG } from '../game/Tank';

describe('Tank', () => {
  let tank: Tank;

  beforeEach(() => {
    tank = new Tank('tank1', 5, 5);
  });

  describe('Initialization', () => {
    it('should initialize with correct default values', () => {
      expect(tank.id).toBe('tank1');
      expect(tank.x).toBe(5);
      expect(tank.y).toBe(5);
      expect(tank.hp).toBe(100);
      expect(tank.alive).toBe(true);
      expect(tank.chassisRotation).toBe(0);
      expect(tank.turretRotation).toBe(0);
      expect(tank.fireCooldownRemaining).toBe(0);
    });

    it('should initialize with custom config', () => {
      const customTank = new Tank('tank2', 10, 10, 'tank2', '#ff0000', { maxHp: 200, moveSpeed: 5 });
      expect(customTank.hp).toBe(200);
    });

    it('should initialize with name and color', () => {
      const namedTank = new Tank('t1', 5, 5, 'Alpha Bot', '#4ecca3');
      expect(namedTank.name).toBe('Alpha Bot');
      expect(namedTank.color).toBe('#4ecca3');
    });

    it('should initialize effects to zero', () => {
      expect(tank.effects.shield).toBe(0);
      expect(tank.effects.speedBoost).toBe(0);
      expect(tank.effects.rapidFire).toBe(0);
      expect(tank.effects.empDisabled).toBe(0);
    });
  });

  describe('Movement', () => {
    it('should queue forward movement', () => {
      tank.queueMove('forward');
      tank.tick(0.1);
      const pending = tank.getPendingPosition();
      expect(pending).not.toBeNull();
      expect(pending!.newY).toBeLessThan(5); // North = negative Y
    });

    it('should queue backward movement', () => {
      tank.queueMove('backward');
      tank.tick(0.1);
      const pending = tank.getPendingPosition();
      expect(pending).not.toBeNull();
      expect(pending!.newY).toBeGreaterThan(5); // South = positive Y
    });

    it('should move in chassis direction', () => {
      tank.chassisRotation = 90; // East
      tank.queueMove('forward');
      tank.tick(0.1);
      const pending = tank.getPendingPosition();
      expect(pending!.newX).toBeGreaterThan(5); // East = positive X
      expect(pending!.newY).toBeCloseTo(5, 1); // No Y change
    });

    it('should not queue movement when dead', () => {
      tank.alive = false;
      tank.queueMove('forward');
      tank.tick(0.1);
      expect(tank.getPendingPosition()).toBeNull();
    });

    it('should apply speed boost to movement', () => {
      tank.applySpeedBoost(10);
      tank.queueMove('forward');
      tank.tick(0.1);
      const boostedPending = tank.getPendingPosition();
      tank.clearPendingPosition();

      // Reset and move without boost
      const normalTank = new Tank('tank2', 5, 5);
      normalTank.queueMove('forward');
      normalTank.tick(0.1);
      const normalPending = normalTank.getPendingPosition();

      // Boosted should move 1.5x as far
      const boostedDistance = Math.abs(boostedPending!.newY - 5);
      const normalDistance = Math.abs(normalPending!.newY - 5);
      expect(boostedDistance / normalDistance).toBeCloseTo(1.5, 1);
    });

    it('should apply move position correctly', () => {
      tank.applyMove(10, 15);
      expect(tank.x).toBe(10);
      expect(tank.y).toBe(15);
    });
  });

  describe('Chassis Rotation', () => {
    it('should rotate left', () => {
      tank.queueChassisRotate('left');
      tank.tick(0.1);
      expect(tank.chassisRotation).toBeLessThan(360);
      expect(tank.chassisRotation).toBeGreaterThan(340); // Wrapped from 0
    });

    it('should rotate right', () => {
      tank.queueChassisRotate('right');
      tank.tick(0.1);
      expect(tank.chassisRotation).toBeGreaterThan(0);
    });

    it('should wrap rotation at 360', () => {
      tank.chassisRotation = 350;
      tank.queueChassisRotate('right');
      tank.tick(0.5); // Should rotate past 360
      expect(tank.chassisRotation).toBeLessThan(360);
    });

    it('should not rotate when dead', () => {
      tank.alive = false;
      tank.queueChassisRotate('right');
      tank.tick(0.1);
      expect(tank.chassisRotation).toBe(0);
    });
  });

  describe('Turret Rotation', () => {
    it('should rotate turret to target angle', () => {
      tank.queueTurretRotate(90);
      // Multiple ticks to reach target
      for (let i = 0; i < 10; i++) {
        tank.tick(0.1);
      }
      expect(tank.getAbsoluteTurretAngle()).toBeCloseTo(90, 0);
    });

    it('should take shortest rotation path', () => {
      tank.chassisRotation = 0;
      tank.turretRotation = 350; // Absolute = 350
      tank.queueTurretRotate(10); // Should rotate +20, not -340
      tank.tick(0.1);
      // After rotation towards 10 from 350, turret should be closer to 0/360
      // The rotation amount per tick is 24 degrees (240 deg/s * 0.1s)
      // Starting at 350, going to 10 (shortest is +20)
      // After one tick: 350 + 24 = 374 -> 14 (wrapped)
      // So turret should be around 14 or have passed 0
      const absoluteAngle = (tank.chassisRotation + tank.turretRotation) % 360;
      expect(absoluteAngle).toBeGreaterThanOrEqual(0);
      expect(absoluteAngle).toBeLessThan(30); // Should be close to target 10
    });

    it('should be blocked by EMP', () => {
      tank.applyEmp(5);
      const initialTurret = tank.turretRotation;
      tank.queueTurretRotate(180);
      tank.tick(0.1);
      expect(tank.turretRotation).toBe(initialTurret);
    });

    it('should resume after EMP expires', () => {
      tank.applyEmp(0.1);
      tank.queueTurretRotate(90);
      tank.tick(0.05); // EMP still active
      expect(tank.turretRotation).toBe(0);
      tank.tick(0.1); // EMP expired
      tank.queueTurretRotate(90);
      tank.tick(0.1);
      expect(tank.turretRotation).toBeGreaterThan(0);
    });
  });

  describe('Firing', () => {
    it('should queue fire and return true', () => {
      const result = tank.queueFire();
      expect(result).toBe(true);
    });

    it('should return fire event on tick', () => {
      tank.queueFire();
      const event = tank.tick(0.1);
      expect(event).not.toBeNull();
      expect(event!.tankId).toBe('tank1');
      expect(event!.x).toBe(5);
      expect(event!.y).toBe(5);
    });

    it('should set cooldown after firing', () => {
      tank.queueFire();
      tank.tick(0.1);
      expect(tank.fireCooldownRemaining).toBeGreaterThan(0);
    });

    it('should reject fire during cooldown', () => {
      tank.queueFire();
      tank.tick(0.1);
      const result = tank.queueFire();
      expect(result).toBe(false);
    });

    it('should allow fire after cooldown expires', () => {
      tank.queueFire();
      tank.tick(0.1);
      // Wait for cooldown
      for (let i = 0; i < 20; i++) {
        tank.tick(0.1);
      }
      expect(tank.queueFire()).toBe(true);
    });

    it('should reduce cooldown faster with rapid fire', () => {
      tank.applyRapidFire(10);
      tank.queueFire();
      tank.tick(0.1);
      const cooldownWithRapidFire = tank.fireCooldownRemaining;

      const normalTank = new Tank('tank2', 5, 5);
      normalTank.queueFire();
      normalTank.tick(0.1);
      const normalCooldown = normalTank.fireCooldownRemaining;

      // Rapid fire = shorter cooldown
      expect(cooldownWithRapidFire).toBeLessThan(normalCooldown);
    });

    it('should not fire when dead', () => {
      tank.alive = false;
      const result = tank.queueFire();
      expect(result).toBe(false);
    });

    it('should fire in turret direction', () => {
      tank.chassisRotation = 45;
      tank.turretRotation = 45;
      tank.queueFire();
      const event = tank.tick(0.1);
      expect(event!.angle).toBe(90); // 45 + 45
    });
  });

  describe('Damage', () => {
    it('should take damage', () => {
      const result = tank.takeDamage(25);
      expect(result.damaged).toBe(true);
      expect(result.shieldBlocked).toBe(false);
      expect(tank.hp).toBe(75);
    });

    it('should die when HP reaches 0', () => {
      tank.takeDamage(100);
      expect(tank.hp).toBe(0);
      expect(tank.alive).toBe(false);
    });

    it('should not go below 0 HP', () => {
      tank.takeDamage(150);
      expect(tank.hp).toBe(0);
    });

    it('should block damage with shield', () => {
      tank.applyShield(10);
      const result = tank.takeDamage(50);
      expect(result.damaged).toBe(false);
      expect(result.shieldBlocked).toBe(true);
      expect(tank.hp).toBe(100); // No damage
    });

    it('should consume shield after blocking', () => {
      tank.applyShield(10);
      tank.takeDamage(50);
      expect(tank.effects.shield).toBe(0);
    });

    it('should not block second hit after shield consumed', () => {
      tank.applyShield(10);
      tank.takeDamage(25); // Blocked
      const result = tank.takeDamage(25); // Not blocked
      expect(result.damaged).toBe(true);
      expect(tank.hp).toBe(75);
    });

    it('should not take damage when already dead', () => {
      tank.alive = false;
      const result = tank.takeDamage(25);
      expect(result.damaged).toBe(false);
    });
  });

  describe('Healing', () => {
    it('should heal tank', () => {
      tank.hp = 50;
      tank.heal(30);
      expect(tank.hp).toBe(80);
    });

    it('should not exceed max HP', () => {
      tank.hp = 90;
      tank.heal(50);
      expect(tank.hp).toBe(100);
    });

    it('should not heal when dead', () => {
      tank.alive = false;
      tank.hp = 0;
      tank.heal(50);
      expect(tank.hp).toBe(0);
    });
  });

  describe('Effects', () => {
    it('should apply shield effect', () => {
      tank.applyShield(10);
      expect(tank.effects.shield).toBe(10);
    });

    it('should apply speed boost', () => {
      tank.applySpeedBoost(8);
      expect(tank.effects.speedBoost).toBe(8);
    });

    it('should apply rapid fire', () => {
      tank.applyRapidFire(8);
      expect(tank.effects.rapidFire).toBe(8);
    });

    it('should apply EMP', () => {
      tank.applyEmp(3);
      expect(tank.effects.empDisabled).toBe(3);
    });

    it('should decay effects over time', () => {
      tank.applyShield(5);
      tank.applySpeedBoost(5);
      tank.applyRapidFire(5);
      tank.applyEmp(5);

      tank.tick(2); // 2 seconds pass

      expect(tank.effects.shield).toBe(3);
      expect(tank.effects.speedBoost).toBe(3);
      expect(tank.effects.rapidFire).toBe(3);
      expect(tank.effects.empDisabled).toBe(3);
    });

    it('should not go below 0', () => {
      tank.applyShield(1);
      tank.tick(5);
      expect(tank.effects.shield).toBe(0);
    });
  });

  describe('State Export', () => {
    it('should export correct state', () => {
      tank.chassisRotation = 45;
      tank.turretRotation = 30;
      tank.hp = 75;
      tank.applyShield(5);

      const state = tank.getState();

      expect(state.id).toBe('tank1');
      expect(state.x).toBe(5);
      expect(state.y).toBe(5);
      expect(state.chassisRotation).toBe(45);
      expect(state.turretRotation).toBe(30);
      expect(state.hp).toBe(75);
      expect(state.alive).toBe(true);
      expect(state.effects.shield).toBe(5);
    });

    it('should return copy of effects', () => {
      const state = tank.getState();
      state.effects.shield = 999;
      expect(tank.effects.shield).toBe(0); // Original unchanged
    });
  });

  describe('Vision', () => {
    it('should return absolute turret angle', () => {
      tank.chassisRotation = 45;
      tank.turretRotation = 30;
      expect(tank.getAbsoluteTurretAngle()).toBe(75);
    });

    it('should wrap absolute turret angle', () => {
      tank.chassisRotation = 350;
      tank.turretRotation = 30;
      expect(tank.getAbsoluteTurretAngle()).toBe(20); // 380 % 360
    });

    it('should return view range', () => {
      expect(tank.getViewRange()).toBe(DEFAULT_TANK_CONFIG.viewRange);
    });

    it('should return view angle', () => {
      expect(tank.getViewAngle()).toBe(DEFAULT_TANK_CONFIG.viewAngle);
    });
  });
});
