import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { state } from './state.js';
import { initGameSetup, updateGameSetup } from './game-setup.js';

afterEach(() => {
  delete globalThis.document;
  delete globalThis.window;
  state.gameState = null;
});

test('the local token field accepts input before registration and Start Match needs only two bots', async t => {
  const fields = new Map();
  const getElementById = id => {
    if (!fields.has(id)) {
      fields.set(id, {
        hidden: true, disabled: true, value: '', textContent: '',
        events: new Map(),
        addEventListener(event, listener) { this.events.set(event, listener); },
      });
    }
    return fields.get(id);
  };
  globalThis.document = { getElementById };
  globalThis.window = { location: { hostname: 'arena.example' } };
  const form = getElementById('local-start-form');
  const token = getElementById('local-start-token');
  const start = getElementById('local-start-button');
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push(url);
    if (url === '/game/organizer') return { ok: true, json: async () => ({ localStart: true }) };
    assert.equal(options.headers.Authorization, 'Bearer fixture-token');
    assert.equal(token.value, '');
    assert.deepEqual(JSON.parse(options.body), url === '/game/replay'
      ? { gameId: 'match-1', round: 1 }
      : { gameId: 'match-1' });
    return { ok: true, json: async () => ({ success: true }) };
  });

  const roster = Array.from({ length: 4 }, () => ({ registered: false }));
  state.gameState = { gameId: 'match-1', round: 1, status: 'waiting', tanks: roster };
  initGameSetup();
  updateGameSetup(state.gameState);
  assert.equal(form.hidden, true);
  assert.deepEqual(requests, []);

  window.location.hostname = 'localhost';
  initGameSetup();
  await new Promise(setImmediate);
  assert.equal(form.hidden, false);
  assert.equal(token.disabled, false);
  assert.equal(start.disabled, true);
  token.value = 'fixture-token';

  roster[1].registered = true;
  updateGameSetup(state.gameState);
  assert.equal(start.disabled, true);
  assert.equal(token.value, 'fixture-token');
  roster[3].registered = true;
  updateGameSetup(state.gameState);
  assert.equal(start.disabled, false);
  await form.events.get('submit')({ preventDefault() {} });
  assert.deepEqual(requests, ['/game/organizer', '/game/start']);
  assert.equal(token.value, '');

  state.gameState.status = 'running';
  updateGameSetup(state.gameState);
  assert.equal(form.hidden, true);
  state.gameState.status = 'finished';
  state.gameState.tanks = roster.filter(tank => tank.registered);
  updateGameSetup(state.gameState);
  assert.equal(form.hidden, false);
  assert.equal(start.disabled, false);
  assert.equal(start.textContent, 'Play Again');
  token.value = 'fixture-token';
  await form.events.get('submit')({ preventDefault() {} });
  assert.deepEqual(requests, ['/game/organizer', '/game/start', '/game/replay']);
  assert.equal(token.value, '');
});
