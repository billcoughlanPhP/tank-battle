/**
 * Tank Battle Server
 *
 * REST API for tank control + WebSocket for spectators
 */

import express from 'express';
import cors from 'cors';
import path from 'path';
import { existsSync } from 'fs';
import { createServer } from 'http';
import { Server as SocketIO } from 'socket.io';
import { v4 as uuid } from 'uuid';
import { GameEngine, SpectatorState } from './game/GameEngine';
import { createTournamentRouter } from './tournaments';
import { createNamedGame, GameSetupError, registerGameBot, replayMatch, startMatch } from './manualGame';
import { organizerAvailability, requireOrganizer } from './organizer';

const app = express();
const organizerOnly = requireOrganizer();
const httpServer = createServer(app);
const io = new SocketIO(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

app.use(cors());
app.use(express.json());
app.use('/tournaments', createTournamentRouter());

// Serve the Vite bundle; raw client modules contain npm imports browsers cannot resolve.
const clientPath = path.join(__dirname, '../../client/dist');
app.use(express.static(clientPath));
if (!existsSync(path.join(clientPath, 'index.html'))) {
  console.warn('Spectator UI is not built. Run "npm run build" in the client directory.');
  app.get('/', (_req, res) => {
    res.status(503).type('text').send(
      'Spectator UI is not built. Run "npm run build" in the client directory, then restart the server.'
    );
  });
}

// --- Game State ---
let game = new GameEngine();
const tankApiKeys: Map<string, string> = new Map(); // apiKey -> tankId

// --- Bot Registry ---
interface RegisteredBot {
  id: string;
  name: string;
  apiKey: string;
  status: 'online' | 'offline' | 'in_game';
  lastSeen: number;
  assignedSlot: number | null; // null = not assigned, 0-5 = slot index
  color: string | null;
}

const registeredBots: Map<string, RegisteredBot> = new Map(); // botId -> bot info

// Available colors for tanks
const TANK_COLORS = [
  { id: 'cyan', hex: '#4ecca3', name: 'Cyan' },
  { id: 'magenta', hex: '#e94560', name: 'Magenta' },
  { id: 'gold', hex: '#ffd93d', name: 'Gold' },
  { id: 'purple', hex: '#a855f7', name: 'Purple' },
  { id: 'blue', hex: '#00bfff', name: 'Blue' },
  { id: 'orange', hex: '#ff6b35', name: 'Orange' },
];

// Lobby state
interface LobbySlot {
  index: number;
  botId: string | null;
  color: string;
  ready: boolean;
}

let lobbySlots: LobbySlot[] = [
  { index: 0, botId: null, color: 'cyan', ready: false },
  { index: 1, botId: null, color: 'magenta', ready: false },
];

// Lobby game configuration
type GridSizeOption = 'small' | 'medium' | 'large';

interface LobbyConfig {
  timeLimit: number;  // seconds (default: 180 = 3 min)
  scoreLimit: number; // first to X wins (default: 5)
  gridSize: GridSizeOption; // map size (default: 'medium' = 30x30)
}

// Map size presets: { width, height, obstacleCount, maxPowerUps }
const GRID_SIZE_PRESETS: Record<GridSizeOption, { width: number; height: number; obstacleCount: number; maxPowerUps: number }> = {
  small: { width: 20, height: 20, obstacleCount: 12, maxPowerUps: 5 },
  medium: { width: 30, height: 30, obstacleCount: 20, maxPowerUps: 8 },
  large: { width: 50, height: 50, obstacleCount: 40, maxPowerUps: 12 },
};

let lobbyConfig: LobbyConfig = {
  timeLimit: 180,
  scoreLimit: 5,
  gridSize: 'medium',
};

// --- Helper ---
function getTankIdFromApiKey(apiKey: string): string | null {
  return tankApiKeys.get(apiKey) || null;
}

// --- REST API ---

/**
 * GET /status
 * Server status and game info
 */
app.get('/status', (req, res) => {
  res.json({
    status: 'ok',
    game: {
      status: game.getState().status,
      tanks: game.getTankIds(),
      tick: game.getState().tick,
    },
  });
});

// --- Bot Registration API ---

/**
 * POST /bot/register
 * Register a new bot with the server
 * Body: { name: string }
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
  for (const bot of registeredBots.values()) {
    if (bot.name === botName) {
      return res.status(409).json({ error: 'Bot name already taken' });
    }
  }

  // Create new bot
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

  registeredBots.set(botId, bot);
  tankApiKeys.set(apiKey, botId); // Map apiKey to botId for now

  // Notify spectators about new bot
  broadcastLobbyState();

  console.log(`Bot registered: ${botName} (${botId.substring(0, 8)}...)`);

  res.json({
    success: true,
    botId,
    apiKey,
    message: `Bot "${botName}" registered successfully!`,
  });
});

/**
 * POST /bot/heartbeat
 * Bot sends heartbeat to stay online
 * Header: X-API-Key
 */
app.post('/bot/heartbeat', (req, res) => {
  const apiKey = req.headers['x-api-key'] as string;
  if (!apiKey) {
    return res.status(401).json({ error: 'Missing API key' });
  }

  // Find bot by apiKey
  let foundBot: RegisteredBot | null = null;
  for (const bot of registeredBots.values()) {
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
    gameStatus: game.getState().status,
  });
});

