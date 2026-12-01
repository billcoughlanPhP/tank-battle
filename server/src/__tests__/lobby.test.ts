import { organizerAuthorization, organizerToken } from './organizerAuth';
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp, TANK_COLORS } from '../app';

describe('Bot Registration API', () => {
  let app: ReturnType<typeof createApp>['app'];
  let state: ReturnType<typeof createApp>['state'];

  beforeEach(async () => {
    const result = createApp(undefined, organizerToken);
    app = result.app;
    state = result.state;
  });

  describe('POST /bot/register', () => {
    it('should register a new bot successfully', async () => {
      const res = await request(app)
        .post('/bot/register')
        .send({ name: 'TestBot' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.botId).toBeDefined();
      expect(res.body.apiKey).toBeDefined();
      expect(res.body.message).toContain('TestBot');
    });

    it('should reject registration without name', async () => {
      const res = await request(app)
        .post('/bot/register')
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Bot name is required');
    });

    it('should reject registration with empty name', async () => {
      const res = await request(app)
        .post('/bot/register')
        .send({ name: '   ' });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Bot name is required');
    });

    it('should truncate names longer than 16 characters', async () => {
      const longName = 'A'.repeat(50);
      const res = await request(app)
        .post('/bot/register')
        .send({ name: longName });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      // Bot should be registered with truncated name
      const bot = state.registeredBots.get(res.body.botId);
      expect(bot?.name.length).toBe(16);
    });

    it('should truncate Unicode names correctly (16 characters, not bytes)', async () => {
      // 20 emoji characters - should be truncated to 16
      const emojiName = '🚀🎮🤖🔥⚡💥🎯🏆🌟💎🔮🎪🎨🎭🎬🎸🎹🎺🎻🥁';
      const res = await request(app)
        .post('/bot/register')
        .send({ name: emojiName });

      expect(res.status).toBe(200);
      const bot = state.registeredBots.get(res.body.botId);
      // Should be 16 Unicode characters (not bytes)
      expect([...bot!.name].length).toBe(16);
    });

    it('should reject duplicate bot name with 409 Conflict', async () => {
      // Register first bot
      await request(app)
        .post('/bot/register')
        .send({ name: 'UniqueBot' });

      // Try to register with same name
      const res2 = await request(app)
        .post('/bot/register')
        .send({ name: 'UniqueBot' });

      expect(res2.status).toBe(409);
      expect(res2.body.error).toBe('Bot name already taken');
    });

    it('should allow same name after bot goes offline and is removed', async () => {
      // Register first bot
      const res1 = await request(app)
        .post('/bot/register')
        .send({ name: 'RecycledName' });

      // Mark bot as offline (simulate timeout)
      const bot = state.registeredBots.get(res1.body.botId);
      if (bot) {
        bot.lastSeen = Date.now() - 60000; // 60 seconds ago
        bot.status = 'offline';
      }

      // Remove offline bot from registry
      state.registeredBots.delete(res1.body.botId);

      // Now same name should work
      const res2 = await request(app)
        .post('/bot/register')
        .send({ name: 'RecycledName' });

      expect(res2.status).toBe(200);
      expect(res2.body.success).toBe(true);
    });

    it('should be case-sensitive for name uniqueness', async () => {
      // Register 'TestBot'
      await request(app)
        .post('/bot/register')
        .send({ name: 'TestBot' });

      // 'testbot' should be different
      const res2 = await request(app)
        .post('/bot/register')
        .send({ name: 'testbot' });

      expect(res2.status).toBe(200);
      expect(res2.body.success).toBe(true);
    });
  });

  describe('POST /bot/heartbeat', () => {
    it('should update lastSeen for valid bot', async () => {
      // Register bot first
      const registerRes = await request(app)
        .post('/bot/register')
        .send({ name: 'HeartbeatBot' });

      const apiKey = registerRes.body.apiKey;
      const botId = registerRes.body.botId;

      // Wait a bit to ensure time difference
      await new Promise(resolve => setTimeout(resolve, 10));

      const res = await request(app)
        .post('/bot/heartbeat')
        .set('x-api-key', apiKey);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.botId).toBe(botId);
    });

    it('should reject heartbeat without API key', async () => {
      const res = await request(app)
        .post('/bot/heartbeat');

      expect(res.status).toBe(401);
      expect(res.body.error).toBe('Missing API key');
    });

    it('should reject heartbeat with invalid API key', async () => {
      const res = await request(app)
        .post('/bot/heartbeat')
        .set('x-api-key', 'invalid-key');

      expect(res.status).toBe(404);
      expect(res.body.error).toBe('Bot not found');
    });

    it('should return assignedSlot and gameStatus', async () => {
      const registerRes = await request(app)
        .post('/bot/register')
        .send({ name: 'StatusBot' });

      const res = await request(app)
        .post('/bot/heartbeat')
        .set('x-api-key', registerRes.body.apiKey);

      expect(res.body.assignedSlot).toBeNull();
      expect(res.body.gameStatus).toBeDefined();
    });
  });
});

