import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { state } from './state.js';
import { renderMatchStats } from './scoreboard.js';

let container;
const originalDocument = globalThis.document;
const originalGame = state.gameState;
const originalLobby = state.lobbyState;
const stats = () => ({ shotsFired: 10, shotsHit: 5, kills: 1, deaths: 2, damageDealt: 25, powerUpsCollected: 3, survivalTime: 12 });

beforeEach(() => {
  container = { innerHTML: '' };
  globalThis.document = { getElementById: id => id === 'match-stats' ? container : null };
  state.lobbyState = { slots: [{ botId: 'old-bot' }], bots: [{ id: 'old-bot', name: 'Old lobby name' }], colors: [] };
});
afterEach(() => {
  if (originalDocument === undefined) delete globalThis.document;
  else globalThis.document = originalDocument;
  state.gameState = originalGame; state.lobbyState = originalLobby;
});

test('three-player win table uses names and colours from the finished match by tank ID', () => {
  state.gameState = { status: 'finished', tanks: [
    { id: 'tank3', name: 'Gold Runner', color: '#123456' },
    { id: 'tank1', name: 'Counter', color: '#4ecca3' },
    { id: 'tank2', name: 'Cover', color: '#e94560' },
  ] };
  renderMatchStats({ tank2: stats(), tank3: stats(), tank1: stats() });
  assert.match(container.innerHTML, /#4ecca3[^>]*>Counter<\/td>/);
  assert.match(container.innerHTML, /#e94560[^>]*>Cover<\/td>/);
  assert.match(container.innerHTML, /#123456[^>]*>Gold Runner<\/td>/);
  assert.doesNotMatch(container.innerHTML, /ALPHA|BRAVO|CHARLIE|Old lobby name/);
});

test('two-player result columns also use the custom match names', () => {
  state.gameState = { tanks: [
    { id: 'tank1', name: 'Red Scout', color: '#4ecca3' },
    { id: 'tank2', name: 'Blue Guard', color: '#e94560' },
  ] };
  renderMatchStats({ tank1: stats(), tank2: stats() });
  assert.match(container.innerHTML, /stats-header[^>]*>Red Scout</);
  assert.match(container.innerHTML, /stats-header[^>]*>Blue Guard</);
  assert.doesNotMatch(container.innerHTML, /ALPHA|BRAVO/);
});

test('custom result names are displayed as text rather than HTML', () => {
  state.gameState = { tanks: [
    { id: 'tank1', name: '<b>Scout</b>', color: '#4ecca3' },
    { id: 'tank2', name: 'Guard & Co', color: '#e94560' },
  ] };
  renderMatchStats({ tank1: stats(), tank2: stats() });
  assert.match(container.innerHTML, /&lt;b&gt;Scout&lt;\/b&gt;/);
  assert.match(container.innerHTML, /Guard &amp; Co/);
  assert.doesNotMatch(container.innerHTML, /<b>Scout<\/b>/);
});
