/**
 * Tank Battle Server - Express App Factory
 *
 * Exports createApp() for testability
 */

import express, { Express } from 'express';
import cors from 'cors';
import { v4 as uuid } from 'uuid';
import { GameEngine, SpectatorState } from './game/GameEngine';
import { createTournamentRouter } from './tournaments';
import { createNamedGame, GameSetupError, registerGameBot, replayMatch, startMatch } from './manualGame';
import { organizerAvailability, requireOrganizer } from './organizer';

// --- Types ---
export interface RegisteredBot {
  id: string;
  name: string;
  apiKey: string;
  status: 'online' | 'offline' | 'in_game';
  lastSeen: number;
  assignedSlot: number | null;
  color: string | null;
}

export interface LobbySlot {
  index: number;
  botId: string | null;
  color: string;
  ready: boolean;
}

export const TANK_COLORS = [
  { id: 'cyan', hex: '#4ecca3', name: 'Cyan' },
  { id: 'magenta', hex: '#e94560', name: 'Magenta' },
  { id: 'gold', hex: '#ffd93d', name: 'Gold' },
  { id: 'purple', hex: '#a855f7', name: 'Purple' },
  { id: 'blue', hex: '#00bfff', name: 'Blue' },
  { id: 'orange', hex: '#ff6b35', name: 'Orange' },
];

// --- App State ---
export type GridSizeOption = 'small' | 'medium' | 'large';

export interface LobbyConfig {
  timeLimit: number;  // seconds (default: 180 = 3 min)
  scoreLimit: number; // first to X wins (default: 5)
  gridSize: GridSizeOption; // map size (default: 'medium' = 30x30)
}

// Map size presets: { width, height, obstacleCount, maxPowerUps }
export const GRID_SIZE_PRESETS: Record<GridSizeOption, { width: number; height: number; obstacleCount: number; maxPowerUps: number }> = {
  small: { width: 20, height: 20, obstacleCount: 12, maxPowerUps: 5 },
  medium: { width: 30, height: 30, obstacleCount: 20, maxPowerUps: 8 },
  large: { width: 50, height: 50, obstacleCount: 40, maxPowerUps: 12 },
};

export interface AppState {
  game: GameEngine;
  tankApiKeys: Map<string, string>;
  registeredBots: Map<string, RegisteredBot>;
  lobbySlots: LobbySlot[];
  lobbyConfig: LobbyConfig;
  broadcastLobbyState: () => void;
}

function createInitialLobbySlots(): LobbySlot[] {
  return [
    { index: 0, botId: null, color: 'cyan', ready: false },
    { index: 1, botId: null, color: 'magenta', ready: false },
  ];
}

/**
 * Create Express app with fresh state
 * @param onLobbyChange - Callback when lobby state changes (for WebSocket broadcast)
 */
