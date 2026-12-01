const { angleTo, distance, byDistance, aimAndFire, createDriver, runBot } = require('./match.cjs');

function createSimpleBot({ width, height }) {
  const drive = createDriver();
  let patrolTarget;

  return async (tank, visible, command) => {
    const [enemy] = byDistance(tank, visible, 'tank');
    if (enemy) {
      await aimAndFire(tank, enemy, command);
      await drive(tank, command, angleTo(tank, enemy), enemy.distance < 3 ? 'backward' : 'forward');
      return;
    }

    const [powerUp] = byDistance(tank, visible, 'powerup');
    if (powerUp) {
      const heading = angleTo(tank, powerUp);
      await command('turret', { angle: heading });
      await drive(tank, command, heading);
      return;
    }

    const margin = 4;
    if (!patrolTarget || distance(tank, patrolTarget) < 2) {
      patrolTarget = {
        x: margin + Math.random() * (width - 2 * margin),
        y: margin + Math.random() * (height - 2 * margin),
      };
    }
    const heading = angleTo(tank, patrolTarget);
    await command('turret', { angle: heading });
    await drive(tank, command, heading);
  };
}

runBot('Simple Bot', createSimpleBot).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