/**
 * GET /lobby
 * Get lobby state (registered bots, slots, colors)
 */
app.get('/lobby', (req, res) => {
  // Update bot statuses (mark offline if no heartbeat for 10s)
  const now = Date.now();
  for (const bot of registeredBots.values()) {
    if (now - bot.lastSeen > 10000) {
      bot.status = 'offline';
    }
  }

  res.json({
    bots: Array.from(registeredBots.values()).map(b => ({
      id: b.id,
      name: b.name,
      status: b.status,
      assignedSlot: b.assignedSlot,
      color: b.color,
    })),
    slots: lobbySlots,
    colors: TANK_COLORS,
    config: lobbyConfig,
    maxSlots: 6,
    minSlots: 2,
  });
});

/**
 * POST /lobby/slot/add
 * Add a new slot (up to 6)
 */
app.post('/lobby/slot/add', (req, res) => {
  if (lobbySlots.length >= 6) {
    return res.status(400).json({ error: 'Maximum 6 slots allowed' });
  }

  // Find first unused color
  const usedColors = lobbySlots.map(s => s.color);
  const availableColor = TANK_COLORS.find(c => !usedColors.includes(c.id));

  lobbySlots.push({
    index: lobbySlots.length,
    botId: null,
    color: availableColor?.id || 'cyan',
    ready: false,
  });

  broadcastLobbyState();
  res.json({ success: true, slots: lobbySlots });
});

/**
 * POST /lobby/slot/remove
 * Remove a specific slot by index (minimum 2 slots must remain)
 */
app.post('/lobby/slot/remove', (req, res) => {
  const { slotIndex } = req.body;

  if (lobbySlots.length <= 2) {
    return res.status(400).json({ error: 'Minimum 2 slots required' });
  }

  // If no slotIndex provided, remove the last slot (backwards compatibility)
  const indexToRemove = slotIndex !== undefined ? slotIndex : lobbySlots.length - 1;

  if (indexToRemove < 0 || indexToRemove >= lobbySlots.length) {
    return res.status(400).json({ error: 'Invalid slot index' });
  }

  const removed = lobbySlots.splice(indexToRemove, 1)[0];

  // Unassign bot if was assigned to removed slot
  if (removed?.botId) {
    const bot = registeredBots.get(removed.botId);
    if (bot) {
      bot.assignedSlot = null;
      bot.color = null;
    }
  }

  // Re-index remaining slots
  lobbySlots.forEach((slot, i) => slot.index = i);

  broadcastLobbyState();
  res.json({ success: true, slots: lobbySlots });
});

/**
 * POST /lobby/assign
 * Assign a bot to a slot
 * Body: { slotIndex: number, botId: string | null }
 */
app.post('/lobby/assign', (req, res) => {
  const { slotIndex, botId } = req.body;

  if (typeof slotIndex !== 'number' || slotIndex < 0 || slotIndex >= lobbySlots.length) {
    return res.status(400).json({ error: 'Invalid slot index' });
  }

  const slot = lobbySlots[slotIndex];

  // Unassign previous bot from this slot
  if (slot.botId) {
    const prevBot = registeredBots.get(slot.botId);
    if (prevBot) {
      prevBot.assignedSlot = null;
      prevBot.color = null;
    }
  }

  if (botId === null) {
    // Just unassign
    slot.botId = null;
    slot.ready = false;
  } else {
    // Check if bot exists
    const bot = registeredBots.get(botId);
    if (!bot) {
      return res.status(404).json({ error: 'Bot not found' });
    }

    // Unassign bot from any previous slot
    if (bot.assignedSlot !== null) {
      const prevSlot = lobbySlots[bot.assignedSlot];
      if (prevSlot) {
        prevSlot.botId = null;
        prevSlot.ready = false;
      }
    }

    // Assign to new slot
    slot.botId = botId;
    bot.assignedSlot = slotIndex;
    bot.color = slot.color;
    slot.ready = bot.status === 'online';
  }

  broadcastLobbyState();
  res.json({ success: true, slots: lobbySlots });
});

