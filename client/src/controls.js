// === CONTROLS MODULE ===
// Game controls and keyboard handlers

import { state, setViewMode, dismissOverlay, resetOverlay, resetConfettiTrigger } from './state.js';
import { getTankColors } from './config.js';
import * as api from './api.js';
import { showGameSetup } from './game-setup.js';

export function initControls() {
  // Keyboard handler for view mode switching
  document.addEventListener('keydown', handleKeydown);

  document.getElementById('maximise-arena').addEventListener('click', () => setArenaMaximised(true));
  document.getElementById('restore-arena').addEventListener('click', () => setArenaMaximised(false));

  // NEW GAME opens the named game and API-key setup form.
  document.getElementById('new-game-btn').addEventListener('click', handleNewGame);

  // Demo overlay click exits demo and opens game setup.
  document.getElementById('demo-overlay').addEventListener('click', handleDemoClick);

  // STOP button
  document.getElementById('stop-btn').addEventListener('click', handleStop);

  // Winner overlay click to dismiss
  document.getElementById('winner-overlay').addEventListener('click', handleWinnerClick);
}

function setArenaMaximised(maximised) {
  const restore = document.getElementById('restore-arena');
  document.body.classList.toggle('arena-maximised', maximised);
  restore.hidden = !maximised;
  const focusTarget = maximised ? restore : document.getElementById('maximise-arena');
  focusTarget.focus({ preventScroll: true });
}

function handleKeydown(e) {
  if (e.key === 'Escape' && document.body.classList.contains('arena-maximised')) {
    setArenaMaximised(false);
    return;
  }
  if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
  const viewModeEl = document.getElementById('view-mode');
  const keyNum = parseInt(e.key);

  if (keyNum >= 1 && keyNum <= 7) {
    if (keyNum === 1) {
      setViewMode(0);
      viewModeEl.textContent = 'ALL';
      viewModeEl.style.color = '#a855f7';
    } else {
      const tankIndex = keyNum - 2; // key 2 = tank 0, key 3 = tank 1, etc.
      const tank = state.gameState?.tanks?.[tankIndex];
      if (tank) {
        setViewMode(tankIndex + 1);
        const colors = getTankColors(tank);
        viewModeEl.textContent = tank.name || `TANK ${tankIndex + 1}`;
        viewModeEl.style.color = colors.body;
      }
    }
  }
}

async function handleNewGame() {
  try {
    // Stop demo mode if active
    if (state.gameState?.demoMode) {
      await api.stopDemoMode();
    }
    showGameSetup();
  } catch (err) {
    alert('Failed to open game setup: ' + err.message);
  }
}

async function handleDemoClick() {
  try {
    await api.stopDemoMode();
    showGameSetup();
  } catch (err) {
    alert('Failed to exit demo: ' + err.message);
  }
}

async function handleStop() {
  try {
    await api.stopGame();
  } catch (err) {
    alert('Failed to stop game: ' + err.message);
  }
}

function handleWinnerClick() {
  document.getElementById('winner-overlay').classList.remove('show');
  dismissOverlay();
}

export function updateGameControls(status) {
  const stopBtn = document.getElementById('stop-btn');
  const newGameBtn = document.getElementById('new-game-btn');
  const demoMode = state.gameState?.demoMode;

  const liveMatch = status === 'running' && !demoMode;
  stopBtn.style.display = liveMatch ? 'inline-block' : 'none';
  newGameBtn.style.display = liveMatch ? 'none' : 'inline-block';
}

export function handleGameStateChange() {
  const gameState = state.gameState;
  if (!gameState) return;
  if (state.viewMode > 0 && state.prevGameState?.tanks.length > gameState.tanks.length) {
    const selectedId = state.prevGameState.tanks[state.viewMode - 1]?.id;
    const index = gameState.tanks.findIndex(tank => tank.id === selectedId);
    setViewMode(index + 1);
    if (index === -1) {
      const viewModeEl = document.getElementById('view-mode');
      viewModeEl.textContent = 'ALL';
      viewModeEl.style.color = '#a855f7';
    }
  }

  // Track if we've seen a running game
  if (gameState.status === 'running') {
    state.hasSeenRunningGame = true;
  }

  // Reset overlay state when new game starts
  if (gameState.status !== 'finished') {
    resetOverlay();
    resetConfettiTrigger();
  }
}
