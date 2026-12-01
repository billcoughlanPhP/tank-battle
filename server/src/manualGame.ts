import { v4 as uuid } from 'uuid';
import { RequestHandler } from 'express';
import { GameEngine } from './game/GameEngine';

export class GameSetupError extends Error {}
type Presets = Record<string, { width: number; height: number; obstacleCount: number; maxPowerUps: number }>;

function botName(value: unknown): string | undefined {
  if (typeof value !== 'string') return;
  const name = value.trim().normalize('NFC');
  if (name && [...name].length <= 16) return name;
}

export function registerGameBot(game: GameEngine, keys: Map<string, string>, onRegistered?: () => void): RequestHandler {
  return (req, res) => {
    const key = req.get('X-API-Key');
    if (!key) return res.status(401).json({ error: 'Send your match API key in X-API-Key.' });
    const tankId = keys.get(key);
    if (!tankId) return res.status(403).json({ error: 'Invalid match API key.' });
    const name = botName(req.body?.name);
    if (!name) return res.status(400).json({ error: 'Provide a bot name of 1–16 characters.' });
    const result = game.registerTank(tankId, name);
    if (result === 'invalid-slot') return res.status(403).json({ error: 'This key does not belong to a bot slot in this game.' });
    if (result === 'already-registered') return res.status(409).json({ error: 'This slot is already registered under another name.' });
    if (result === 'duplicate-name') return res.status(409).json({ error: 'Another bot has already registered that name.' });
    onRegistered?.();
    res.json({ success: true, tankId, name });
  };
}

export function startMatch(game: GameEngine, keys: Map<string, string>, onStarted?: () => void): RequestHandler {
  return (req, res) => {
    const state = game.getState();
    if (req.body?.gameId !== undefined && req.body.gameId !== state.gameId) {
      return res.status(409).json({ error: 'The match was replaced. Check the latest game before starting.' });
    }
    if (state.status !== 'waiting') {
      return res.status(400).json({ error: 'Game already started or finished' });
    }
    if (!state.gameId) {
      return res.status(409).json({ error: 'Create a match before starting.' });
    }
    if (!game.start()) {
      return res.status(409).json({ error: 'At least two bots must register before starting.' });
    }

    const unusedSlots = new Set(state.tanks.filter(tank => tank.registered === false).map(tank => tank.id));
    for (const [key, tankId] of keys) {
      if (unusedSlots.has(tankId)) keys.delete(key);
    }
    onStarted?.();
    res.json({ success: true, message: 'Game started!' });
  };
}

export function replayMatch(game: GameEngine, onStarted?: () => void): RequestHandler {
  return (req, res) => {
    const { gameId, round } = game.getState();
    if (!gameId || req.body?.gameId !== gameId || req.body?.round !== round) {
      return res.status(409).json({ error: 'The match or round has changed. Check the latest game before playing again.' });
    }
    if (!game.playAgain()) {
      return res.status(409).json({ error: 'Play Again is available once the current round has finished.' });
    }
    onStarted?.();
    res.json({ success: true, message: 'New round started!' });
  };
}

export function createNamedGame(game: GameEngine, keys: Map<string, string>, input: unknown, presets: Presets) {
  if (input !== undefined && (input === null || typeof input !== 'object' || Array.isArray(input))) throw new GameSetupError('Game settings must be an object.');
  const body = (input || {}) as Record<string, unknown>;
  const count = body.botCount;
  if (count !== undefined && (typeof count !== 'number' || !Number.isInteger(count) || count < 2 || count > 6 || body.bots !== undefined)) {
    throw new GameSetupError('Choose between 2 and 6 bot slots.');
  }
  const entries = typeof count === 'number'
    ? Array.from({ length: count }, (_, index) => ({ name: `Bot ${index + 1}` }))
    : body.bots === undefined ? [{ name: 'Alpha' }, { name: 'Omega' }] : body.bots;
  if (!Array.isArray(entries) || entries.length < 2 || entries.length > 6) throw new GameSetupError('Choose between 2 and 6 bots.');
  const names = entries.map((entry, index) => {
    if (!entry || typeof entry !== 'object' || typeof entry.name !== 'string') throw new GameSetupError(`Enter a name for bot ${index + 1}.`);
    const name = botName(entry.name);
    if (!name) throw new GameSetupError(`Bot ${index + 1} needs a name of 1–16 characters.`);
    return name;
  });
  if (new Set(names.map(name => name.toLowerCase())).size !== names.length) throw new GameSetupError('Give each bot a different name.');
  const timeLimit = body.timeLimit === undefined ? 180 : body.timeLimit;
  const scoreLimit = body.scoreLimit === undefined ? 5 : body.scoreLimit;
  const gridSize = body.gridSize === undefined ? 'medium' : body.gridSize;
  if (typeof timeLimit !== 'number' || !Number.isInteger(timeLimit) || timeLimit < 30 || timeLimit > 3600) throw new GameSetupError('Time limit must be 30–3600 seconds.');
  if (typeof scoreLimit !== 'number' || !Number.isInteger(scoreLimit) || scoreLimit < 1 || scoreLimit > 99) throw new GameSetupError('Score limit must be 1–99 kills.');
  if (typeof gridSize !== 'string' || !Object.prototype.hasOwnProperty.call(presets, gridSize)) throw new GameSetupError('Choose a small, medium or large map.');

  // Validate everything before touching the current game or its keys.
  const players = names.map((name, index) => ({ id: `tank${index + 1}`, name, color: GameEngine.DEFAULT_COLORS[index], apiKey: uuid() }));
  if (game.isDemoMode()) game.stopDemo();
  game.setGridConfig(presets[gridSize]);
  game.reset();
  keys.clear();
  for (const player of players) keys.set(player.apiKey, player.id);
  const gameId = uuid();
  game.setupMultiplayer(players.map(({ id, name, color }) => ({ id, name, color })), gameId);
  game.setTime(timeLimit); game.setScoreLimit(scoreLimit);
  return {
    success: true, message: 'Game created. The organiser can start once at least two bots register.',
    gameId, timeLimit, scoreLimit, gridSize, players,
    // Existing clients still use response.tank1.apiKey / response.tank2.apiKey.
    ...Object.fromEntries(players.map(player => [player.id, player])),
  };
}
