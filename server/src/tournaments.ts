import { Router } from 'express';
import { promises as fs } from 'fs';
import path from 'path';

type Data = Record<string, unknown>;
const object = (value: unknown): Data => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Data : {};
const array = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const text = (value: unknown, fallback = ''): string => typeof value === 'string' ? value : fallback;
const number = (value: unknown): number => typeof value === 'number' && Number.isFinite(value) ? value : 0;
const strings = (value: unknown): string[] => array(value).filter((item): item is string => typeof item === 'string');
const validId = (id: string): boolean => /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,159}$/.test(id);

function fixture(value: unknown): Data {
  const item = object(value);
  return { number: number(item.number), stage: text(item.stage), round: typeof item.round === 'number' ? number(item.round) : null, leg: typeof item.leg === 'number' ? number(item.leg) : null, botIds: strings(item.botIds) };
}

function match(value: unknown): Data | null {
  if (!value || typeof value !== 'object') return null;
  const item = object(value);
  return {
    ...fixture(value), winnerId: typeof item.winnerId === 'string' ? item.winnerId : null,
    durationSeconds: number(item.durationSeconds), endedAt: text(item.endedAt),
    players: array(item.players).map(value => {
      const player = object(value), stats = object(player.stats);
      return { botId: text(player.botId), name: text(player.name), tankId: text(player.tankId), score: number(player.score),
        stats: Object.fromEntries(['kills', 'deaths', 'damageDealt', 'shotsFired', 'shotsHit', 'powerUpsCollected'].map(key => [key, number(stats[key])])) };
    }),
  };
}

// Explicit projection keeps credentials, paths, map data and arbitrary report
// fields out of the browser-facing API, even for a hand-edited report.
export function projectTournament(value: unknown): Data {
  const report = object(value), config = object(report.config), current = object(report.currentMatch);
  return {
    id: text(report.id), name: text(report.name), status: text(report.status, 'unknown'),
    startedAt: text(report.startedAt), endedAt: text(report.endedAt), server: text(report.server),
    error: report.error ? 'The tournament stopped before all fixtures finished.' : null,
    config: { rounds: number(config.rounds), duration: number(config.duration), scoreLimit: number(config.scoreLimit), gridSize: text(config.gridSize), finalFfa: config.finalFfa === true },
    bots: array(report.bots).map(value => { const bot = object(value); return { id: text(bot.id), name: text(bot.name) }; }),
    schedule: array(report.schedule).map(fixture), matches: array(report.matches).map(match).filter(Boolean),
    standings: array(report.standings).map(value => {
      const row = object(value);
      return { id: text(row.id), name: text(row.name),
        ...Object.fromEntries(['played', 'wins', 'draws', 'losses', 'points', 'scoreFor', 'scoreAgainst', 'scoreDifference', 'damage', 'kills', 'deaths', 'shotsFired', 'shotsHit', 'powerUps'].map(key => [key, number(row[key])])),
        accuracy: row.accuracy === null ? null : number(row.accuracy) };
    }),
    currentMatch: report.currentMatch ? { ...fixture(current), status: text(current.status) } : null,
    final: match(report.final), championIds: strings(report.championIds), roundRobinLeaderIds: strings(report.roundRobinLeaderIds),
  };
}

export function createTournamentRouter(directory = path.join(__dirname, '../../bots/node/tournaments')): Router {
  const router = Router();
  async function read(id: string): Promise<Data> {
    if (!validId(id)) throw Object.assign(new Error('Tournament not found.'), { code: 'ENOENT' });
    const file = path.join(directory, id, 'tournament.json');
    const [root, resolved] = await Promise.all([fs.realpath(directory), fs.realpath(file)]);
    const relative = path.relative(root, resolved);
    if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) throw Object.assign(new Error('Tournament not found.'), { code: 'ENOENT' });
    if ((await fs.stat(resolved)).size > 20 * 1024 * 1024) throw new Error('Tournament report too large.');
    const report = JSON.parse(await fs.readFile(resolved, 'utf8'));
    if (report.id !== id) throw new Error('Tournament ID does not match its directory.');
    return projectTournament(report);
  }
  router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  router.get('/', async (_req, res) => {
    try {
      let entries;
      try { entries = await fs.readdir(directory, { withFileTypes: true }); }
      catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') { res.json({ tournaments: [] }); return; } throw error; }
      const reports = await Promise.all(entries.filter(entry => entry.isDirectory() && validId(entry.name)).map(async entry => {
        try {
          const report = await read(entry.name);
          return { id: report.id, name: report.name, status: report.status, startedAt: report.startedAt,
            completedMatches: array(report.matches).length, totalMatches: array(report.schedule).length };
        } catch { return null; }
      }));
      res.json({ tournaments: reports.filter((report): report is NonNullable<typeof report> => report !== null)
        .sort((a, b) => (Date.parse(text(b.startedAt)) || 0) - (Date.parse(text(a.startedAt)) || 0)) });
    } catch { res.status(503).json({ error: 'Tournament reports are temporarily unavailable.' }); }
  });
  router.get('/:id', async (req, res) => {
    try { res.json(await read(req.params.id)); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT' || (error as NodeJS.ErrnoException).code === 'ENOTDIR') res.status(404).json({ error: 'Tournament not found.' });
      else res.status(503).json({ error: 'Tournament report is temporarily unavailable.' });
    }
  });
  return router;
}
