// === MAIN ENTRY POINT ===
// Initializes all modules and starts the game

import { state, markGameSeen, resetOverlay, resetConfettiTrigger } from './state.js';
import { initSocket } from './socket.js';
import { initLobby, renderLobby, exposeForTesting, hideLobbyModal } from './lobby.js';
import { initControls, updateGameControls, handleGameStateChange } from './controls.js';
import { renderScoreboard, renderMatchStats, getTankDisplayInfo } from './scoreboard.js';
import { initConfetti, createConfetti } from './particles.js';
import { initRenderer, render } from './renderer.js';
import { initControlPanel } from './control-panel.js';
import { initGameSetup, updateGameSetup } from './game-setup.js';

// Initialize everything when DOM is ready
document.addEventListener('DOMContentLoaded', init);

function init() {
  // Initialize modules
  initRenderer();
  initConfetti();
  initLobby();
  initControlPanel();
  initGameSetup();
  initControls();
  exposeForTesting();

  // Initialize socket with callbacks
  initSocket({
    onLobbyStateUpdate: handleLobbyStateUpdate,
    onGameStateUpdate: handleGameStateUpdate,
  });

  // Start render loop
  render();
}

function handleLobbyStateUpdate() {
  // Re-render lobby if modal is open
  if (document.getElementById('lobby-modal').classList.contains('show')) {
    renderLobby();
  }
}

function handleGameStateUpdate() {
  const gameState = state.gameState;
  if (!gameState) return;
  if (gameState.gameId && state.prevGameState?.gameId === gameState.gameId &&
      state.prevGameState.round !== gameState.round) {
    document.getElementById('events-log').replaceChildren();
    state.particles = [];
    state.damageNumbers = [];
    state.screenShake = 0;
  }
  if (gameState.status === 'running' && !gameState.demoMode &&
      document.getElementById('lobby-modal').classList.contains('show')) hideLobbyModal();

  // Update UI
  updateUI();
  updateGameSetup(gameState);

  // Handle state changes
  handleGameStateChange();
}

function updateUI() {
  const gameState = state.gameState;
  if (!gameState) return;

  // Update scoreboard
  renderScoreboard();

  // Update status display
  const statusEl = document.getElementById('game-status');
  if (gameState.demoMode) {
    statusEl.textContent = 'DEMO';
    statusEl.className = 'status demo';
  } else {
    statusEl.textContent = gameState.status.toUpperCase();
    statusEl.className = 'status ' + gameState.status;
  }

  // Update game controls
  updateGameControls(gameState.status);

  // Update time display
  const minutes = Math.floor(gameState.timeRemaining / 60);
  const seconds = Math.floor(gameState.timeRemaining % 60);
  const timeStr = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  document.getElementById('time-remaining').textContent = timeStr;

  // Update score limit
  if (gameState.scoreLimit !== undefined) {
    document.getElementById('score-limit').textContent = gameState.scoreLimit;
  }

  // Events log
  if (gameState.events && gameState.events.length > 0) {
    const log = document.getElementById('events-log');
    gameState.events
      .filter((event) => event.type !== 'spawn')
      .forEach((event) => {
        const div = document.createElement('div');
        div.className = 'event ' + event.type;
        div.textContent = formatEvent(event);
        log.insertBefore(div, log.firstChild);
      });
    while (log.children.length > 30) {
      log.removeChild(log.lastChild);
    }
  }

  // Track if we've seen a running game
  if (gameState.status === 'running') {
    markGameSeen();
  }

  // Demo overlay
  const demoOverlay = document.getElementById('demo-overlay');
  if (gameState.demoMode) {
    demoOverlay.classList.add('show');
  } else {
    demoOverlay.classList.remove('show');
  }

  // Winner overlay
  const overlay = document.getElementById('winner-overlay');
  if (gameState.status === 'finished' && !gameState.demoMode) {
    if (!state.overlayDismissed && state.hasSeenRunningGame) {
      const winnerText = document.getElementById('winner-text');
      const finalScore = document.getElementById('final-score');

      overlay.classList.add('show');

      // Winner display
      if (gameState.winner) {
        const winnerIndex = parseInt(gameState.winner.replace('tank', '')) - 1;
        const winnerInfo = getTankDisplayInfo(gameState.winner, winnerIndex);
        winnerText.textContent = `${winnerInfo.name} WINS!`;
        winnerText.className = 'winner-text';
        winnerText.style.color = winnerInfo.color;
        winnerText.style.textShadow = `0 0 30px ${winnerInfo.color}`;
      } else {
        winnerText.textContent = 'DRAW!';
        winnerText.className = 'winner-text tie';
        winnerText.style.color = '';
        winnerText.style.textShadow = '';
      }

      // Score display
      const tankIds = Object.keys(gameState.score).sort();
      if (tankIds.length === 2) {
        finalScore.textContent = `${gameState.score[tankIds[0]] || 0} - ${gameState.score[tankIds[1]] || 0}`;
      } else {
        finalScore.textContent = tankIds
          .map((id, i) => {
            const info = getTankDisplayInfo(id, i);
            return `${info.name}: ${gameState.score[id] || 0}`;
          })
          .join(' | ');
      }

      // Match stats
      renderMatchStats(gameState.matchStats);

      // Confetti
      if (!state.confettiTriggered) {
        createConfetti(gameState.winner);
      }
    }
  } else {
    overlay.classList.remove('show');
    resetOverlay();
    resetConfettiTrigger();
  }
}

function eventTankName(tankId) {
  const index = parseInt(tankId.replace('tank', ''), 10) - 1;
  return getTankDisplayInfo(tankId, index).name;
}

function formatEvent(event) {
  switch (event.type) {
    case 'hit':
      if (event.data.blocked) {
        return `🛡️ ${eventTankName(event.data.shooter)}'s shot BLOCKED by ${eventTankName(event.data.target)}'s shield!`;
      }
      return `💥 ${eventTankName(event.data.shooter)} hit ${eventTankName(event.data.target)} for ${event.data.damage} damage!`;
    case 'kill':
      return `☠️ ${eventTankName(event.data.killer)} DESTROYED ${eventTankName(event.data.victim)}!`;
    case 'powerup':
      if (event.data.action === 'collect') {
        const icons = {
          health: '❤️',
          shield: '🛡️',
          speed: '💨',
          rapidfire: '🔥',
          emp: '⚡',
        };
        const icon = icons[event.data.powerUp.type] || '✨';
        return `${icon} ${eventTankName(event.data.tankId)} collected ${event.data.powerUp.type.toUpperCase()}!`;
      }
      if (event.data.action === 'emp_hit') {
        return `⚡ ${eventTankName(event.data.tankId)} EMP'd ${eventTankName(event.data.targetId)} for ${event.data.duration}s!`;
      }
      return `✨ ${event.data.powerUp?.type?.toUpperCase() || 'POWERUP'} spawned`;
    case 'gameover':
      if (event.data.winner) {
        return `🏆 GAME OVER! Winner: ${eventTankName(event.data.winner)}`;
      }
      return `⚖️ GAME OVER! It's a DRAW!`;
    default:
      return `[${event.tick}] ${event.type}`;
  }
}