/**
 * POST /lobby/color
 * Change slot color
 * Body: { slotIndex: number, colorId: string }
 */
app.post('/lobby/color', (req, res) => {
  const { slotIndex, colorId } = req.body;

  if (typeof slotIndex !== 'number' || slotIndex < 0 || slotIndex >= lobbySlots.length) {
    return res.status(400).json({ error: 'Invalid slot index' });
  }

  // Check if color is valid
  if (!TANK_COLORS.find(c => c.id === colorId)) {
    return res.status(400).json({ error: 'Invalid color' });
  }

  // Check if color is already used by another slot
  const colorInUse = lobbySlots.some((s, i) => i !== slotIndex && s.color === colorId);
  if (colorInUse) {
    return res.status(400).json({ error: 'Color already in use' });
  }

  lobbySlots[slotIndex].color = colorId;

  // Update bot color if assigned
  const botId = lobbySlots[slotIndex].botId;
  if (botId) {
    const bot = registeredBots.get(botId);
    if (bot) bot.color = colorId;
  }

  broadcastLobbyState();
  res.json({ success: true, slots: lobbySlots });
});

/**
 * POST /lobby/config
 * Set game configuration (time limit, score limit, grid size)
 * Body: { timeLimit?: number, scoreLimit?: number, gridSize?: 'small' | 'medium' | 'large' }
 */
app.post('/lobby/config', (req, res) => {
  const { timeLimit, scoreLimit, gridSize } = req.body;

  if (typeof timeLimit === 'number') {
    lobbyConfig.timeLimit = Math.max(30, Math.min(timeLimit, 3600)); // 30s - 1h
  }

  if (typeof scoreLimit === 'number') {
    lobbyConfig.scoreLimit = Math.max(1, Math.min(scoreLimit, 99)); // 1 - 99
  }

  if (typeof gridSize === 'string' && ['small', 'medium', 'large'].includes(gridSize)) {
    lobbyConfig.gridSize = gridSize as GridSizeOption;
  }

  broadcastLobbyState();
  res.json({ success: true, config: lobbyConfig });
});

/**
 * POST /lobby/start
 * Start game with assigned bots
 */
app.post('/lobby/start', organizerOnly, (req, res) => {
  // Check all slots have bots assigned and online
  const assignedSlots = lobbySlots.filter(s => s.botId !== null);

  if (assignedSlots.length < 2) {
    return res.status(400).json({ error: 'Need at least 2 bots to start' });
  }

  // Check all assigned bots are online
  for (const slot of assignedSlots) {
    const bot = registeredBots.get(slot.botId!);
    if (!bot || bot.status !== 'online') {
      return res.status(400).json({ error: `Bot in slot ${slot.index + 1} is offline` });
    }
  }

  // Stop demo if running
  if (game.isDemoMode()) {
    game.stopDemo();
  }

  // Apply grid size configuration before reset
  const gridPreset = GRID_SIZE_PRESETS[lobbyConfig.gridSize];
  game.setGridConfig(gridPreset);

  // Reset game (uses gridConfig)
  game.reset();
  tankApiKeys.clear();

  // Build tank info with names and colors
  const tankInfos: Array<{ id: string; name: string; color: string }> = [];
  for (const slot of assignedSlots) {
    const bot = registeredBots.get(slot.botId!)!;
    const tankId = `tank${slot.index + 1}`;
    const colorData = TANK_COLORS.find(c => c.id === slot.color);

    tankInfos.push({
      id: tankId,
      name: bot.name,
      color: colorData?.hex || '#ffffff',
    });

    // Map bot's apiKey to tankId
    tankApiKeys.set(bot.apiKey, tankId);
    bot.status = 'in_game';
  }

  // Setup game with all assigned tanks (including names and colors)
  game.setupMultiplayer(tankInfos);

  // Apply lobby configuration
  game.setTime(lobbyConfig.timeLimit);
  game.setScoreLimit(lobbyConfig.scoreLimit);

  game.onUpdate((state: SpectatorState) => {
    io.emit('gameState', state);
  });

  game.start();
  broadcastLobbyState();

  res.json({
    success: true,
    message: 'Game started!',
    tanks: tankInfos.map((t, i) => ({
      slot: assignedSlots[i].index,
      tankId: t.id,
      botName: t.name,
      color: t.color,
    })),
  });
});

