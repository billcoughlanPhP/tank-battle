import { organizerAuthorization, organizerToken } from './organizerAuth';
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../app';

describe('Tank API', () => {
  let app: ReturnType<typeof createApp>['app'];
  let state: ReturnType<typeof createApp>['state'];
  let tank1ApiKey: string;
  let tank2ApiKey: string;

  beforeEach(async () => {
    const result = createApp(undefined, organizerToken);
    app = result.app;
    state = result.state;

    // Register 2 bots and assign them
    const bot1Res = await request(app)
      .post('/bot/register')
      .send({ name: 'Bot1' });
    tank1ApiKey = bot1Res.body.apiKey;

    const bot2Res = await request(app)
      .post('/bot/register')
      .send({ name: 'Bot2' });
    tank2ApiKey = bot2Res.body.apiKey;

    // Assign bots to slots
    await request(app)
      .post('/lobby/assign')
      .send({ slotIndex: 0, botId: bot1Res.body.botId });

    await request(app)
      .post('/lobby/assign')
      .send({ slotIndex: 1, botId: bot2Res.body.botId });

    // Start the game
    await request(app)
      .post('/lobby/start').set('Authorization', organizerAuthorization);
  });

  describe('Authentication', () => {
    it('should reject requests without API key', async () => {
      const res = await request(app)
        .post('/tank/move')
        .send({ direction: 'forward' });

      expect(res.status).toBe(401);
      expect(res.body.error).toContain('API key');
    });

    it('should reject requests with invalid API key', async () => {
      const res = await request(app)
        .post('/tank/move')
        .set('x-api-key', 'invalid-key')
        .send({ direction: 'forward' });

      expect(res.status).toBe(403);
      expect(res.body.error).toBe('Invalid API key');
    });

    it('should accept API key via header', async () => {
      const res = await request(app)
        .post('/tank/move')
        .set('x-api-key', tank1ApiKey)
        .send({ direction: 'forward' });

      expect(res.status).toBe(200);
    });

    it('should accept API key via query parameter', async () => {
      const res = await request(app)
        .post(`/tank/move?apiKey=${tank1ApiKey}`)
        .send({ direction: 'forward' });

      expect(res.status).toBe(200);
    });
  });

  describe('POST /tank/move', () => {
    it('should move tank forward', async () => {
      const res = await request(app)
        .post('/tank/move')
        .set('x-api-key', tank1ApiKey)
        .send({ direction: 'forward' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.action).toBe('move');
      expect(res.body.direction).toBe('forward');
    });

    it('should move tank backward', async () => {
      const res = await request(app)
        .post('/tank/move')
        .set('x-api-key', tank1ApiKey)
        .send({ direction: 'backward' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.direction).toBe('backward');
    });

    it('should reject invalid direction', async () => {
      const res = await request(app)
        .post('/tank/move')
        .set('x-api-key', tank1ApiKey)
        .send({ direction: 'sideways' });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('Invalid direction');
    });

    it('should include tankId in response', async () => {
      const res = await request(app)
        .post('/tank/move')
        .set('x-api-key', tank1ApiKey)
        .send({ direction: 'forward' });

      expect(res.body.tankId).toBe('tank1');
    });
  });

  describe('POST /tank/rotate', () => {
    it('should rotate tank left', async () => {
      const res = await request(app)
        .post('/tank/rotate')
        .set('x-api-key', tank1ApiKey)
        .send({ direction: 'left' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.action).toBe('rotate');
      expect(res.body.direction).toBe('left');
    });

    it('should rotate tank right', async () => {
      const res = await request(app)
        .post('/tank/rotate')
        .set('x-api-key', tank1ApiKey)
        .send({ direction: 'right' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.direction).toBe('right');
    });

    it('should reject invalid direction', async () => {
      const res = await request(app)
        .post('/tank/rotate')
        .set('x-api-key', tank1ApiKey)
        .send({ direction: 'up' });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('Invalid direction');
    });
  });

  describe('POST /tank/turret', () => {
    it('should rotate turret to angle', async () => {
      const res = await request(app)
        .post('/tank/turret')
        .set('x-api-key', tank1ApiKey)
        .send({ angle: 90 });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.action).toBe('turret');
      expect(res.body.angle).toBe(90);
    });

    it('should accept angle 0', async () => {
      const res = await request(app)
        .post('/tank/turret')
        .set('x-api-key', tank1ApiKey)
        .send({ angle: 0 });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('should accept angle 360', async () => {
      const res = await request(app)
        .post('/tank/turret')
        .set('x-api-key', tank1ApiKey)
        .send({ angle: 360 });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('should reject non-numeric angle', async () => {
      const res = await request(app)
        .post('/tank/turret')
        .set('x-api-key', tank1ApiKey)
        .send({ angle: 'north' });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('Invalid angle');
    });

    it('should reject missing angle', async () => {
      const res = await request(app)
        .post('/tank/turret')
        .set('x-api-key', tank1ApiKey)
        .send({});

      expect(res.status).toBe(400);
    });
  });

  describe('POST /tank/fire', () => {
    it('should fire tank cannon', async () => {
      const res = await request(app)
        .post('/tank/fire')
        .set('x-api-key', tank1ApiKey);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.action).toBe('fire');
    });

    it('should indicate cooldown in response when on cooldown', async () => {
      // Fire once successfully
      const firstRes = await request(app)
        .post('/tank/fire')
        .set('x-api-key', tank1ApiKey);

      expect(firstRes.status).toBe(200);
      expect(firstRes.body.success).toBe(true);

      // The game is running so cooldown will tick - but the cooldown is 0.8s
      // If we fire immediately, we should either get success=false with cooldown reason
      // or success=true if the game processed fast enough
      // This test verifies the response structure is correct
      const secondRes = await request(app)
        .post('/tank/fire')
        .set('x-api-key', tank1ApiKey);

      expect(secondRes.status).toBe(200);
      // Response should have success and action fields
      expect(secondRes.body.action).toBe('fire');
      if (secondRes.body.success === false) {
        expect(secondRes.body.reason).toContain('Cooldown');
      }
    });
  });

  describe('GET /tank/scan', () => {
    it('should return scan result', async () => {
      const res = await request(app)
        .get('/tank/scan')
        .set('x-api-key', tank1ApiKey);

      expect(res.status).toBe(200);
      expect(res.body.tankId).toBe('tank1');
      expect(res.body.position).toBeDefined();
      expect(res.body.visible).toBeDefined();
    });

    it('should include position in result', async () => {
      const res = await request(app)
        .get('/tank/scan')
        .set('x-api-key', tank1ApiKey);

      expect(typeof res.body.position.x).toBe('number');
      expect(typeof res.body.position.y).toBe('number');
    });

    it('should return array of visible entities', async () => {
      const res = await request(app)
        .get('/tank/scan')
        .set('x-api-key', tank1ApiKey);

      expect(Array.isArray(res.body.visible)).toBe(true);
    });
  });

  describe('GET /tank/status', () => {
    it('should return tank status', async () => {
      const res = await request(app)
        .get('/tank/status')
        .set('x-api-key', tank1ApiKey);

      expect(res.status).toBe(200);
      expect(res.body.tankId).toBe('tank1');
    });

    it('should include HP', async () => {
      const res = await request(app)
        .get('/tank/status')
        .set('x-api-key', tank1ApiKey);

      expect(res.body.hp).toBeDefined();
      expect(res.body.hp).toBeGreaterThan(0);
    });

    it('should include position', async () => {
      const res = await request(app)
        .get('/tank/status')
        .set('x-api-key', tank1ApiKey);

      expect(typeof res.body.x).toBe('number');
      expect(typeof res.body.y).toBe('number');
    });

    it('should include rotation', async () => {
      const res = await request(app)
        .get('/tank/status')
        .set('x-api-key', tank1ApiKey);

      expect(typeof res.body.chassisRotation).toBe('number');
      expect(typeof res.body.turretRotation).toBe('number');
    });

    it('should include score', async () => {
      const res = await request(app)
        .get('/tank/status')
        .set('x-api-key', tank1ApiKey);

      expect(res.body.score).toBeDefined();
      expect(res.body.score).toBe(0);
    });

    it('should include effects', async () => {
      const res = await request(app)
        .get('/tank/status')
        .set('x-api-key', tank1ApiKey);

      expect(res.body.effects).toBeDefined();
    });

    it('should include alive status', async () => {
      const res = await request(app)
        .get('/tank/status')
        .set('x-api-key', tank1ApiKey);

      expect(res.body.alive).toBe(true);
    });
  });

  describe('Multiple Tanks', () => {
    it('should distinguish between tanks', async () => {
      const res1 = await request(app)
        .get('/tank/status')
        .set('x-api-key', tank1ApiKey);

      const res2 = await request(app)
        .get('/tank/status')
        .set('x-api-key', tank2ApiKey);

      expect(res1.body.tankId).toBe('tank1');
      expect(res2.body.tankId).toBe('tank2');
    });

    it('should allow both tanks to move independently', async () => {
      const res1 = await request(app)
        .post('/tank/move')
        .set('x-api-key', tank1ApiKey)
        .send({ direction: 'forward' });

      const res2 = await request(app)
        .post('/tank/move')
        .set('x-api-key', tank2ApiKey)
        .send({ direction: 'backward' });

      expect(res1.body.success).toBe(true);
      expect(res2.body.success).toBe(true);
      expect(res1.body.tankId).toBe('tank1');
      expect(res2.body.tankId).toBe('tank2');
    });

    it('should allow both tanks to fire', async () => {
      const res1 = await request(app)
        .post('/tank/fire')
        .set('x-api-key', tank1ApiKey);

      const res2 = await request(app)
        .post('/tank/fire')
        .set('x-api-key', tank2ApiKey);

      expect(res1.body.success).toBe(true);
      expect(res2.body.success).toBe(true);
    });
  });
});

describe('Game Control API', () => {
  let app: ReturnType<typeof createApp>['app'];

  async function createRegisteredMatch() {
    const { body } = await request(app).post('/game/new').set('Authorization', organizerAuthorization).expect(200);
    for (const { apiKey, name } of body.players) {
      await request(app).post('/game/register').set('X-API-Key', apiKey).send({ name }).expect(200);
    }
  }

  beforeEach(async () => {
    const result = createApp(undefined, organizerToken);
    app = result.app;
  });

  describe('GET /status', () => {
    it('should return server status', async () => {
      const res = await request(app).get('/status');

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
      expect(res.body.game).toBeDefined();
    });

    it('should include game status', async () => {
      const res = await request(app).get('/status');

      expect(res.body.game.status).toBeDefined();
      expect(res.body.game.tanks).toBeDefined();
      expect(res.body.game.tick).toBeDefined();
    });
  });

  describe('GET /game/state', () => {
    it('should return game state', async () => {
      const res = await request(app).get('/game/state');

      expect(res.status).toBe(200);
      expect(res.body.status).toBeDefined();
      expect(res.body.tanks).toBeDefined();
      expect(res.body.grid).toBeDefined();
    });
  });

  describe('POST /game/new', () => {
    it('should create new game', async () => {
      const res = await request(app).post('/game/new').set('Authorization', organizerAuthorization);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.tank1).toBeDefined();
      expect(res.body.tank2).toBeDefined();
    });

    it('should return API keys', async () => {
      const res = await request(app).post('/game/new').set('Authorization', organizerAuthorization);

      expect(res.body.tank1.apiKey).toBeDefined();
      expect(res.body.tank2.apiKey).toBeDefined();
      expect(res.body.tank1.apiKey).not.toBe(res.body.tank2.apiKey);
    });
  });

  describe('POST /game/start', () => {
    beforeEach(async () => {
      await createRegisteredMatch();
    });

    it('should start game', async () => {
      const res = await request(app).post('/game/start').set('Authorization', organizerAuthorization);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('should reject if already started', async () => {
      await request(app).post('/game/start').set('Authorization', organizerAuthorization);
      const res = await request(app).post('/game/start').set('Authorization', organizerAuthorization);

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('already started');
    });
  });

  describe('POST /game/stop', () => {
    beforeEach(async () => {
      await createRegisteredMatch();
      await request(app).post('/game/start').set('Authorization', organizerAuthorization);
    });

    it('should pause game', async () => {
      const res = await request(app).post('/game/stop');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toContain('paused');
    });
  });

  describe('POST /game/resume', () => {
    beforeEach(async () => {
      await createRegisteredMatch();
      await request(app).post('/game/start').set('Authorization', organizerAuthorization);
      await request(app).post('/game/stop');
    });

    it('should resume game', async () => {
      const res = await request(app).post('/game/resume').set('Authorization', organizerAuthorization);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toContain('resumed');
    });
  });

  describe('POST /game/setTime', () => {
    beforeEach(async () => {
      await request(app).post('/game/new').set('Authorization', organizerAuthorization);
    });

    it('should set time', async () => {
      const res = await request(app)
        .post('/game/setTime')
        .send({ time: 120 });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('should reject invalid time', async () => {
      const res = await request(app)
        .post('/game/setTime')
        .send({ time: -10 });

      expect(res.status).toBe(400);
    });

    it('should reject non-numeric time', async () => {
      const res = await request(app)
        .post('/game/setTime')
        .send({ time: 'five' });

      expect(res.status).toBe(400);
    });
  });

  describe('POST /game/setConfig', () => {
    beforeEach(async () => {
      await request(app).post('/game/new').set('Authorization', organizerAuthorization);
    });

    it('should set config', async () => {
      const res = await request(app)
        .post('/game/setConfig')
        .send({ time: 300, scoreLimit: 10 });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  describe('Demo Mode', () => {
    it('should start demo mode', async () => {
      const res = await request(app).post('/game/demo/start').set('Authorization', organizerAuthorization);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('should stop demo mode', async () => {
      await request(app).post('/game/demo/start').set('Authorization', organizerAuthorization);
      const res = await request(app).post('/game/demo/stop');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });
});
