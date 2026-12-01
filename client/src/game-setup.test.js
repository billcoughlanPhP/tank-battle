import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { state } from './state.js';
import { initGameSetup, updateGameSetup } from './game-setup.js';

afterEach(() => {
  delete globalThis.document;
  delete globalThis.window;
  state.gameState = null;
});

test('only local organisers can create a match, start with two registered bots, and replay', async t => {
  const fields = new Map();
  const element = () => ({
    hidden: true, disabled: true, value: '', textContent: '',
    events: new Map(),
    addEventListener(event, listener) { this.events.set(event, listener); },
    querySelectorAll() { return []; },
    replaceChildren() {},
    append() {},
    setAttribute() {},
    focus() {},
  });
  const getElementById = id => {
    if (!fields.has(id)) fields.set(id, element());
    return fields.get(id);
  };
  globalThis.document = { getElementById, createElement: element };
  globalThis.window = { location: { hostname: 'arena.example' } };
  const form = getElementById('local-start-form');
  const token = getElementById('local-start-token');
  const start = getElementById('local-start-button');
  const createForm = getElementById('game-setup-form');
  const create = () => createForm.events.get('submit')({ preventDefault() {} });
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push(url);
    if (url === '/game/organizer') return { ok: true, json: async () => ({ localStart: true }) };
    assert.equal(options.headers.Authorization, 'Bearer fixture-token');
    assert.equal(token.value, '');
    if (url === '/game/new') {
      assert.deepEqual(JSON.parse(options.body), { botCount: 4, timeLimit: 180, scoreLimit: 5, gridSize: 'large' });
      const players = [1, 2, 3, 4].map(id => ({ id: `tank${id}`, name: `Bot ${id}`, apiKey: `key-${id}` }));
      return { ok: true, json: async () => ({ gameId: 'match-1', players }) };
    }
    assert.deepEqual(JSON.parse(options.body), url === '/game/replay'
      ? { gameId: 'match-1', round: 1 }
      : { gameId: 'match-1' });
    return { ok: true, json: async () => ({ success: true }) };
  });

  initGameSetup();
  updateGameSetup(state.gameState);
  assert.equal(form.hidden, true);
  assert.equal(createForm.hidden, true);
  await create();
  assert.deepEqual(requests, []);

  window.location.hostname = 'localhost';
  initGameSetup();
  await new Promise(setImmediate);
  assert.equal(form.hidden, false);
  assert.equal(createForm.hidden, false);
  assert.equal(token.disabled, false);
  assert.equal(start.hidden, true);
  await create();
  assert.equal(getElementById('setup-error').hidden, false);
  assert.deepEqual(requests, ['/game/organizer']);
  getElementById('setup-bot-count').value = '4';
  getElementById('setup-time').value = '180';
  getElementById('setup-score').value = '5';
  getElementById('setup-map').value = 'large';
  token.value = 'fixture-token';
  await create();
  assert.equal(token.value, '');
  assert.equal(getElementById('setup-keys').hidden, false);

  const roster = Array.from({ length: 4 }, (_, index) => ({ id: `tank${index + 1}`, registered: false }));
  state.gameState = { gameId: 'match-1', round: 1, status: 'waiting', tanks: roster };
  updateGameSetup(state.gameState);
  assert.equal(start.hidden, false);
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
  assert.deepEqual(requests, ['/game/organizer', '/game/new', '/game/start']);
  assert.equal(token.value, '');

  state.gameState.status = 'running';
  updateGameSetup(state.gameState);
  assert.equal(start.hidden, true);
  state.gameState.status = 'finished';
  state.gameState.tanks = roster.filter(tank => tank.registered);
  updateGameSetup(state.gameState);
  assert.equal(form.hidden, false);
  assert.equal(start.disabled, false);
  assert.equal(start.textContent, 'Play Again');
  token.value = 'fixture-token';
  await form.events.get('submit')({ preventDefault() {} });
  assert.deepEqual(requests, ['/game/organizer', '/game/new', '/game/start', '/game/replay']);
  assert.equal(token.value, '');
});