/**
 * Broadcast lobby state to all connected spectators
 */
function broadcastLobbyState() {
  // Update bot statuses
  const now = Date.now();
  for (const bot of registeredBots.values()) {
    if (bot.status !== 'in_game' && now - bot.lastSeen > 10000) {
      bot.status = 'offline';
    }
  }

  io.emit('lobbyState', {
    bots: Array.from(registeredBots.values()).map(b => ({
      id: b.id,
      name: b.name,
      status: b.status,
      assignedSlot: b.assignedSlot,
      color: b.color,
    })),
    slots: lobbySlots,
    colors: TANK_COLORS,
    config: lobbyConfig,
  });
}

/**
 * POST /game/new
 * Create a new game
 */
app.post('/game/new', organizerOnly, (req, res, next) => {
  try {
    const result = createNamedGame(game, tankApiKeys, req.body, GRID_SIZE_PRESETS);
    io.emit('gameState', game.getSpectatorState());
    res.set('Cache-Control', 'no-store').json(result);
  } catch (error) {
    if (error instanceof GameSetupError) res.status(400).json({ error: error.message });
    else next(error);
  }
});

app.post('/game/register', registerGameBot(game, tankApiKeys, () => {
  io.emit('gameState', game.getSpectatorState());
}));

/**
 * POST /game/start
 * Start the game
 */
app.get('/game/organizer', organizerAvailability());
const publishRunningMatch = () => {
  game.onUpdate((state: SpectatorState) => {
    io.emit('gameState', state);
  });
  io.emit('gameState', game.getSpectatorState());
};
app.post('/game/start', organizerOnly, startMatch(game, tankApiKeys, publishRunningMatch));
app.post('/game/replay', organizerOnly, replayMatch(game, publishRunningMatch));

/**
 * POST /game/stop
 * Pause the game (can be resumed)
 */
app.post('/game/stop', (req, res) => {
  game.pause();
  io.emit('gameState', game.getSpectatorState());
  res.json({ success: true, message: 'Game paused' });
});

/**
 * POST /game/resume
 * Resume a paused game
 */
app.post('/game/resume', organizerOnly, (req, res) => {
  game.resume();
  io.emit('gameState', game.getSpectatorState());
  res.json({ success: true, message: 'Game resumed' });
});

/**
 * POST /game/setTime
 * Set the remaining time (only when paused or waiting)
 */
app.post('/game/setTime', (req, res) => {
  const { time } = req.body;
  if (typeof time !== 'number' || time < 0) {
    return res.status(400).json({ error: 'Invalid time value' });
  }
  game.setTime(time);
  io.emit('gameState', game.getSpectatorState());
  res.json({ success: true, message: 'Time set to ' + time + ' seconds' });
});

/**
 * POST /game/setConfig
 * Set time and score limit (only when paused or waiting)
 */
app.post('/game/setConfig', (req, res) => {
  const { time, scoreLimit } = req.body;
  if (typeof time === 'number' && time >= 0) {
    game.setTime(time);
  }
  if (typeof scoreLimit === 'number' && scoreLimit > 0) {
    game.setScoreLimit(scoreLimit);
  }
  io.emit('gameState', game.getSpectatorState());
  res.json({ success: true, message: 'Config updated' });
});

/**
 * GET /game/state
 * Get current game state (for spectators or debugging)
 */
app.get('/game/state', (req, res) => {
  res.json(game.getSpectatorState());
});

// --- Demo Mode ---

/**
 * Helper to start a demo game
 */
function startDemoGame() {
  game.reset();
  game.startDemo();
  game.setup('tank1', 'tank2');

  // Set demo restart callback
  game.setDemoRestartCallback(() => {
    if (game.isDemoMode()) {
      console.log('Demo: Auto-restarting game...');
      startDemoGame();
    }
  });

  game.onUpdate((state) => {
    io.emit('gameState', state);
  });

  game.start();
  io.emit('gameState', game.getSpectatorState());
  console.log('Demo mode started');
}

/**
 * POST /game/demo/start
 * Start demo mode with AI-controlled tanks
 */
app.post('/game/demo/start', organizerOnly, (req, res) => {
  startDemoGame();
  res.json({ success: true, message: 'Demo mode started' });
});

/**
 * POST /game/demo/stop
 * Stop demo mode
 */
