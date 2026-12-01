// === API MODULE ===
// All HTTP calls to the server

// Use the page's origin; Vite proxies these routes during client development.
const API_BASE = '';

// === LOBBY API ===

export async function fetchLobbyState() {
  const response = await fetch(`${API_BASE}/lobby`);
  return response.json();
}

export async function assignBotToSlot(slotIndex, botId) {
  await fetch(`${API_BASE}/lobby/assign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slotIndex, botId }),
  });
}

export async function changeSlotColor(slotIndex, colorId) {
  await fetch(`${API_BASE}/lobby/color`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slotIndex, colorId }),
  });
}

export async function addSlot() {
  await fetch(`${API_BASE}/lobby/slot/add`, { method: 'POST' });
}

export async function removeSlot(slotIndex) {
  await fetch(`${API_BASE}/lobby/slot/remove`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slotIndex }),
  });
}

export async function setLobbyConfig(config) {
  await fetch(`${API_BASE}/lobby/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
  });
}

// === GAME CONTROL API ===

async function postGame(path, body, token) {
  const response = await fetch(`${API_BASE}${path}`, {
    method: 'POST', cache: 'no-store', redirect: 'error',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body || {}),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Game request failed.');
  return result;
}

export async function createGame(settings, token) {
  return postGame('/game/new', settings, token);
}

export async function fetchOrganizerAvailability() {
  const response = await fetch(`${API_BASE}/game/organizer`, { cache: 'no-store' });
  return response.ok && (await response.json()).localStart === true;
}

export async function startMatch(gameId, token) {
  return postGame('/game/start', { gameId }, token);
}

export async function replayMatch(gameId, round, token) {
  return postGame('/game/replay', { gameId, round }, token);
}

export async function stopGame() {
  await fetch(`${API_BASE}/game/stop`, { method: 'POST' });
}

export async function stopDemoMode() {
  await fetch(`${API_BASE}/game/demo/stop`, { method: 'POST' });
}
