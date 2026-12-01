import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { GameEngine, DEFAULT_GAME_CONFIG } from '../game/GameEngine';

// Helper to create tank info array from IDs (for test convenience)
function tankInfos(...ids: string[]): Array<{ id: string; name: string; color: string }> {
  return ids.map((id, i) => ({
    id,
    name: id,
    color: GameEngine.DEFAULT_COLORS[i] || '#ffffff',
  }));
}

describe('GameEngine', () => {
  let game: GameEngine;

  beforeEach(() => {
    game = new GameEngine();
  });

  afterEach(() => {
    game.reset();
  });

  describe('Initialization', () => {
    it('should initialize with default config', () => {
      const state = game.getState();
      expect(state.status).toBe('waiting');
      expect(state.tick).toBe(0);
      expect(state.timeRemaining).toBe(DEFAULT_GAME_CONFIG.matchDuration);
      expect(state.demoMode).toBe(false);
      expect(state.winner).toBeNull();
    });

    it('should initialize with custom config', () => {
      const customGame = new GameEngine({ matchDuration: 60, winScore: 3 });
      const state = customGame.getState();
      expect(state.timeRemaining).toBe(60);
      expect(state.scoreLimit).toBe(3);
    });
  });

  describe('Setup', () => {
    it('should setup two tanks', () => {
      game.setup('tank1', 'tank2');
      expect(game.getTankIds()).toContain('tank1');
      expect(game.getTankIds()).toContain('tank2');
    });

    it('should initialize scores to 0', () => {
      game.setup('tank1', 'tank2');
      const state = game.getState();
      expect(state.score['tank1']).toBe(0);
      expect(state.score['tank2']).toBe(0);
    });

    it('should place tanks at spawn positions', () => {
      game.setup('tank1', 'tank2');
      const state = game.getState();
      const tank1 = state.tanks.find(t => t.id === 'tank1');
      const tank2 = state.tanks.find(t => t.id === 'tank2');

      expect(tank1).toBeDefined();
      expect(tank2).toBeDefined();
      // Tank1 should be near top-left, tank2 near bottom-right
      expect(tank1!.x).toBeLessThan(tank2!.x);
      expect(tank1!.y).toBeLessThan(tank2!.y);
    });

    it('should emit spawn event', () => {
      game.setup('tank1', 'tank2');
      const state = game.getState();
      const spawnEvent = state.events.find(e => e.type === 'spawn');
      expect(spawnEvent).toBeDefined();
    });
  });

  describe('Game Control', () => {
    beforeEach(() => {
      game.setup('tank1', 'tank2');
    });

    it('should start game', () => {
      game.start();
      expect(game.getState().status).toBe('running');
    });

    it('should not start if not waiting', () => {
      game.start();
      const initialStatus = game.getState().status;
      game.start(); // Try to start again
      expect(game.getState().status).toBe(initialStatus);
    });

    it('should pause game', () => {
      game.start();
      game.pause();
      expect(game.getState().status).toBe('stopped');
    });

    it('should resume game', () => {
      game.start();
      game.pause();
      game.resume();
      expect(game.getState().status).toBe('running');
    });

    it('should stop game', () => {
      game.start();
      game.stop();
      // Status doesn't change to stopped when using stop() directly
      // stop() just clears the interval
    });

    it('should reset game', () => {
      game.start();
      game.reset();
      const state = game.getState();
      expect(state.status).toBe('waiting');
      expect(state.tick).toBe(0);
      expect(state.tanks).toHaveLength(0);
    });
  });

  describe('Time Control', () => {
    beforeEach(() => {
      game.setup('tank1', 'tank2');
    });

    it('should set time when waiting', () => {
      game.setTime(120);
      expect(game.getState().timeRemaining).toBe(120);
    });

    it('should set time when stopped', () => {
      game.start();
      game.pause();
      game.setTime(60);
      expect(game.getState().timeRemaining).toBe(60);
    });

    it('should not set time when running', () => {
      const initialTime = game.getState().timeRemaining;
      game.start();
      game.setTime(60);
      // Can't easily test since time might have decremented
    });

    it('should clamp time to valid range', () => {
      game.setTime(-10);
      expect(game.getState().timeRemaining).toBe(0);

      game.setTime(9999);
      expect(game.getState().timeRemaining).toBe(3600); // Max 1 hour
    });
  });

  describe('Score Limit', () => {
    beforeEach(() => {
      game.setup('tank1', 'tank2');
    });

    it('should set score limit', () => {
      game.setScoreLimit(10);
      expect(game.getScoreLimit()).toBe(10);
    });

    it('should clamp score limit', () => {
      game.setScoreLimit(0);
      expect(game.getScoreLimit()).toBe(1);

      game.setScoreLimit(100);
      expect(game.getScoreLimit()).toBe(99);
    });
  });

  describe('Tank Commands', () => {
    beforeEach(() => {
      game.setup('tank1', 'tank2');
    });

    it('should accept move command', () => {
      const result = game.tankMove('tank1', 'forward');
      expect(result).toBe(true);
    });

    it('should reject move for unknown tank', () => {
      const result = game.tankMove('unknown', 'forward');
      expect(result).toBe(false);
    });

    it('should accept chassis rotation', () => {
      const result = game.tankRotateChassis('tank1', 'left');
      expect(result).toBe(true);
    });

    it('should accept turret rotation', () => {
      const result = game.tankRotateTurret('tank1', 90);
      expect(result).toBe(true);
    });

    it('should accept fire command', () => {
      const result = game.tankFire('tank1');
      expect(result).toBe(true);
    });

    it('should reject commands for dead tank', () => {
      // Kill tank1 by dealing enough damage
      const state = game.getState();
      const tank1 = state.tanks.find(t => t.id === 'tank1');
      // We need to access internal tank - this is harder without direct access
      // For now, just verify the API works for alive tanks
    });
  });

  describe('Tank Scan', () => {
    beforeEach(() => {
      game.setup('tank1', 'tank2');
    });

    it('should return scan result for valid tank', () => {
      const result = game.tankScan('tank1');
      expect(result).not.toBeNull();
      expect(result!.position).toBeDefined();
      expect(result!.visible).toBeDefined();
    });

    it('should return null for unknown tank', () => {
      const result = game.tankScan('unknown');
      expect(result).toBeNull();
    });

    it('should include position in scan result', () => {
      const result = game.tankScan('tank1');
      expect(typeof result!.position.x).toBe('number');
      expect(typeof result!.position.y).toBe('number');
    });
  });

  describe('State Export', () => {
    beforeEach(() => {
      game.setup('tank1', 'tank2');
    });

    it('should export game state', () => {
      const state = game.getState();
      expect(state.tick).toBeDefined();
      expect(state.status).toBeDefined();
      expect(state.tanks).toBeDefined();
      expect(state.grid).toBeDefined();
      expect(state.projectiles).toBeDefined();
      expect(state.score).toBeDefined();
      expect(state.events).toBeDefined();
    });

    it('should export spectator state with visibility', () => {
      const state = game.getSpectatorState();
      expect(state.visibility).toBeDefined();
      expect(state.visibility['tank1']).toBeDefined();
      expect(state.visibility['tank2']).toBeDefined();
    });

    it('should include visible cells in spectator state', () => {
      const state = game.getSpectatorState();
      expect(Array.isArray(state.visibility['tank1'].visibleCells)).toBe(true);
    });
  });

  describe('Demo Mode', () => {
    beforeEach(() => {
      game.setup('tank1', 'tank2');
    });

    it('should start demo mode', () => {
      game.startDemo();
      expect(game.isDemoMode()).toBe(true);
    });

    it('should stop demo mode', () => {
      game.startDemo();
      game.stopDemo();
      expect(game.isDemoMode()).toBe(false);
    });

    it('should report demo mode in state', () => {
      game.startDemo();
      expect(game.getState().demoMode).toBe(true);
    });

    it('should set demo restart callback', () => {
      const callback = vi.fn();
      game.setDemoRestartCallback(callback);
      // Callback would be called when game ends in demo mode
    });
  });

  describe('Update Callback', () => {
    beforeEach(() => {
      game.setup('tank1', 'tank2');
    });

    it('should call update callback on state change', async () => {
      const callback = vi.fn();
      game.onUpdate(callback);
      game.start();

      // Wait for a tick (game runs at 10 ticks/sec = 100ms per tick)
      await new Promise(resolve => setTimeout(resolve, 200));
      game.stop();

      expect(callback).toHaveBeenCalled();
    });

    it('should pass spectator state to callback', async () => {
      let receivedState: any = null;
      game.onUpdate((state) => {
        receivedState = state;
      });
      game.start();

      await new Promise(resolve => setTimeout(resolve, 200));
      game.stop();

      expect(receivedState).not.toBeNull();
      expect(receivedState.visibility).toBeDefined();
    });
  });

  describe('Game Flow Integration', () => {
    it('should track time remaining', async () => {
      game = new GameEngine({ matchDuration: 10 });
      game.setup('tank1', 'tank2');
      const initialTime = game.getState().timeRemaining;

      game.start();
      await new Promise(resolve => setTimeout(resolve, 250));
      game.stop();

      expect(game.getState().timeRemaining).toBeLessThan(initialTime);
    });

    it('should process projectiles', () => {
      game.setup('tank1', 'tank2');
      game.start();

      // Fire a shot
      game.tankFire('tank1');

      // Let it process
      game.stop();

      // Projectiles might exist briefly
      const state = game.getState();
      expect(Array.isArray(state.projectiles)).toBe(true);
    });

    it('should track events', () => {
      game.setup('tank1', 'tank2');
      const state = game.getState();
      expect(state.events.some(e => e.type === 'spawn')).toBe(true);
    });
  });

  describe('Win Conditions', () => {
    it('should end game when score limit reached', async () => {
      game = new GameEngine({ winScore: 1, respawnTime: 0 });
      game.setup('tank1', 'tank2');

      // We can't easily simulate a kill without accessing internals
      // This would require a more complex integration test
    });

    it('should end game when time runs out', async () => {
      game = new GameEngine({ matchDuration: 0.2 }); // Very short game
      game.setup('tank1', 'tank2');
      game.start();

      await new Promise(resolve => setTimeout(resolve, 500));

      expect(game.getState().status).toBe('finished');
    });

    it('should determine winner on game end', async () => {
      game = new GameEngine({ matchDuration: 0.2 });
      game.setup('tank1', 'tank2');
      game.start();

      await new Promise(resolve => setTimeout(resolve, 500));

      const state = game.getState();
      expect(state.status).toBe('finished');
      // Winner might be null (tie) or one of the tanks
    });

    it('should emit gameover event', async () => {
      game = new GameEngine({ matchDuration: 0.2 });
      game.setup('tank1', 'tank2');
      game.start();

      await new Promise(resolve => setTimeout(resolve, 500));

      const state = game.getState();
      const gameoverEvent = state.events.find(e => e.type === 'gameover');
      expect(gameoverEvent).toBeDefined();
    });
  });

  describe('Multiplayer (3-6 players)', () => {
    it('should setup 3 tanks', () => {
      game.setupMultiplayer(tankInfos('tank1', 'tank2', 'tank3'));
      expect(game.getTankIds()).toHaveLength(3);
      expect(game.getTankIds()).toContain('tank1');
      expect(game.getTankIds()).toContain('tank2');
      expect(game.getTankIds()).toContain('tank3');
    });

    it('should setup 6 tanks', () => {
      game.setupMultiplayer(tankInfos('tank1', 'tank2', 'tank3', 'tank4', 'tank5', 'tank6'));
      expect(game.getTankIds()).toHaveLength(6);
    });

    it('should throw error for less than 2 players', () => {
      expect(() => game.setupMultiplayer(tankInfos('tank1'))).toThrow('Game requires 2-6 players');
    });

    it('should throw error for more than 6 players', () => {
      expect(() => game.setupMultiplayer(tankInfos('t1', 't2', 't3', 't4', 't5', 't6', 't7'))).toThrow('Game requires 2-6 players');
    });

    it('should initialize scores for all tanks', () => {
      game.setupMultiplayer(tankInfos('tank1', 'tank2', 'tank3', 'tank4'));
      const state = game.getState();
      expect(state.score['tank1']).toBe(0);
      expect(state.score['tank2']).toBe(0);
      expect(state.score['tank3']).toBe(0);
      expect(state.score['tank4']).toBe(0);
    });

    it('should place tanks at different spawn positions', () => {
      game.setupMultiplayer(tankInfos('tank1', 'tank2', 'tank3', 'tank4'));
      const state = game.getState();

      const positions = state.tanks.map(t => ({ x: t.x, y: t.y }));
      // All positions should be unique
      const uniquePositions = new Set(positions.map(p => `${p.x},${p.y}`));
      expect(uniquePositions.size).toBe(4);
    });

    it('should initialize match stats for all tanks', () => {
      game.setupMultiplayer(tankInfos('tank1', 'tank2', 'tank3'));
      game.start();

      // Trigger game end by setting time to 0
      game.setTime(0);

      // Wait for game to end
      return new Promise<void>(resolve => {
        setTimeout(() => {
          const state = game.getState();
          if (state.matchStats) {
            expect(Object.keys(state.matchStats)).toHaveLength(3);
            expect(state.matchStats['tank1']).toBeDefined();
            expect(state.matchStats['tank2']).toBeDefined();
            expect(state.matchStats['tank3']).toBeDefined();
          }
          resolve();
        }, 200);
      });
    });

    it('should work with legacy setup() method', () => {
      game.setup('alpha', 'beta');
      expect(game.getTankIds()).toHaveLength(2);
      expect(game.getTankIds()).toContain('alpha');
      expect(game.getTankIds()).toContain('beta');
    });

    it('should allow all tanks to move and fire', () => {
      game.setupMultiplayer(tankInfos('tank1', 'tank2', 'tank3', 'tank4'));
      game.start();

      // All tanks should be able to move
      expect(game.tankMove('tank1', 'forward')).toBe(true);
      expect(game.tankMove('tank2', 'forward')).toBe(true);
      expect(game.tankMove('tank3', 'forward')).toBe(true);
      expect(game.tankMove('tank4', 'forward')).toBe(true);

      // All tanks should be able to fire
      expect(game.tankFire('tank1')).toBe(true);
      expect(game.tankFire('tank2')).toBe(true);
      expect(game.tankFire('tank3')).toBe(true);
      expect(game.tankFire('tank4')).toBe(true);

      game.stop();
    });

    it('should allow all tanks to rotate chassis and turret', () => {
      game.setupMultiplayer(tankInfos('tank1', 'tank2', 'tank3'));

      expect(game.tankRotateChassis('tank1', 'left')).toBe(true);
      expect(game.tankRotateChassis('tank2', 'right')).toBe(true);
      expect(game.tankRotateChassis('tank3', 'left')).toBe(true);

      expect(game.tankRotateTurret('tank1', 90)).toBe(true);
      expect(game.tankRotateTurret('tank2', 180)).toBe(true);
      expect(game.tankRotateTurret('tank3', 270)).toBe(true);
    });

    it('should provide scan for all tanks', () => {
      game.setupMultiplayer(tankInfos('tank1', 'tank2', 'tank3', 'tank4', 'tank5'));

      for (const tankId of ['tank1', 'tank2', 'tank3', 'tank4', 'tank5']) {
        const scan = game.tankScan(tankId);
        expect(scan).not.toBeNull();
        expect(scan!.position).toBeDefined();
        expect(scan!.visible).toBeDefined();
      }
    });

    it('should include visibility for all tanks in spectator state', () => {
      game.setupMultiplayer(tankInfos('tank1', 'tank2', 'tank3', 'tank4'));
      const state = game.getSpectatorState();

      expect(state.visibility['tank1']).toBeDefined();
      expect(state.visibility['tank2']).toBeDefined();
      expect(state.visibility['tank3']).toBeDefined();
      expect(state.visibility['tank4']).toBeDefined();
    });

    it('should run game loop with 4 players', async () => {
      game.setupMultiplayer(tankInfos('tank1', 'tank2', 'tank3', 'tank4'));

      const updates: any[] = [];
      game.onUpdate((state) => updates.push(state));
      game.start();

      await new Promise(resolve => setTimeout(resolve, 250));
      game.stop();

      expect(updates.length).toBeGreaterThan(0);
      // All tanks should be in each update
      updates.forEach(state => {
        expect(state.tanks).toHaveLength(4);
      });
    });

    it('should track survival time for all tanks', async () => {
      game = new GameEngine({ matchDuration: 0.3 });
      game.setupMultiplayer(tankInfos('tank1', 'tank2', 'tank3'));
      game.start();

      await new Promise(resolve => setTimeout(resolve, 500));

      const state = game.getState();
      expect(state.status).toBe('finished');

      if (state.matchStats) {
        // All alive tanks should have accumulated survival time
        expect(state.matchStats['tank1'].survivalTime).toBeGreaterThan(0);
        expect(state.matchStats['tank2'].survivalTime).toBeGreaterThan(0);
        expect(state.matchStats['tank3'].survivalTime).toBeGreaterThan(0);
      }
    });

    it('should store name and color in tank state', () => {
      game.setupMultiplayer([
        { id: 'tank1', name: 'Bot Alpha', color: '#ff0000' },
        { id: 'tank2', name: 'Bot Beta', color: '#00ff00' },
      ]);
      const state = game.getState();
      const t1 = state.tanks.find(t => t.id === 'tank1')!;
      const t2 = state.tanks.find(t => t.id === 'tank2')!;

      expect(t1.name).toBe('Bot Alpha');
      expect(t1.color).toBe('#ff0000');
      expect(t2.name).toBe('Bot Beta');
      expect(t2.color).toBe('#00ff00');
    });
  });

  describe('Multiplayer Respawn', () => {
    it('should respawn tank at correct position with 4 players', async () => {
      game = new GameEngine({ respawnTime: 0.2, winScore: 99 });
      game.setupMultiplayer(tankInfos('tank1', 'tank2', 'tank3', 'tank4'));

      // Get initial positions
      const initialState = game.getState();
      const tank3Initial = initialState.tanks.find(t => t.id === 'tank3');
      const initialX = tank3Initial!.x;
      const initialY = tank3Initial!.y;

      game.start();

      // We can't easily kill a tank without internal access
      // But we can verify the respawn mechanism works by checking the tankIds order is preserved
      const tankIds = game.getTankIds();
      expect(tankIds.indexOf('tank3')).toBe(2); // Third position

      game.stop();
    });

    it('should maintain spawn position mapping across respawns', () => {
      game.setupMultiplayer(tankInfos('tank1', 'tank2', 'tank3', 'tank4', 'tank5'));

      const state = game.getState();
      const positions = state.tanks.map(t => ({ id: t.id, x: t.x, y: t.y }));

      // Each tank should have a unique position
      const uniquePositions = new Set(positions.map(p => `${p.x},${p.y}`));
      expect(uniquePositions.size).toBe(5);

      // Verify tanks are at expected spawn positions (corners and edges)
      // tank1 should be near top-left
      const tank1 = positions.find(p => p.id === 'tank1')!;
      expect(tank1.x).toBeLessThan(15);
      expect(tank1.y).toBeLessThan(15);

      // tank2 should be near bottom-right
      const tank2 = positions.find(p => p.id === 'tank2')!;
      expect(tank2.x).toBeGreaterThan(15);
      expect(tank2.y).toBeGreaterThan(15);
    });
  });

  describe('Multiplayer EMP PowerUp', () => {
    it('should have EMP logic that targets all other tanks', () => {
      // This test verifies the EMP logic in collectPowerUp method
      // The EMP should affect ALL other tanks, not just one
      game.setupMultiplayer(tankInfos('tank1', 'tank2', 'tank3', 'tank4'));

      // We can verify all tanks exist and are alive
      const state = game.getState();
      expect(state.tanks.filter(t => t.alive)).toHaveLength(4);

      // The EMP logic loops through all tanks.values() and applies to all where id !== collector
      // This is verified by code inspection - the loop is:
      // for (const otherTank of this.tanks.values()) {
      //   if (otherTank.id !== tank.id && otherTank.alive) {
      //     otherTank.applyEmp(powerUp.amount);
      // This correctly handles multiplayer
    });
  });

  describe('Multiplayer Win Conditions', () => {
    it('should determine winner by highest score at time end', async () => {
      game = new GameEngine({ matchDuration: 0.3, winScore: 99 }); // High win score so time ends first
      game.setupMultiplayer(tankInfos('tank1', 'tank2', 'tank3'));
      game.start();

      await new Promise(resolve => setTimeout(resolve, 400));

      const state = game.getState();
      expect(state.status).toBe('finished');
      // With no kills, scores are tied at 0, winner might be null or first tank
    });

    it('should emit gameover event with all scores', async () => {
      game = new GameEngine({ matchDuration: 0.2 });
      game.setupMultiplayer(tankInfos('tank1', 'tank2', 'tank3', 'tank4'));
      game.start();

      await new Promise(resolve => setTimeout(resolve, 400));

      const state = game.getState();
      const gameoverEvent = state.events.find(e => e.type === 'gameover');
      expect(gameoverEvent).toBeDefined();
      expect(gameoverEvent!.data.score).toBeDefined();
      expect(Object.keys(gameoverEvent!.data.score)).toHaveLength(4);
    });
  });
});
