import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { createTournamentRouter } from '../tournaments';

describe('Tournament spectator API', () => {
  let root: string;
  beforeEach(() => { root = mkdtempSync(path.join(tmpdir(), 'tank-report-api-')); });
  afterEach(() => {
    // Only remove the verified test directory inside the system temporary directory.
    const target = path.resolve(root), parent = path.resolve(tmpdir());
    if (path.dirname(target) !== parent || !path.basename(target).startsWith('tank-report-api-')) throw new Error('Unsafe test cleanup path');
    rmSync(target, { recursive: true, force: true });
  });
  const app = (root: string) => { const result = express(); result.use('/tournaments', createTournamentRouter(root)); return result; };
  function report(id: string, startedAt = '2026-11-06T17:00:00Z') {
    return { id, name: 'Test tournament', status: 'complete', startedAt, server: 'http://localhost:3001', apiKey: 'private-root-key',
      config: { rounds: 1, duration: 30, scoreLimit: 1, gridSize: 'small', finalFfa: true, secret: 'private-config-key' },
      bots: [{ id: 'counter', name: 'Counter', apiKey: 'private-bot-key' }, { id: 'cover', name: 'Cover' }],
      schedule: [{ number: 1, stage: 'round-robin', round: 1, leg: 1, botIds: ['counter', 'cover'] }],
      matches: [{ number: 1, stage: 'round-robin', winnerId: 'counter', durationSeconds: 8,
        map: { secret: 'private-map' }, players: [{ botId: 'counter', name: 'Counter', score: 1, apiKey: 'private-player-key', stats: { kills: 1 } }] }],
      standings: [{ id: 'counter', name: 'Counter', points: 3, wins: 1, played: 1, accuracy: 100 }],
      final: { number: 2, stage: 'free-for-all', winnerId: 'cover', players: [{ botId: 'cover', name: 'Cover', score: 1 }] },
      championIds: ['cover'], roundRobinLeaderIds: ['counter'], currentMatch: null };
  }
  function save(value: ReturnType<typeof report>) {
    const directory = path.join(root, value.id); mkdirSync(directory, { recursive: true });
    writeFileSync(path.join(directory, 'tournament.json'), JSON.stringify(value));
  }
  it('lists saved tournaments newest first with progress', async () => {
    save(report('old')); save(report('new', '2026-11-06T18:00:00Z'));
    const response = await request(app(root)).get('/tournaments').expect(200);
    expect(response.body.tournaments.map((item: { id: string }) => item.id)).toEqual(['new', 'old']);
    expect(response.body.tournaments[0]).toMatchObject({ completedMatches: 1, totalMatches: 1 });
    expect(response.headers['cache-control']).toBe('no-store');
  });
  it('serves standings, fixtures and final without keys, paths or maps', async () => {
    save(report('test'));
    const response = await request(app(root)).get('/tournaments/test').expect(200);
    expect(response.body.standings[0]).toMatchObject({ name: 'Counter', points: 3 });
    expect(response.body.final.winnerId).toBe('cover');
    expect(JSON.stringify(response.body)).not.toMatch(/private-|apiKey|secret|"map"/);
  });
  it('handles an empty or not-yet-created reports directory', async () => {
    const response = await request(app(path.join(root, 'absent'))).get('/tournaments').expect(200);
    expect(response.body).toEqual({ tournaments: [] });
  });
  it('rejects unknown IDs and path traversal', async () => {
    await request(app(root)).get('/tournaments/missing').expect(404);
    await request(app(root)).get('/tournaments/..%2Fprivate').expect(404);
  });
  it('skips corrupt reports and mismatched IDs without exposing file errors', async () => {
    save(report('valid')); save(report('broken'));
    writeFileSync(path.join(root, 'broken', 'tournament.json'), '{invalid');
    mkdirSync(path.join(root, 'mismatch')); writeFileSync(path.join(root, 'mismatch', 'tournament.json'), JSON.stringify(report('different')));
    const response = await request(app(root)).get('/tournaments').expect(200);
    expect(response.body.tournaments.map((item: { id: string }) => item.id)).toEqual(['valid']);
    const broken = await request(app(root)).get('/tournaments/broken').expect(503);
    expect(broken.text).not.toContain(root);
  });
  it('reflects report updates on the next request', async () => {
    const value = report('live'); save({ ...value, status: 'running', matches: [], standings: [] });
    expect((await request(app(root)).get('/tournaments/live')).body.status).toBe('running');
    save(value);
    const response = await request(app(root)).get('/tournaments/live').expect(200);
    expect(response.body.status).toBe('complete'); expect(response.body.matches).toHaveLength(1);
  });
});