describe('Lobby API', () => {
  let app: ReturnType<typeof createApp>['app'];
  let state: ReturnType<typeof createApp>['state'];

  beforeEach(async () => {
    const result = createApp(undefined, organizerToken);
    app = result.app;
    state = result.state;
  });

  describe('GET /lobby', () => {
    it('should return initial lobby state with 2 slots', async () => {
      const res = await request(app).get('/lobby');

      expect(res.status).toBe(200);
      expect(res.body.slots).toHaveLength(2);
      expect(res.body.slots[0].color).toBe('cyan');
      expect(res.body.slots[1].color).toBe('magenta');
      expect(res.body.maxSlots).toBe(6);
      expect(res.body.minSlots).toBe(2);
    });

    it('should return all available colors', async () => {
      const res = await request(app).get('/lobby');

      expect(res.body.colors).toEqual(TANK_COLORS);
    });

    it('should return registered bots', async () => {
      // Register a bot
      await request(app)
        .post('/bot/register')
        .send({ name: 'LobbyBot' });

      const res = await request(app).get('/lobby');

      expect(res.body.bots).toHaveLength(1);
      expect(res.body.bots[0].name).toBe('LobbyBot');
      expect(res.body.bots[0].status).toBe('online');
    });

    it('should mark bots as offline after timeout', async () => {
      // Register bot
      const registerRes = await request(app)
        .post('/bot/register')
        .send({ name: 'TimeoutBot' });

      // Manually set lastSeen to past
      const bot = state.registeredBots.get(registerRes.body.botId);
      if (bot) {
        bot.lastSeen = Date.now() - 15000; // 15 seconds ago
      }

      const res = await request(app).get('/lobby');

      expect(res.body.bots[0].status).toBe('offline');
    });
  });

  describe('POST /lobby/slot/add', () => {
    it('should add a new slot with available color', async () => {
      const res = await request(app)
        .post('/lobby/slot/add');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.slots).toHaveLength(3);
      // Third slot should have a color not used by first two
      const thirdSlotColor = res.body.slots[2].color;
      expect(thirdSlotColor).not.toBe('cyan');
      expect(thirdSlotColor).not.toBe('magenta');
    });

    it('should not exceed maximum 6 slots', async () => {
      // Add 4 more slots (to reach 6)
      await request(app).post('/lobby/slot/add');
      await request(app).post('/lobby/slot/add');
      await request(app).post('/lobby/slot/add');
      await request(app).post('/lobby/slot/add');

      // Try to add 7th slot
      const res = await request(app).post('/lobby/slot/add');

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Maximum 6 slots allowed');
    });
  });

  describe('POST /lobby/slot/remove', () => {
    it('should remove the last slot', async () => {
      // First add a slot
      await request(app).post('/lobby/slot/add');

      const res = await request(app).post('/lobby/slot/remove');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.slots).toHaveLength(2);
    });

    it('should not go below minimum 2 slots', async () => {
      const res = await request(app).post('/lobby/slot/remove');

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Minimum 2 slots required');
    });

    it('should unassign bot when slot is removed', async () => {
      // Add slot, register bot, assign bot to last slot
      await request(app).post('/lobby/slot/add');

      const botRes = await request(app)
        .post('/bot/register')
        .send({ name: 'RemovedBot' });

      await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: 2, botId: botRes.body.botId });

      // Remove last slot
      await request(app).post('/lobby/slot/remove');

      const bot = state.registeredBots.get(botRes.body.botId);
      expect(bot?.assignedSlot).toBeNull();
      expect(bot?.color).toBeNull();
    });

    it('should remove specific slot by slotIndex', async () => {
      // Add 2 slots (total 4: indices 0, 1, 2, 3)
      await request(app).post('/lobby/slot/add');
      await request(app).post('/lobby/slot/add');

      // Get colors before
      const beforeRes = await request(app).get('/lobby');
      const slot1Color = beforeRes.body.slots[1].color;

      // Remove slot 1 (middle slot)
      const res = await request(app)
        .post('/lobby/slot/remove')
        .send({ slotIndex: 1 });

      expect(res.status).toBe(200);
      expect(res.body.slots).toHaveLength(3);
      // Slot 1's color should no longer be in the list at index 1
      expect(res.body.slots[1].color).not.toBe(slot1Color);
    });

    it('should re-index slots after removing middle slot', async () => {
      // Add 2 slots (total 4)
      await request(app).post('/lobby/slot/add');
      await request(app).post('/lobby/slot/add');

      // Remove slot 1
      await request(app)
        .post('/lobby/slot/remove')
        .send({ slotIndex: 1 });

      const res = await request(app).get('/lobby');

      // Indices should be 0, 1, 2 (re-indexed)
      expect(res.body.slots[0].index).toBe(0);
      expect(res.body.slots[1].index).toBe(1);
      expect(res.body.slots[2].index).toBe(2);
    });

    it('should update bot assignedSlot after removing earlier slot', async () => {
      // Add 2 slots (total 4)
      await request(app).post('/lobby/slot/add');
      await request(app).post('/lobby/slot/add');

      // Register bot and assign to slot 3 (last slot)
      const botRes = await request(app)
        .post('/bot/register')
        .send({ name: 'ReindexBot' });

      await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: 3, botId: botRes.body.botId });

      // Remove slot 1 (earlier than bot's slot)
      await request(app)
        .post('/lobby/slot/remove')
        .send({ slotIndex: 1 });

      // Bot should now be at slot 2 (was 3, shifted down)
      const bot = state.registeredBots.get(botRes.body.botId);
      expect(bot?.assignedSlot).toBe(2);
    });

    it('should remove last slot when slotIndex not provided (backwards compatible)', async () => {
      // Add slot (total 3)
      await request(app).post('/lobby/slot/add');

      const beforeRes = await request(app).get('/lobby');
      const lastSlotColor = beforeRes.body.slots[2].color;

      // Remove without slotIndex
      const res = await request(app)
        .post('/lobby/slot/remove')
        .send({});

      expect(res.body.slots).toHaveLength(2);
      // The removed slot's color should no longer exist
      const remainingColors = res.body.slots.map((s: { color: string }) => s.color);
      expect(remainingColors).not.toContain(lastSlotColor);
    });
  });

  describe('POST /lobby/assign', () => {
    it('should assign bot to slot', async () => {
      const botRes = await request(app)
        .post('/bot/register')
        .send({ name: 'AssignBot' });

      const res = await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: 0, botId: botRes.body.botId });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.slots[0].botId).toBe(botRes.body.botId);
    });

    it('should reject invalid slot index', async () => {
      const botRes = await request(app)
        .post('/bot/register')
        .send({ name: 'InvalidSlotBot' });

      const res = await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: 99, botId: botRes.body.botId });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Invalid slot index');
    });

    it('should reject negative slot index', async () => {
      const botRes = await request(app)
        .post('/bot/register')
        .send({ name: 'NegativeBot' });

      const res = await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: -1, botId: botRes.body.botId });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Invalid slot index');
    });

    it('should reject unknown bot', async () => {
      const res = await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: 0, botId: 'unknown-bot-id' });

      expect(res.status).toBe(404);
      expect(res.body.error).toBe('Bot not found');
    });

    it('should unassign bot with null botId', async () => {
      const botRes = await request(app)
        .post('/bot/register')
        .send({ name: 'UnassignBot' });

      // Assign bot
      await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: 0, botId: botRes.body.botId });

      // Unassign bot
      const res = await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: 0, botId: null });

      expect(res.status).toBe(200);
      expect(res.body.slots[0].botId).toBeNull();
    });

    it('should move bot when assigned to different slot', async () => {
      const botRes = await request(app)
        .post('/bot/register')
        .send({ name: 'MoveBot' });

      // Assign to slot 0
      await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: 0, botId: botRes.body.botId });

      // Move to slot 1
      const res = await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: 1, botId: botRes.body.botId });

      expect(res.status).toBe(200);
      expect(res.body.slots[0].botId).toBeNull();
      expect(res.body.slots[1].botId).toBe(botRes.body.botId);
    });

    it('should update bot color when assigned to slot', async () => {
      const botRes = await request(app)
        .post('/bot/register')
        .send({ name: 'ColorBot' });

      await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: 1, botId: botRes.body.botId });

      const bot = state.registeredBots.get(botRes.body.botId);
      expect(bot?.color).toBe('magenta'); // Slot 1's default color
    });
  });

  describe('POST /lobby/color', () => {
    it('should change slot color', async () => {
      const res = await request(app)
        .post('/lobby/color')
        .send({ slotIndex: 0, colorId: 'gold' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.slots[0].color).toBe('gold');
    });

    it('should reject invalid slot index', async () => {
      const res = await request(app)
        .post('/lobby/color')
        .send({ slotIndex: 99, colorId: 'gold' });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Invalid slot index');
    });

    it('should reject invalid color', async () => {
      const res = await request(app)
        .post('/lobby/color')
        .send({ slotIndex: 0, colorId: 'invalid-color' });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Invalid color');
    });

    it('should reject color already in use by another slot', async () => {
      // Slot 1 has magenta by default
      const res = await request(app)
        .post('/lobby/color')
        .send({ slotIndex: 0, colorId: 'magenta' });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Color already in use');
    });

    it('should allow same color for same slot', async () => {
      // Slot 0 has cyan by default
      const res = await request(app)
        .post('/lobby/color')
        .send({ slotIndex: 0, colorId: 'cyan' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('should update bot color when slot color changes', async () => {
      const botRes = await request(app)
        .post('/bot/register')
        .send({ name: 'ColorChangeBot' });

      await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: 0, botId: botRes.body.botId });

      await request(app)
        .post('/lobby/color')
        .send({ slotIndex: 0, colorId: 'purple' });

      const bot = state.registeredBots.get(botRes.body.botId);
      expect(bot?.color).toBe('purple');
    });
  });

  describe('POST /lobby/start', () => {
    it('should reject start with less than 2 bots', async () => {
      const res = await request(app)
        .post('/lobby/start').set('Authorization', organizerAuthorization);

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Need at least 2 bots to start');
    });

    it('should reject start with only 1 bot assigned', async () => {
      const botRes = await request(app)
        .post('/bot/register')
        .send({ name: 'SingleBot' });

      await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: 0, botId: botRes.body.botId });

      const res = await request(app)
        .post('/lobby/start').set('Authorization', organizerAuthorization);

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Need at least 2 bots to start');
    });

    it('should reject start with offline bot', async () => {
      // Register 2 bots
      const bot1Res = await request(app)
        .post('/bot/register')
        .send({ name: 'OnlineBot' });

      const bot2Res = await request(app)
        .post('/bot/register')
        .send({ name: 'OfflineBot' });

      // Assign both
      await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: 0, botId: bot1Res.body.botId });

      await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: 1, botId: bot2Res.body.botId });

      // Make second bot offline
      const bot2 = state.registeredBots.get(bot2Res.body.botId);
      if (bot2) bot2.status = 'offline';

      const res = await request(app)
        .post('/lobby/start').set('Authorization', organizerAuthorization);

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('offline');
    });

    it('should start game with 2 online bots', async () => {
      // Register 2 bots
      const bot1Res = await request(app)
        .post('/bot/register')
        .send({ name: 'Bot1' });

      const bot2Res = await request(app)
        .post('/bot/register')
        .send({ name: 'Bot2' });

      // Assign both
      await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: 0, botId: bot1Res.body.botId });

      await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: 1, botId: bot2Res.body.botId });

      const res = await request(app)
        .post('/lobby/start').set('Authorization', organizerAuthorization);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe('Game started!');
      expect(res.body.tanks).toHaveLength(2);
    });

    it('should set bot status to in_game after start', async () => {
      const bot1Res = await request(app)
        .post('/bot/register')
        .send({ name: 'GameBot1' });

      const bot2Res = await request(app)
        .post('/bot/register')
        .send({ name: 'GameBot2' });

      await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: 0, botId: bot1Res.body.botId });

      await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: 1, botId: bot2Res.body.botId });

      await request(app)
        .post('/lobby/start').set('Authorization', organizerAuthorization);

      const bot1 = state.registeredBots.get(bot1Res.body.botId);
      const bot2 = state.registeredBots.get(bot2Res.body.botId);
      expect(bot1?.status).toBe('in_game');
      expect(bot2?.status).toBe('in_game');
    });

    it('should map API keys to tank IDs', async () => {
      const bot1Res = await request(app)
        .post('/bot/register')
        .send({ name: 'MappedBot1' });

      const bot2Res = await request(app)
        .post('/bot/register')
        .send({ name: 'MappedBot2' });

      await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: 0, botId: bot1Res.body.botId });

      await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: 1, botId: bot2Res.body.botId });

      await request(app)
        .post('/lobby/start').set('Authorization', organizerAuthorization);

      expect(state.tankApiKeys.get(bot1Res.body.apiKey)).toBe('tank1');
      expect(state.tankApiKeys.get(bot2Res.body.apiKey)).toBe('tank2');
    });
  });
});

