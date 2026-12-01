import { createGame, fetchOrganizerAvailability, replayMatch, startMatch } from './api.js';
import { expandControlPanel } from './control-panel.js';
import { state } from './state.js';

let credentials = [], creating = false, showKeys = false;
let gameId;
let localOrganiser = false, starting = false;
let startFormGameId;
const waitingForBots = 'Waiting for at least two bots to register.';
const node = (tag, className, text) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
};
const field = id => document.getElementById(id);
function error(message = '') { field('setup-error').textContent = message; field('setup-error').hidden = !message; }

function updateOrganiserControls(gameState) {
  const replay = gameState?.status === 'finished' && Number.isInteger(gameState.round);
  const canStart = localOrganiser && Boolean(gameState?.gameId) && (gameState.status === 'waiting' || replay);
  const ready = canStart && gameState.tanks.filter(tank => tank.registered).length >= 2;
  field('local-start-form').hidden = !localOrganiser;
  field('game-setup-form').hidden = !localOrganiser;
  field('new-game-btn').hidden = !localOrganiser;
  field('setup-create').disabled = !localOrganiser || creating || starting;
  const input = field('local-start-token');
  input.disabled = !localOrganiser || starting || creating;
  const button = field('local-start-button');
  button.hidden = !canStart;
  button.textContent = replay ? 'Play Again' : 'Start Match';
  button.disabled = !ready || starting || creating;
  const status = field('local-start-status');
  if (!localOrganiser || startFormGameId !== gameState?.gameId) {
    input.value = '';
  }
  if (!canStart || startFormGameId !== gameState?.gameId) {
    status.textContent = '';
  }
  startFormGameId = gameState?.gameId;
  if (canStart && !ready) status.textContent = waitingForBots;
  if (ready && status.textContent === waitingForBots) status.textContent = '';
}

function toggleKeys(visible) {
  showKeys = visible;
  field('setup-toggle-keys').textContent = visible ? 'Hide keys' : 'Show keys';
  for (const input of field('setup-key-list').querySelectorAll('input')) input.type = visible ? 'text' : 'password';
}

function renderKeys(players) {
  credentials = players.map(player => ({ ...player, registered: false }));
  const rows = credentials.map(player => {
    const row = node('div', 'setup-key-row');
    player.heading = node('h4', '', `${player.name} · waiting for registration`);
    row.append(player.heading);
    const controls = node('div', 'setup-key-controls');
    const input = node('input'); input.type = 'password'; input.value = player.apiKey;
    input.readOnly = true; input.autocomplete = 'off'; input.spellcheck = false;
    input.setAttribute('aria-label', `${player.name} API key`);
    const copy = node('button', 'setup-secondary', 'Copy'); copy.type = 'button';
    copy.setAttribute('aria-label', `Copy ${player.name} API key`);
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(player.apiKey);
        field('setup-status').textContent = `${player.name} API key copied.`;
      } catch {
        toggleKeys(true); input.focus(); input.select();
        field('setup-status').textContent = 'Press Ctrl+C to copy the selected key.';
      }
    });
    controls.append(input, copy); row.append(controls); return row;
  });
  field('setup-key-list').replaceChildren(...rows);
  field('setup-keys').hidden = false; toggleKeys(false);
}

export function updateGameSetup(gameState) {
  updateOrganiserControls(gameState);
  if (!creating && credentials.length) {
    if (gameState.gameId !== gameId) {
      credentials = []; field('setup-key-list').replaceChildren(); field('setup-keys').hidden = true;
      field('setup-status').textContent = 'The game was replaced. Create a new game to get fresh keys.';
    } else {
      if (gameState.status !== 'waiting') {
        credentials = credentials.filter(player => {
          if (gameState.tanks.some(tank => tank.id === player.id)) return true;
          player.heading.parentElement?.remove();
          return false;
        });
      }
      for (const player of credentials) {
        const tank = gameState.tanks.find(tank => tank.id === player.id);
        if (!tank?.registered || player.registered) continue;
        player.registered = true;
        player.heading.textContent = `${player.name} · ${tank.name} registered`;
      }
    }
  }
}

export function showGameSetup() {
  expandControlPanel();
  const panel = field('game-setup'); panel.open = true;
  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (localOrganiser) field('local-start-token').focus({ preventScroll: true });
}

export function initGameSetup() {
  if (['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)) {
    fetchOrganizerAvailability().then(available => {
      localOrganiser = available;
      updateOrganiserControls(state.gameState);
    }).catch(() => { /* Keep the form hidden if availability cannot be checked. */ });
  }
  field('local-start-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (field('local-start-button').disabled) return;
    const input = field('local-start-token');
    const token = input.value;
    if (!token) return;
    const { gameId, round, status: matchStatus } = state.gameState;
    const replay = matchStatus === 'finished';
    input.value = '';
    starting = true;
    updateOrganiserControls(state.gameState);
    const status = field('local-start-status');
    status.textContent = replay ? 'Starting next round…' : 'Starting match…';
    try {
      if (replay) await replayMatch(gameId, round, token);
      else await startMatch(gameId, token);
      status.textContent = '';
      field('setup-status').textContent = replay ? 'New round started.' : 'Match started.';
    } catch (err) {
      status.textContent = err.message;
    } finally {
      starting = false;
      updateOrganiserControls(state.gameState);
    }
  });

  field('setup-toggle-keys').addEventListener('click', () => toggleKeys(!showKeys));
  field('game-setup-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (!localOrganiser || creating || starting) return;
    error();
    const input = field('local-start-token');
    const token = input.value;
    if (!token) {
      error('Enter the organiser token to create a game.');
      input.focus();
      return;
    }
    const settings = { botCount: Number(field('setup-bot-count').value), timeLimit: Number(field('setup-time').value), scoreLimit: Number(field('setup-score').value), gridSize: field('setup-map').value };
    input.value = '';
    creating = true;
    updateOrganiserControls(state.gameState);
    const controls = [...field('game-setup-form').querySelectorAll('input,select,button')]; controls.forEach(control => { control.disabled = true; });
    field('setup-create').textContent = 'Creating…';
    try {
      const result = await createGame(settings, token);
      if (!result.gameId || !Array.isArray(result.players) || !result.players.every(player => player.id && player.name && player.apiKey)) throw new Error('The server did not return match bot keys.');
      gameId = result.gameId;
      renderKeys(result.players);
      field('setup-status').textContent = 'Game created. You can start once two bots have registered.';
    } catch (err) { error(err.message); }
    finally {
      creating = false; controls.forEach(control => { control.disabled = false; });
      if (state.gameState && state.gameState.gameId === gameId) updateGameSetup(state.gameState);
      else updateOrganiserControls(state.gameState);
      field('setup-create').textContent = 'Create game & get keys';
    }
  });
}