export function createApp(onLobbyChange?: (state: AppState) => void, organizerToken?: string): { app: Express; state: AppState } {
  const app = express();
  const organizerOnly = requireOrganizer(organizerToken);

  app.use(cors());
  app.use(express.json());
  app.use('/tournaments', createTournamentRouter());

  // --- State ---
  const state: AppState = {
    game: new GameEngine(),
    tankApiKeys: new Map(),
    registeredBots: new Map(),
    lobbySlots: createInitialLobbySlots(),
    lobbyConfig: {
      timeLimit: 180,
      scoreLimit: 5,
      gridSize: 'medium',
    },
    broadcastLobbyState: () => {
      if (onLobbyChange) {
        onLobbyChange(state);
      }
    },
  };

  // --- Helper ---
  function getTankIdFromApiKey(apiKey: string): string | null {
    return state.tankApiKeys.get(apiKey) || null;
  }

  // --- REST API ---

  /**
   * GET /status
   */
  app.get('/status', (req, res) => {
    res.json({
      status: 'ok',
      game: {
        status: state.game.getState().status,
        tanks: state.game.getTankIds(),
        tick: state.game.getState().tick,
      },
    });
  });

  // --- Bot Registration API ---

  /**
   * POST /bot/register
   */
  app.post('/bot/register', (req, res) => {
    const { name } = req.body;

    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      return res.status(400).json({ error: 'Bot name is required' });
    }

    // Truncate to 16 Unicode characters (not bytes)
    const trimmedName = name.trim();
    const botName = [...trimmedName].slice(0, 16).join('');

    // Check if bot with same name already exists (case-sensitive)
    for (const bot of state.registeredBots.values()) {
      if (bot.name === botName) {
        return res.status(409).json({ error: 'Bot name already taken' });
      }
    }

    const botId = uuid();
    const apiKey = uuid();

    const bot: RegisteredBot = {
      id: botId,
      name: botName,
      apiKey,
      status: 'online',
      lastSeen: Date.now(),
      assignedSlot: null,
      color: null,
    };

    state.registeredBots.set(botId, bot);
    state.tankApiKeys.set(apiKey, botId);

    state.broadcastLobbyState();

    res.json({
      success: true,
      botId,
      apiKey,
      message: `Bot "${botName}" registered successfully!`,
    });
  });

  /**
   * POST /bot/heartbeat
   */
  app.post('/bot/heartbeat', (req, res) => {
    const apiKey = req.headers['x-api-key'] as string;
    if (!apiKey) {
      return res.status(401).json({ error: 'Missing API key' });
    }

    let foundBot: RegisteredBot | null = null;
    for (const bot of state.registeredBots.values()) {
      if (bot.apiKey === apiKey) {
        foundBot = bot;
        break;
      }
    }

    if (!foundBot) {
      return res.status(404).json({ error: 'Bot not found' });
    }

    foundBot.lastSeen = Date.now();
    foundBot.status = 'online';

    res.json({
      success: true,
      botId: foundBot.id,
      assignedSlot: foundBot.assignedSlot,
      gameStatus: state.game.getState().status,
    });
  });

  /**
   * GET /lobby
   */
  app.get('/lobby', (req, res) => {
    const now = Date.now();
    for (const bot of state.registeredBots.values()) {
      if (now - bot.lastSeen > 10000) {
        bot.status = 'offline';
      }
    }

    res.json({
      bots: Array.from(state.registeredBots.values()).map(b => ({
        id: b.id,
        name: b.name,
        status: b.status,
        assignedSlot: b.assignedSlot,
        color: b.color,
      })),
      slots: state.lobbySlots,
      colors: TANK_COLORS,
      config: state.lobbyConfig,
      maxSlots: 6,
      minSlots: 2,
    });
  });

  /**
   * POST /lobby/slot/add
   */
  app.post('/lobby/slot/add', (req, res) => {
    if (state.lobbySlots.length >= 6) {
      return res.status(400).json({ error: 'Maximum 6 slots allowed' });
    }

    const usedColors = state.lobbySlots.map(s => s.color);
    const availableColor = TANK_COLORS.find(c => !usedColors.includes(c.id));

    state.lobbySlots.push({
      index: state.lobbySlots.length,
      botId: null,
      color: availableColor?.id || 'cyan',
      ready: false,
    });

    state.broadcastLobbyState();
    res.json({ success: true, slots: state.lobbySlots });
  });

  /**
   * POST /lobby/slot/remove
   */
  app.post('/lobby/slot/remove', (req, res) => {
    if (state.lobbySlots.length <= 2) {
      return res.status(400).json({ error: 'Minimum 2 slots required' });
    }

    const { slotIndex } = req.body;

    // Validate slotIndex - if not provided or invalid, remove last slot (backwards compatible)
    const indexToRemove = (typeof slotIndex === 'number' && slotIndex >= 0 && slotIndex < state.lobbySlots.length)
      ? slotIndex
      : state.lobbySlots.length - 1;

    const removed = state.lobbySlots.splice(indexToRemove, 1)[0];

    if (removed?.botId) {
      const bot = state.registeredBots.get(removed.botId);
      if (bot) {
        bot.assignedSlot = null;
        bot.color = null;
      }
    }

    // Re-index all slots and update bot assignments
    state.lobbySlots.forEach((slot, i) => {
      slot.index = i;
      if (slot.botId) {
        const bot = state.registeredBots.get(slot.botId);
        if (bot) {
          bot.assignedSlot = i;
        }
      }
    });

    state.broadcastLobbyState();
    res.json({ success: true, slots: state.lobbySlots });
  });

  /**
   * POST /lobby/assign
   */
  app.post('/lobby/assign', (req, res) => {
    const { slotIndex, botId } = req.body;

    if (typeof slotIndex !== 'number' || slotIndex < 0 || slotIndex >= state.lobbySlots.length) {
      return res.status(400).json({ error: 'Invalid slot index' });
    }

    const slot = state.lobbySlots[slotIndex];

    if (slot.botId) {
      const prevBot = state.registeredBots.get(slot.botId);
      if (prevBot) {
        prevBot.assignedSlot = null;
        prevBot.color = null;
      }
    }

    if (botId === null) {
      slot.botId = null;
      slot.ready = false;
    } else {
      const bot = state.registeredBots.get(botId);
      if (!bot) {
        return res.status(404).json({ error: 'Bot not found' });
      }

      if (bot.assignedSlot !== null) {
        const prevSlot = state.lobbySlots[bot.assignedSlot];
        if (prevSlot) {
          prevSlot.botId = null;
          prevSlot.ready = false;
        }
      }

      slot.botId = botId;
      bot.assignedSlot = slotIndex;
      bot.color = slot.color;
      slot.ready = bot.status === 'online';
    }

    state.broadcastLobbyState();
    res.json({ success: true, slots: state.lobbySlots });
  });

  /**
   * POST /lobby/color
   */
  app.post('/lobby/color', (req, res) => {
    const { slotIndex, colorId } = req.body;

    if (typeof slotIndex !== 'number' || slotIndex < 0 || slotIndex >= state.lobbySlots.length) {
      return res.status(400).json({ error: 'Invalid slot index' });
    }

    if (!TANK_COLORS.find(c => c.id === colorId)) {
      return res.status(400).json({ error: 'Invalid color' });
    }

    const colorInUse = state.lobbySlots.some((s, i) => i !== slotIndex && s.color === colorId);
    if (colorInUse) {
      return res.status(400).json({ error: 'Color already in use' });
    }

    state.lobbySlots[slotIndex].color = colorId;

    const botId = state.lobbySlots[slotIndex].botId;
    if (botId) {
      const bot = state.registeredBots.get(botId);
      if (bot) bot.color = colorId;
    }

    state.broadcastLobbyState();
    res.json({ success: true, slots: state.lobbySlots });
  });

  /**
   * POST /lobby/config
   * Set game configuration (time limit, score limit, grid size)
   */
  app.post('/lobby/config', (req, res) => {
    const { timeLimit, scoreLimit, gridSize } = req.body;

    if (typeof timeLimit === 'number') {
      state.lobbyConfig.timeLimit = Math.max(30, Math.min(timeLimit, 3600)); // 30s - 1h
    }

    if (typeof scoreLimit === 'number') {
      state.lobbyConfig.scoreLimit = Math.max(1, Math.min(scoreLimit, 99)); // 1 - 99
    }

    if (typeof gridSize === 'string' && ['small', 'medium', 'large'].includes(gridSize)) {
      state.lobbyConfig.gridSize = gridSize as GridSizeOption;
    }

    state.broadcastLobbyState();
    res.json({ success: true, config: state.lobbyConfig });
  });

  /**
   * POST /lobby/start
   */
  app.post('/lobby/start', organizerOnly, (req, res) => {
    const assignedSlots = state.lobbySlots.filter(s => s.botId !== null);

    if (assignedSlots.length < 2) {
      return res.status(400).json({ error: 'Need at least 2 bots to start' });
    }

    for (const slot of assignedSlots) {
      const bot = state.registeredBots.get(slot.botId!);
      if (!bot || bot.status !== 'online') {
        return res.status(400).json({ error: `Bot in slot ${slot.index + 1} is offline` });
      }
    }

    if (state.game.isDemoMode()) {
      state.game.stopDemo();
    }

    // Apply grid size configuration before reset
    const gridPreset = GRID_SIZE_PRESETS[state.lobbyConfig.gridSize];
    state.game.setGridConfig(gridPreset);

    state.game.reset();
    state.tankApiKeys.clear();

    const tankIds: string[] = [];
    for (const slot of assignedSlots) {
      const bot = state.registeredBots.get(slot.botId!)!;
      const tankId = `tank${slot.index + 1}`;
      tankIds.push(tankId);

      state.tankApiKeys.set(bot.apiKey, tankId);
      bot.status = 'in_game';
    }

    // For now, only support 2 tanks
    state.game.setup(tankIds[0], tankIds[1]);

    // Apply lobby configuration
    state.game.setTime(state.lobbyConfig.timeLimit);
    state.game.setScoreLimit(state.lobbyConfig.scoreLimit);

    state.game.start();
    state.broadcastLobbyState();

    res.json({
      success: true,
      message: 'Game started!',
      tanks: assignedSlots.map(s => ({
        slot: s.index,
        tankId: `tank${s.index + 1}`,
        botName: state.registeredBots.get(s.botId!)?.name,
        color: s.color,
      })),
    });
  });

  // --- Tank API (requires API key) ---

  /**
   * Middleware to validate API key
   */
  function requireTankAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
    const apiKey = req.headers['x-api-key'] as string || req.query.apiKey as string;
    if (!apiKey) {
      return res.status(401).json({ error: 'Missing API key. Use X-API-Key header or ?apiKey=' });
    }

    const tankId = getTankIdFromApiKey(apiKey);
    if (!tankId) {
      return res.status(403).json({ error: 'Invalid API key' });
    }

    if (state.game.needsRegistration(tankId)) {
      return res.status(409).json({ error: 'Register this bot at POST /game/register first.' });
    }
    (req as any).tankId = tankId;
    next();
  }

  /**
   * POST /tank/move
   */
  app.post('/tank/move', requireTankAuth, (req, res) => {
    const tankId = (req as any).tankId;
    const { direction } = req.body;

    if (!['forward', 'backward'].includes(direction)) {
      return res.status(400).json({ error: 'Invalid direction. Use "forward" or "backward"' });
    }

    const success = state.game.tankMove(tankId, direction);
    res.json({ success, tankId, action: 'move', direction });
  });

  /**
   * POST /tank/rotate
   */
  app.post('/tank/rotate', requireTankAuth, (req, res) => {
    const tankId = (req as any).tankId;
    const { direction } = req.body;

    if (!['left', 'right'].includes(direction)) {
      return res.status(400).json({ error: 'Invalid direction. Use "left" or "right"' });
    }

    const success = state.game.tankRotateChassis(tankId, direction);
    res.json({ success, tankId, action: 'rotate', direction });
  });

  /**
   * POST /tank/turret
   */
  app.post('/tank/turret', requireTankAuth, (req, res) => {
    const tankId = (req as any).tankId;
    const { angle } = req.body;

    if (typeof angle !== 'number') {
      return res.status(400).json({ error: 'Invalid angle. Provide a number 0-360' });
    }

    const success = state.game.tankRotateTurret(tankId, angle);
    res.json({ success, tankId, action: 'turret', angle });
  });

  /**
   * POST /tank/fire
   */
  app.post('/tank/fire', requireTankAuth, (req, res) => {
    const tankId = (req as any).tankId;
    const success = state.game.tankFire(tankId);

    if (!success) {
      return res.json({ success: false, tankId, action: 'fire', reason: 'Cooldown active or tank dead' });
    }

    res.json({ success, tankId, action: 'fire' });
  });

  /**
   * GET /tank/scan
   */
  app.get('/tank/scan', requireTankAuth, (req, res) => {
    const tankId = (req as any).tankId;
    const result = state.game.tankScan(tankId);

    if (!result) {
      return res.status(400).json({ error: 'Tank not found or dead' });
    }

    res.json({
      tankId,
      position: result.position,
      visible: result.visible,
    });
  });

  /**
   * GET /tank/status
   */
  app.get('/tank/status', requireTankAuth, (req, res) => {
    const tankId = (req as any).tankId;
    const gameState = state.game.getState();
    const tankState = gameState.tanks.find((t) => t.id === tankId);

    if (!tankState) {
      return res.status(404).json({ error: 'Tank not found' });
    }

    res.json({
      tankId,
      ...tankState,
      score: gameState.score[tankId] || 0,
    });
  });

  // --- Game Control API ---

  /**
   * GET /game/state
   */
  app.get('/game/state', (req, res) => {
    res.json(state.game.getSpectatorState());
  });

  /**
   * POST /game/new
   */
  app.post('/game/new', organizerOnly, (req, res, next) => {
    try {
      res.set('Cache-Control', 'no-store').json(createNamedGame(state.game, state.tankApiKeys, req.body, GRID_SIZE_PRESETS));
    } catch (error) {
      if (error instanceof GameSetupError) res.status(400).json({ error: error.message });
      else next(error);
    }
  });

  app.post('/game/register', registerGameBot(state.game, state.tankApiKeys));

  /**
   * POST /game/start
   */
  app.get('/game/organizer', organizerAvailability(organizerToken));
  app.post('/game/start', organizerOnly, startMatch(state.game, state.tankApiKeys));
  app.post('/game/replay', organizerOnly, replayMatch(state.game));

  /**
   * POST /game/stop
   */
  app.post('/game/stop', (req, res) => {
    state.game.pause();
    res.json({ success: true, message: 'Game paused' });
  });

  /**
   * POST /game/resume
   */
  app.post('/game/resume', organizerOnly, (req, res) => {
    state.game.resume();
    res.json({ success: true, message: 'Game resumed' });
  });

  /**
   * POST /game/setTime
   */
  app.post('/game/setTime', (req, res) => {
    const { time } = req.body;
    if (typeof time !== 'number' || time < 0) {
      return res.status(400).json({ error: 'Invalid time value' });
    }
    state.game.setTime(time);
    res.json({ success: true, message: 'Time set to ' + time + ' seconds' });
  });

  /**
   * POST /game/setConfig
   */
  app.post('/game/setConfig', (req, res) => {
    const { time, scoreLimit } = req.body;
    if (typeof time === 'number' && time >= 0) {
      state.game.setTime(time);
    }
    if (typeof scoreLimit === 'number' && scoreLimit > 0) {
      state.game.setScoreLimit(scoreLimit);
    }
    res.json({ success: true, message: 'Config updated' });
  });

  /**
   * POST /game/demo/start
   */
  app.post('/game/demo/start', organizerOnly, (req, res) => {
    state.game.reset();
    state.game.startDemo();
    state.game.setup('tank1', 'tank2');
    state.game.start();
    res.json({ success: true, message: 'Demo mode started' });
  });

  /**
   * POST /game/demo/stop
   */
  app.post('/game/demo/stop', (req, res) => {
    state.game.stopDemo();
    res.json({ success: true, message: 'Demo mode stopped' });
  });

  /**
   * Reset state (for testing)
   */
  app.post('/test/reset', (req, res) => {
    state.game.reset();
    state.tankApiKeys.clear();
    state.registeredBots.clear();
    state.lobbySlots = createInitialLobbySlots();
    state.lobbyConfig = {
      timeLimit: 180,
      scoreLimit: 5,
      gridSize: 'medium',
    };
    res.json({ success: true });
  });

  return { app, state };
}
