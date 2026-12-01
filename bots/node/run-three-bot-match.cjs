const path = require('node:path');
const botDirectory = __dirname;
const { api, sleep, setServer } = require(path.join(botDirectory, 'common.cjs'));
const { createActions } = require(path.join(botDirectory, 'runner.cjs'));
const { bots } = require(path.join(botDirectory, 'bots.json'));
const { adminAction, localPort } = require('../../server/admin.cjs');

async function main(server) {
  setServer(server);
  const organizerPort = localPort(server);
  if (!process.env.TANK_BATTLE_ADMIN_TOKEN) throw Error('Set TANK_BATTLE_ADMIN_TOKEN before running a match.');
  const current = await api('/status');
  if (current.game.status !== 'finished' && (current.game.status !== 'waiting' || current.game.tanks.length)) {
    throw new Error('The arena already contains a game.');
  }

  const controllers = bots.map(({ module, factory }) => require(path.join(botDirectory, module))[factory]());
  const { gameId, players } = await api('/game/new', {
    botCount: bots.length,
    timeLimit: 60,
    scoreLimit: 5,
    gridSize: 'medium',
  });
  for (const [index, player] of players.entries()) player.name = bots[index].name;
  const lineup = new Map(players.map((player, index) => [player.id, { ...player, control: controllers[index] }]));
  await Promise.all(players.map(async ({ id, name, apiKey }) => {
    const tank = await api('/game/register', { name }, apiKey);
    if (tank.tankId !== id) throw new Error(`Could not connect ${name}.`);
  }));

  await adminAction('start', organizerPort);
  console.log(`Started ${players.map(player => player.name).join(', ')}. Time limit: 60 seconds.`);
  let lastTick = -1;
  const deadline = Date.now() + 100000;
  while (Date.now() < deadline) {
    const state = await api('/game/state');
    if (state.gameId !== gameId) {
      throw new Error('The arena switched to another match.');
    }
    if (state.status === 'finished') {
      console.log(JSON.stringify({
        status: state.status,
        winner: lineup.get(state.winner)?.name ?? null,
        scores: players.map(({ id, name }) => ({ name, score: state.score[id] })),
        timeRemaining: state.timeRemaining,
      }));
      return;
    }
    if (state.status !== 'running') throw new Error(`Match ${state.status}.`);
    if (lastTick !== state.tick) {
      lastTick = state.tick;
      const { drive, fire } = createActions(state.grid);
      await Promise.all(state.tanks.filter(tank => tank.alive).map(tank => {
        const { apiKey, control } = lineup.get(tank.id);
        return control(tank, state, apiKey, drive, fire);
      }));
    }
    await sleep(65);
  }
  throw new Error('The match did not finish within the expected time.');
}

main(process.argv[2]).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