describe('Test Reset Endpoint', () => {
  let app: ReturnType<typeof createApp>['app'];

  beforeEach(async () => {
    const result = createApp(undefined, organizerToken);
    app = result.app;
  });

  it('should reset all state', async () => {
    // Register a bot
    await request(app)
      .post('/bot/register')
      .send({ name: 'ResetBot' });

    // Reset
    const resetRes = await request(app)
      .post('/test/reset');

    expect(resetRes.status).toBe(200);
    expect(resetRes.body.success).toBe(true);

    // Verify reset
    const lobbyRes = await request(app).get('/lobby');
    expect(lobbyRes.body.bots).toHaveLength(0);
    expect(lobbyRes.body.slots).toHaveLength(2);
  });
});

describe('Lobby Config API', () => {
  let app: ReturnType<typeof createApp>['app'];
  let state: ReturnType<typeof createApp>['state'];

  beforeEach(async () => {
    const result = createApp(undefined, organizerToken);
    app = result.app;
    state = result.state;
  });

  describe('POST /lobby/config', () => {
    it('should set time limit', async () => {
      const res = await request(app)
        .post('/lobby/config')
        .send({ timeLimit: 300 });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.config.timeLimit).toBe(300);
    });

    it('should set score limit', async () => {
      const res = await request(app)
        .post('/lobby/config')
        .send({ scoreLimit: 10 });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.config.scoreLimit).toBe(10);
    });

    it('should set both time and score limit', async () => {
      const res = await request(app)
        .post('/lobby/config')
        .send({ timeLimit: 600, scoreLimit: 15 });

      expect(res.status).toBe(200);
      expect(res.body.config.timeLimit).toBe(600);
      expect(res.body.config.scoreLimit).toBe(15);
    });

    it('should clamp time limit to minimum 30 seconds', async () => {
      const res = await request(app)
        .post('/lobby/config')
        .send({ timeLimit: 10 });

      expect(res.body.config.timeLimit).toBe(30);
    });

    it('should clamp time limit to maximum 3600 seconds', async () => {
      const res = await request(app)
        .post('/lobby/config')
        .send({ timeLimit: 9999 });

      expect(res.body.config.timeLimit).toBe(3600);
    });

    it('should clamp score limit to minimum 1', async () => {
      const res = await request(app)
        .post('/lobby/config')
        .send({ scoreLimit: 0 });

      expect(res.body.config.scoreLimit).toBe(1);
    });

    it('should clamp score limit to maximum 99', async () => {
      const res = await request(app)
        .post('/lobby/config')
        .send({ scoreLimit: 150 });

      expect(res.body.config.scoreLimit).toBe(99);
    });

    it('should include config in lobby state', async () => {
      // Set custom config
      await request(app)
        .post('/lobby/config')
        .send({ timeLimit: 120, scoreLimit: 7 });

      const res = await request(app).get('/lobby');
      expect(res.body.config).toBeDefined();
      expect(res.body.config.timeLimit).toBe(120);
      expect(res.body.config.scoreLimit).toBe(7);
    });

    it('should have default config values', async () => {
      const res = await request(app).get('/lobby');
      expect(res.body.config.timeLimit).toBe(180);
      expect(res.body.config.scoreLimit).toBe(5);
      expect(res.body.config.gridSize).toBe('medium');
    });

    it('should set grid size', async () => {
      const res = await request(app)
        .post('/lobby/config')
        .send({ gridSize: 'large' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.config.gridSize).toBe('large');
    });

    it('should reject invalid grid size', async () => {
      const res = await request(app)
        .post('/lobby/config')
        .send({ gridSize: 'invalid' });

      expect(res.status).toBe(200);
      // Invalid gridSize should be ignored, not changed
      expect(res.body.config.gridSize).toBe('medium');
    });

    it('should accept all valid grid sizes', async () => {
      const sizes = ['small', 'medium', 'large'];
      for (const size of sizes) {
        const res = await request(app)
          .post('/lobby/config')
          .send({ gridSize: size });
        expect(res.body.config.gridSize).toBe(size);
      }
    });

    it('should reset config on /test/reset', async () => {
      // Set custom config
      await request(app)
        .post('/lobby/config')
        .send({ timeLimit: 600, scoreLimit: 20, gridSize: 'large' });

      // Reset
      await request(app).post('/test/reset');

      // Verify defaults
      const res = await request(app).get('/lobby');
      expect(res.body.config.timeLimit).toBe(180);
      expect(res.body.config.scoreLimit).toBe(5);
      expect(res.body.config.gridSize).toBe('medium');
    });
  });

  describe('Lobby config applied to game', () => {
    it('should apply config when starting game via /lobby/start', async () => {
      // Register 2 bots
      const bot1Res = await request(app)
        .post('/bot/register')
        .send({ name: 'ConfigBot1' });
      const bot2Res = await request(app)
        .post('/bot/register')
        .send({ name: 'ConfigBot2' });

      // Send heartbeats to keep them online
      await request(app)
        .post('/bot/heartbeat')
        .set('x-api-key', bot1Res.body.apiKey);
      await request(app)
        .post('/bot/heartbeat')
        .set('x-api-key', bot2Res.body.apiKey);

      // Assign bots to slots
      await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: 0, botId: bot1Res.body.botId });
      await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: 1, botId: bot2Res.body.botId });

      // Set custom config
      await request(app)
        .post('/lobby/config')
        .send({ timeLimit: 120, scoreLimit: 3 });

      // Start game
      const startRes = await request(app)
        .post('/lobby/start').set('Authorization', organizerAuthorization);
      expect(startRes.body.success).toBe(true);

      // Check game state has the config applied
      const gameRes = await request(app).get('/game/state');
      expect(gameRes.body.timeRemaining).toBeLessThanOrEqual(120);
      expect(gameRes.body.scoreLimit).toBe(3);
    });

    it('should apply grid size when starting game via /lobby/start', async () => {
      // Register 2 bots
      const bot1Res = await request(app)
        .post('/bot/register')
        .send({ name: 'GridBot1' });
      const bot2Res = await request(app)
        .post('/bot/register')
        .send({ name: 'GridBot2' });

      // Send heartbeats to keep them online
      await request(app)
        .post('/bot/heartbeat')
        .set('x-api-key', bot1Res.body.apiKey);
      await request(app)
        .post('/bot/heartbeat')
        .set('x-api-key', bot2Res.body.apiKey);

      // Assign bots to slots
      await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: 0, botId: bot1Res.body.botId });
      await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: 1, botId: bot2Res.body.botId });

      // Set grid size to large (50x50)
      await request(app)
        .post('/lobby/config')
        .send({ gridSize: 'large' });

      // Start game
      const startRes = await request(app)
        .post('/lobby/start').set('Authorization', organizerAuthorization);
      expect(startRes.body.success).toBe(true);

      // Check game state has the correct grid size
      const gameRes = await request(app).get('/game/state');
      expect(gameRes.body.grid.width).toBe(50);
      expect(gameRes.body.grid.height).toBe(50);
    });

    it('should apply small grid size correctly', async () => {
      // Register 2 bots
      const bot1Res = await request(app)
        .post('/bot/register')
        .send({ name: 'SmallBot1' });
      const bot2Res = await request(app)
        .post('/bot/register')
        .send({ name: 'SmallBot2' });

      // Send heartbeats
      await request(app)
        .post('/bot/heartbeat')
        .set('x-api-key', bot1Res.body.apiKey);
      await request(app)
        .post('/bot/heartbeat')
        .set('x-api-key', bot2Res.body.apiKey);

      // Assign bots to slots
      await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: 0, botId: bot1Res.body.botId });
      await request(app)
        .post('/lobby/assign')
        .send({ slotIndex: 1, botId: bot2Res.body.botId });

      // Set grid size to small (20x20)
      await request(app)
        .post('/lobby/config')
        .send({ gridSize: 'small' });

      // Start game
      const startRes = await request(app)
        .post('/lobby/start').set('Authorization', organizerAuthorization);
      expect(startRes.body.success).toBe(true);

      // Check game state has the correct grid size
      const gameRes = await request(app).get('/game/state');
      expect(gameRes.body.grid.width).toBe(20);
      expect(gameRes.body.grid.height).toBe(20);
    });
  });
});
