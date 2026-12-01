// === STATE MANAGEMENT ===

export const state = {
  // Game state from server
  gameState: null,
  prevGameState: null,
  lastUpdateTime: 0,

  // View mode: 0 = All, 1+ = Tank index only
  viewMode: 0,

  // Lobby state
  lobbyState: { bots: [], slots: [], colors: [], config: null },

  // Visual effects
  particles: [],
  confetti: [],
  damageNumbers: [],
  screenShake: 0,
  confettiTriggered: false,

  // UI state
  overlayDismissed: false,
  hasSeenRunningGame: false,
  lastScoreboardTankCount: 0,
};

// === GAME STATE HELPERS ===

export function getTank(tankId) {
  if (!state.gameState) return null;
  return state.gameState.tanks.find(t => t.id === tankId);
}

export function getTankByIndex(index) {
  if (!state.gameState || !state.gameState.tanks[index]) return null;
  return state.gameState.tanks[index];
}

export function getAllTanks() {
  return state.gameState?.tanks || [];
}

export function updateGameState(newState) {
  state.prevGameState = state.gameState;
  state.gameState = newState;
  state.lastUpdateTime = performance.now();
}

// === LOBBY STATE ===

export function updateLobbyState(newState) {
  state.lobbyState = newState;
}

// === VISUAL EFFECTS ===

export function addParticle(particle) {
  state.particles.push(particle);
}

export function addDamageNumber(damageNumber) {
  state.damageNumbers.push(damageNumber);
}

export function addConfettiPiece(piece) {
  state.confetti.push(piece);
}

export function setScreenShake(amount) {
  state.screenShake = amount;
}

export function resetConfettiTrigger() {
  state.confettiTriggered = false;
  state.confetti = [];
}

export function markConfettiTriggered() {
  state.confettiTriggered = true;
}

// === UI STATE ===

export function setViewMode(mode) {
  state.viewMode = mode;
}

export function dismissOverlay() {
  state.overlayDismissed = true;
}

export function resetOverlay() {
  state.overlayDismissed = false;
}

export function markGameSeen() {
  state.hasSeenRunningGame = true;
}

export function setLastScoreboardTankCount(count) {
  state.lastScoreboardTankCount = count;
}
