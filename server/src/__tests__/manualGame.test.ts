import { organizerAuthorization, organizerToken } from './organizerAuth';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../app';

describe('Named manual game setup', () => {
  let context: ReturnType<typeof createApp>;
  beforeEach(() => { context = createApp(undefined, organizerToken); });
  afterEach(() => { context.state.game.stop(); });

  it('preserves empty-request legacy keys and leaves the game waiting', async () => {
    const response = await request(context.app).post('/game/new').set('Authorization', organizerAuthorization).send({}).expect(200);
    expect(response.body.tank1.apiKey).toBeTruthy(); expect(response.body.tank2.apiKey).toBeTruthy();
    expect(response.body.players.map((player: { name: string }) => player.name)).toEqual(['Alpha', 'Omega']);
    expect(context.state.game.getState().status).toBe('waiting');
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('creates named players with unique working keys and chosen configuration', async () => {
    const response = await request(context.app).post('/game/new').set('Authorization', organizerAuthorization).send({ bots: [{ name: ' Red Team ' }, { name: 'Blue Team' }, { name: 'Gold Team' }], timeLimit: 60, scoreLimit: 3, gridSize: 'small' }).expect(200);
    const players = response.body.players as Array<{ id: string; name: string; apiKey: string }>;
    expect(players).toHaveLength(3); expect(new Set(players.map(player => player.apiKey)).size).toBe(3);
    for (const player of players) {
      await request(context.app).post('/game/register').set('X-API-Key', player.apiKey).send({ name: player.name }).expect(200);
      const status = await request(context.app).get('/tank/status').set('X-API-Key', player.apiKey).expect(200);
      expect(status.body.id).toBe(player.id); expect(status.body.name).toBe(player.name);
    }
    const state = context.state.game.getSpectatorState();
    expect(state.status).toBe('waiting'); expect(state.grid.width).toBe(20); expect(state.timeRemaining).toBe(60); expect(state.scoreLimit).toBe(3);
    expect(state.tanks[0].name).toBe('Red Team');
    expect(JSON.stringify(state)).not.toContain('apiKey');
    for (const player of players) expect(JSON.stringify(state)).not.toContain(player.apiKey);
  });

  it('requires two registered bots and excludes empty slots from the match', async () => {
    const created = await request(context.app).post('/game/new').set('Authorization', organizerAuthorization).send({ botCount: 6, gridSize: 'large' }).expect(200);
    expect(context.state.game.getState().tanks).toHaveLength(6); expect(context.state.game.getState().status).toBe('waiting');
    const players = created.body.players as Array<{ id: string; apiKey: string }>;
    const register = (key: string, name: string) =>
      request(context.app).post('/game/register').set('X-API-Key', key).send({ name });
    await request(context.app).get('/tank/status').set('X-API-Key', players[0].apiKey).expect(409);
    await request(context.app).post('/game/start').set('Authorization', organizerAuthorization).send({}).expect(409);
    await request(context.app).post('/game/register').send({ name: 'Scout' }).expect(401);
    await register('invalid', 'Scout').expect(403);
    await register(players[0].apiKey, '   ').expect(400);
    const first = await register(players[0].apiKey, ' Scout ').expect(200);
    expect(first.body).toEqual({ success: true, tankId: players[0].id, name: 'Scout' });
    await register(players[0].apiKey, 'Scout').expect(200);
    await register(players[0].apiKey, 'Other').expect(409);
    await register(players[1].apiKey, 'scout').expect(409);
    const pending = await request(context.app).get('/game/state').expect(200);
    expect(pending.body.gameId).toBe(created.body.gameId);
    expect(pending.body.tanks[0]).toMatchObject({ name: 'Scout', registered: true });
    expect(pending.body.tanks[1]).toMatchObject({ name: 'Bot 2', registered: false });
    await request(context.app).post('/game/start').set('Authorization', organizerAuthorization).send({}).expect(409);
    await register(players[3].apiKey, 'Racer').expect(200);
    await request(context.app).post('/game/start').set('Authorization', organizerAuthorization).send({}).expect(200);
    await register(players[0].apiKey, 'Scout').expect(200);
    const running = context.state.game.getSpectatorState();
    expect(running.status).toBe('running');
    expect(running.tanks.map(({ id, name }) => [id, name])).toEqual([['tank1', 'Scout'], ['tank4', 'Racer']]);
    expect(Object.keys(running.score)).toEqual(['tank1', 'tank4']);
    expect(Object.keys(running.visibility)).toEqual(['tank1', 'tank4']);
    expect(running.events.find(event => event.type === 'spawn')?.data.tanks).toEqual(['tank1', 'tank4']);
    for (const index of [1, 2, 4, 5]) {
      await register(players[index].apiKey, 'Late Bot').expect(403);
      await request(context.app).get('/tank/status').set('X-API-Key', players[index].apiKey).expect(403);
    }
    for (const index of [0, 3]) await request(context.app).get('/tank/status').set('X-API-Key', players[index].apiKey).expect(200);
  });

  it('invalidates old keys when a replacement game is created', async () => {
    const first = await request(context.app).post('/game/new').set('Authorization', organizerAuthorization).send({}).expect(200);
    const second = await request(context.app).post('/game/new').set('Authorization', organizerAuthorization).send({ bots: [{ name: 'One' }, { name: 'Two' }] }).expect(200);
    expect(first.body.tank1.apiKey).not.toBe(second.body.tank1.apiKey);
    await request(context.app).get('/tank/status').set('X-API-Key', first.body.tank1.apiKey).expect(403);
    await request(context.app).post('/game/register').set('X-API-Key', first.body.tank1.apiKey).send({ name: 'One' }).expect(403);
    await request(context.app).get('/tank/status').set('X-API-Key', second.body.tank1.apiKey).expect(409);
  });

  it('replays only the finished round with the same active roster, keys and settings', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      const api = request(context.app);
      const { body: match } = await api.post('/game/new').set('Authorization', organizerAuthorization).send({
        botCount: 4, timeLimit: 30, scoreLimit: 3, gridSize: 'small',
      }).expect(200);
      const { gameId, players } = match;
      const replay = (round: number) => api.post('/game/replay')
        .set('Authorization', organizerAuthorization).send({ gameId, round });
      await replay(1).expect(409);
      for (const index of [1, 3]) {
        await api.post('/game/register').set('X-API-Key', players[index].apiKey)
          .send({ name: `Scout ${index}` }).expect(200);
      }
      await api.post('/game/start').set('Authorization', organizerAuthorization).send({ gameId }).expect(200);
      await replay(1).expect(409);
      vi.advanceTimersByTime(31000);
      const ended = context.state.game.getState();
      expect(ended).toMatchObject({ status: 'finished', round: 1, timeRemaining: 0 });
      await api.post('/game/replay').set('X-API-Key', players[1].apiKey).send({ gameId, round: 1 }).expect(403);
      await replay(1).expect(200);

      const next = context.state.game.getState();
      expect(next).toMatchObject({ gameId, round: 2, status: 'running', timeRemaining: 30, tick: 0, scoreLimit: 3, winner: null });
      expect(next.grid.width).toBe(20);
      expect(next.tanks.map(({ id, name, color, registered }) => [id, name, color, registered]))
        .toEqual(ended.tanks.map(({ id, name, color, registered }) => [id, name, color, registered]));
      expect(next.score).toEqual({ tank2: 0, tank4: 0 });
      expect(next.events.map(event => event.type)).toEqual(['spawn']);
      for (const index of [1, 3]) {
        await api.get('/tank/status').set('X-API-Key', players[index].apiKey).expect(200);
      }
      await api.get('/tank/status').set('X-API-Key', players[0].apiKey).expect(403);
      vi.advanceTimersByTime(31000);
      await replay(1).expect(409);
      await replay(2).expect(200);
      expect(context.state.game.getState().round).toBe(3);
    } finally {
      context.state.game.stop();
      vi.useRealTimers();
    }
  });

  it('rejects invalid bot lists and names without destroying the current game', async () => {
    const original = await request(context.app).post('/game/new').set('Authorization', organizerAuthorization).send({}).expect(200);
    for (const bots of [[], [{ name: 'Only one' }], Array.from({ length: 7 }, (_, index) => ({ name: `${index}` })), [{ name: '' }, { name: 'Two' }], [{ name: '   ' }, { name: 'Two' }], [{ name: 'A'.repeat(17) }, { name: 'Two' }], [{ name: 42 }, { name: 'Two' }], [{ name: 'Same' }, { name: ' same ' }]]) {
      await request(context.app).post('/game/new').set('Authorization', organizerAuthorization).send({ bots }).expect(400);
      await request(context.app).get('/tank/status').set('X-API-Key', original.body.tank1.apiKey).expect(409);
    }
  });

  it('rejects invalid settings and inherited property names', async () => {
    for (const settings of [{ timeLimit: 0 }, { timeLimit: 30.5 }, { timeLimit: '60' }, { scoreLimit: 0 }, { scoreLimit: 100 }, { gridSize: 'huge' }, { gridSize: '__proto__' }, { bots: null }, { botCount: 7 }, { botCount: 3.5 }, { botCount: 2, bots: [] }])
      await request(context.app).post('/game/new').set('Authorization', organizerAuthorization).send(settings).expect(400);
  });

  it('counts Unicode names by characters rather than UTF-16 units', async () => {
    const response = await request(context.app).post('/game/new').set('Authorization', organizerAuthorization).send({ bots: [{ name: '🚀'.repeat(16) }, { name: 'Other' }] }).expect(200);
    expect(response.body.players[0].name).toBe('🚀'.repeat(16));
  });
});
