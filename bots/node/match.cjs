const { setTimeout: sleep } = require('node:timers/promises');
const { parseArgs } = require('node:util');

function normaliseAngle(angle) {
  return ((angle % 360) + 360) % 360;
}

function angleTo(from, to) {
  return normaliseAngle(Math.atan2(to.x - from.x, from.y - to.y) * 180 / Math.PI);
}

function angleDifference(from, to) {
  return normaliseAngle(to - from + 180) - 180;
}

function distance(from, to) {
  return Math.hypot(to.x - from.x, to.y - from.y);
}

function byDistance(position, entities, type) {
  return entities.filter(entity => entity.type === type)
    .map(entity => ({ ...entity, distance: distance(position, entity) }))
    .sort((first, second) => first.distance - second.distance);
}

async function aimAndFire(tank, target, command) {
  const aim = angleTo(tank, target);
  await command('turret', { angle: aim });
  const current = tank.chassisRotation + tank.turretRotation;
  if (target.distance <= 15 && tank.fireCooldownRemaining <= 0 &&
      Math.abs(angleDifference(current, aim)) <= 6) {
    await command('fire');
  }
}

// Reverse and turn after several blocked forward moves.
function createDriver() {
  let previousPosition;
  let blocked = 0;
  let reverseTicks = 0;
  let turnTicks = 0;
  return async function drive(tank, command, heading, travel = 'forward') {
    if (previousPosition && distance(tank, previousPosition) < 0.05) blocked++;
    else blocked = 0;
    previousPosition = undefined;
    if (blocked >= 8) {
      blocked = 0;
      reverseTicks = 4;
      turnTicks = 5;
    }
    if (reverseTicks > 0) {
      reverseTicks--;
      await command('move', { direction: 'backward' });
      return;
    }
    if (turnTicks > 0) {
      turnTicks--;
      await command('rotate', { direction: 'right' });
      return;
    }

    const difference = angleDifference(tank.chassisRotation, heading);
    if (Math.abs(difference) >= 15) {
      await command('rotate', { direction: difference > 0 ? 'right' : 'left' });
    } else {
      if (travel === 'forward') previousPosition = tank;
      await command('move', { direction: travel });
    }
  };
}

async function runBot(defaultName, createStrategy) {
  const { values } = parseArgs({ options: {
    'api-key': { type: 'string' },
    name: { type: 'string', default: defaultName },
    server: { type: 'string', default: 'http://localhost:3001' },
    help: { type: 'boolean', short: 'h' },
  } });
  if (values.help) {
    console.log('Usage: node ' + require('node:path').basename(process.argv[1]) +
      ' --api-key MATCH_KEY [--name "Bot Name"] [--server http://localhost:3001]');
    return;
  }
  const key = values['api-key'];
  if (!key) throw new Error('Pass the match key from Game Setup using --api-key.');
  const server = new URL(values.server);
  if (!['http:', 'https:'].includes(server.protocol)) throw new Error('Use an HTTP or HTTPS arena URL.');

  async function request(route, { body, authenticated = false, allowDead = false } = {}) {
    const headers = {};
    if (authenticated) headers['X-API-Key'] = key;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(new URL(route, server), {
      method: body === undefined ? 'GET' : 'POST',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    const data = await response.json();
    if (allowDead && response.status === 400 && data.error === 'Tank not found or dead') return;
    if (!response.ok) {
      const error = new Error(`${route}: ${data.error ?? response.status}`);
      error.status = response.status;
      throw error;
    }
    return data;
  }

  const { gameId } = await request('/game/state');
  if (!gameId) throw new Error('Create a match in Game Setup before launching a bot.');
  const registration = await request('/game/register', {
    body: { name: values.name },
    authenticated: true,
  });
  console.log(`Registered ${registration.name} (${registration.tankId}). Waiting for Start Match.`);

  const command = (action, body = {}) => request('/tank/' + action, { body, authenticated: true });
  let round;
  let lastTick;
  let strategy;
  while (true) {
    const state = await request('/game/state');
    if (state.gameId !== gameId) break;
    if (state.status !== 'running') {
      await sleep(250);
      continue;
    }
    if (state.round !== round || !strategy) {
      round = state.round;
      lastTick = undefined;
      strategy = createStrategy(state.grid);
      console.log(`Playing round ${round}.`);
    }
    if (state.tick !== lastTick) {
      lastTick = state.tick;
      try {
        const tank = await request('/tank/status', { authenticated: true });
        if (tank.alive) {
          const scan = await request('/tank/scan', { authenticated: true, allowDead: true });
          if (scan) await strategy(tank, scan.visible, command);
        } else {
          strategy = createStrategy(state.grid);
        }
      } catch (error) {
        // A match can be replaced between the state poll and the next tank request.
        if (error.status === 403 && (await request('/game/state')).gameId !== gameId) break;
        throw error;
      }
    }
    await sleep(80);
  }
  console.log('The match was replaced. Relaunch with a key from the new match.');
}

module.exports = { angleTo, angleDifference, distance, byDistance, aimAndFire, createDriver, runBot };