app.post('/game/demo/stop', (req, res) => {
  game.stopDemo();
  io.emit('gameState', game.getSpectatorState());
  res.json({ success: true, message: 'Demo mode stopped' });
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

  if (game.needsRegistration(tankId)) {
    return res.status(409).json({ error: 'Register this bot at POST /game/register first.' });
  }
  (req as any).tankId = tankId;
  next();
}

/**
 * POST /tank/move
 * Move tank forward or backward
 * Body: { direction: "forward" | "backward" }
 */
app.post('/tank/move', requireTankAuth, (req, res) => {
  const tankId = (req as any).tankId;
  const { direction } = req.body;

  if (!['forward', 'backward'].includes(direction)) {
    return res.status(400).json({ error: 'Invalid direction. Use "forward" or "backward"' });
  }

  const success = game.tankMove(tankId, direction);
  res.json({ success, tankId, action: 'move', direction });
});

/**
 * POST /tank/rotate
 * Rotate tank chassis
 * Body: { direction: "left" | "right" }
 */
app.post('/tank/rotate', requireTankAuth, (req, res) => {
  const tankId = (req as any).tankId;
  const { direction } = req.body;

  if (!['left', 'right'].includes(direction)) {
    return res.status(400).json({ error: 'Invalid direction. Use "left" or "right"' });
  }

  const success = game.tankRotateChassis(tankId, direction);
  res.json({ success, tankId, action: 'rotate', direction });
});

/**
 * POST /tank/turret
 * Rotate tank turret to absolute angle
 * Body: { angle: number (0-360, 0 = North) }
 */
app.post('/tank/turret', requireTankAuth, (req, res) => {
  const tankId = (req as any).tankId;
  const { angle } = req.body;

  if (typeof angle !== 'number') {
    return res.status(400).json({ error: 'Invalid angle. Provide a number 0-360' });
  }

  const success = game.tankRotateTurret(tankId, angle);
  res.json({ success, tankId, action: 'turret', angle });
});

/**
 * POST /tank/fire
 * Fire the tank's cannon
 */
app.post('/tank/fire', requireTankAuth, (req, res) => {
  const tankId = (req as any).tankId;
  const success = game.tankFire(tankId);

  if (!success) {
    return res.json({ success: false, tankId, action: 'fire', reason: 'Cooldown active or tank dead' });
  }

  res.json({ success, tankId, action: 'fire' });
});

/**
 * GET /tank/scan
 * Get what the tank can currently see
 */
app.get('/tank/scan', requireTankAuth, (req, res) => {
  const tankId = (req as any).tankId;
  const result = game.tankScan(tankId);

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
 * Get tank's own status
 */
app.get('/tank/status', requireTankAuth, (req, res) => {
  const tankId = (req as any).tankId;
  const state = game.getState();
  const tankState = state.tanks.find((t) => t.id === tankId);

  if (!tankState) {
    return res.status(404).json({ error: 'Tank not found' });
  }

  res.json({
    tankId,
    ...tankState,
    score: state.score[tankId] || 0,
  });
});

// --- Test Endpoints ---

/**
 * POST /test/reset
 * Reset all state (for testing)
 */
app.post('/test/reset', (req, res) => {
  game.reset();
  tankApiKeys.clear();
  registeredBots.clear();
  lobbySlots = [
    { index: 0, botId: null, color: 'cyan', ready: false },
    { index: 1, botId: null, color: 'magenta', ready: false },
  ];
  lobbyConfig = {
    timeLimit: 180,
    scoreLimit: 5,
    gridSize: 'medium',
  };
  res.json({ success: true });
});

// --- WebSocket for Spectators ---

io.on('connection', (socket) => {
  console.log(`Spectator connected: ${socket.id}`);

  // Send current state immediately
  socket.emit('gameState', game.getSpectatorState());

  socket.on('disconnect', () => {
    console.log(`Spectator disconnected: ${socket.id}`);
  });
});

// --- Start Server ---

const PORT = process.env.PORT || 3001;
httpServer.listen(PORT, () => {
  console.log(`
╔════════════════════════════════════════════╗
║         TANK BATTLE SERVER v0.1.0          ║
╠════════════════════════════════════════════╣
║  REST API:    http://localhost:${PORT}         ║
║  WebSocket:   ws://localhost:${PORT}           ║
╠════════════════════════════════════════════╣
║  1. POST /game/new    - Create game        ║
║  2. node admin.cjs start - Start battle    ║
║  3. Open spectator UI in browser           ║
╚════════════════════════════════════════════╝
  `);
});
