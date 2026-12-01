import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { requireOrganizer } from '../organizer';
import { organizerAuthorization, organizerToken } from './organizerAuth';

it('denies game creation and every start route to ordinary clients and to registered bots', async () => {
  const { app } = createApp(undefined, organizerToken);
  const { body } = await request(app).post('/game/new').set('Authorization', organizerAuthorization).expect(200);
  for (const { apiKey, name } of body.players) {
    await request(app).post('/game/register').set('X-API-Key', apiKey).send({ name }).expect(200);
  }

  for (const path of ['/game/new', '/game/start', '/game/resume', '/game/demo/start', '/lobby/start']) {
    await request(app).post(path).expect(403);
    await request(app).post(path)
      .set('Authorization', `Bearer ${body.players[0].apiKey}`)
      .set('X-API-Key', body.players[0].apiKey)
      .set('X-Forwarded-For', '127.0.0.1')
      .expect(403);
  }
  const state = await request(app).get('/game/state').expect(200);
  expect(state.body.status).toBe('waiting');
  expect(state.body.gameId).toBe(body.gameId);
});

it('checks the socket address and fails closed without a configured credential', () => {
  const req = (remoteAddress: string) => ({
    socket: { remoteAddress, localAddress: '127.0.0.1', localPort: 3001 },
    headers: {},
    get: (header: string) => ({ Authorization: organizerAuthorization, Host: 'localhost:3001' })[header as 'Authorization' | 'Host'],
  }) as unknown as Request;
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  const next: NextFunction = vi.fn();

  requireOrganizer(organizerToken)(req('192.0.2.10'), res as unknown as Response, next);
  requireOrganizer('')(req('127.0.0.1'), res as unknown as Response, next);
  expect(res.status).toHaveBeenNthCalledWith(1, 403);
  expect(res.status).toHaveBeenNthCalledWith(2, 403);
  expect(next).not.toHaveBeenCalled();
  requireOrganizer(organizerToken)(req('::ffff:127.0.0.1'), res as unknown as Response, next);
  expect(next).toHaveBeenCalledOnce();
});

it('only advertises organiser controls to direct localhost connections', async () => {
  const { app } = createApp(undefined, organizerToken);
  const local = await request(app).get('/game/organizer').expect(200);
  expect(local.body).toEqual({ localStart: true });
  expect(local.headers['cache-control']).toBe('no-store');
  expect((await request(app).get('/game/organizer').set('Host', 'arena.example').expect(200)).body)
    .toEqual({ localStart: false });
  expect((await request(app).get('/game/organizer').set('Forwarded', 'for=192.0.2.10').expect(200)).body)
    .toEqual({ localStart: false });
  expect((await request(app).get('/game/organizer').set('Host', 'localhost:5173').expect(200)).body)
    .toEqual({ localStart: false });
  const disabled = createApp(undefined, '').app;
  expect((await request(disabled).get('/game/organizer').expect(200)).body).toEqual({ localStart: false });
});

it('creates a match only for the local organiser and leaves its keys and state intact on refusal', async () => {
  const { app } = createApp(undefined, organizerToken);
  const post = () => request(app).post('/game/new').send({ botCount: 3 });
  await post().expect(403);
  await post().set('Authorization', 'Bearer wrong').expect(403);
  await post().set('Authorization', organizerAuthorization).set('Host', 'arena.example').expect(403);
  await post().set('Authorization', organizerAuthorization).set('Origin', 'http://arena.example').expect(403);
  await post().set('Authorization', organizerAuthorization).set('Forwarded', 'for=192.0.2.10').expect(403);
  const requestFromBrowser = post().set('Authorization', organizerAuthorization);
  const { body: match } = await requestFromBrowser.set('Origin', new URL(requestFromBrowser.url).origin).expect(200);
  expect(match.players).toHaveLength(3);
  await post().expect(403);
  const { body: state } = await request(app).get('/game/state').expect(200);
  expect(state.gameId).toBe(match.gameId);
  const { apiKey, name } = match.players[0];
  await request(app).post('/game/register').set('X-API-Key', apiKey).send({ name }).expect(200);
});

it('accepts a same-origin browser start after registration and rejects forwarded or stale requests', async () => {
  const { app, state } = createApp(undefined, organizerToken);
  const start = () => request(app).post('/game/start').set('Authorization', organizerAuthorization);
  await start().expect(409);
  const { body } = await request(app).post('/game/new').set('Authorization', organizerAuthorization).send({ botCount: 4 }).expect(200);
  const pending = start();
  await pending.set('Origin', new URL(pending.url).origin).send({ gameId: body.gameId }).expect(409);
  for (const { apiKey, name } of body.players.slice(0, 2)) {
    await request(app).post('/game/register').set('X-API-Key', apiKey).send({ name }).expect(200);
  }
  await start().set('Origin', 'http://arena.example').send({ gameId: body.gameId }).expect(403);
  await start().set('Host', 'arena.example').send({ gameId: body.gameId }).expect(403);
  await start().set('X-Forwarded-For', '192.0.2.10').send({ gameId: body.gameId }).expect(403);
  await start().send({ gameId: 'previous-match' }).expect(409);
  const ready = start();
  try {
    await ready.set('Origin', new URL(ready.url).origin).send({ gameId: body.gameId }).expect(200);
    expect(state.game.getState().status).toBe('running');
    expect(state.game.getTankIds()).toEqual(['tank1', 'tank2']);
  } finally {
    state.game.stop();
  }
});
