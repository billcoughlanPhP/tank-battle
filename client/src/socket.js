// === SOCKET MODULE ===
// WebSocket connection and event handling

import { io } from 'socket.io-client';
import { state, updateGameState, updateLobbyState, setScreenShake, addDamageNumber } from './state.js';
import { CELL_SIZE } from './config.js';
import { createExplosion } from './particles.js';

let socket = null;
let onLobbyStateUpdate = null;
let onGameStateUpdate = null;

export function initSocket(callbacks = {}) {
  onLobbyStateUpdate = callbacks.onLobbyStateUpdate;
  onGameStateUpdate = callbacks.onGameStateUpdate;

  socket = io();

  socket.on('connect', () => {
    console.log('Connected to server');
  });

  socket.on('disconnect', () => {
    console.log('Disconnected from server');
  });

  // Lobby state updates
  socket.on('lobbyState', (newState) => {
    updateLobbyState(newState);
    if (onLobbyStateUpdate) {
      onLobbyStateUpdate(newState);
    }
  });

  // Game state updates
  socket.on('gameState', (newState) => {
    updateGameState(newState);
    processGameEvents(newState);
    if (onGameStateUpdate) {
      onGameStateUpdate(newState);
    }
  });

  return socket;
}

function processGameEvents(gameState) {
  if (!gameState.events) return;

  gameState.events.forEach((event) => {
    if (event.type === 'hit') {
      createExplosion(event.data.position.x, event.data.position.y, 'hit');
      addDamageNumber({
        x: event.data.position.x * CELL_SIZE + CELL_SIZE / 2,
        y: event.data.position.y * CELL_SIZE,
        damage: event.data.blocked ? 'BLOCKED' : `-${event.data.damage || 20}`,
        life: 1,
        color: event.data.blocked ? '#00d4ff' : '#ff4444',
      });
      setScreenShake(event.data.blocked ? 3 : 5);
    }

    if (event.type === 'kill') {
      const victimTank = gameState.tanks.find((t) => t.id === event.data.victim);
      const vx = victimTank?.x || 10;
      const vy = victimTank?.y || 10;
      createExplosion(vx, vy, 'kill');
      addDamageNumber({
        x: vx * CELL_SIZE + CELL_SIZE / 2,
        y: vy * CELL_SIZE,
        damage: 'DESTROYED',
        life: 1.5,
        color: '#ff4444',
      });
      setScreenShake(15);
    }
  });
}

export function getSocket() {
  return socket;
}
