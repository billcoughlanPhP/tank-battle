const { angleTo, distance, byDistance, aimAndFire, createDriver, runBot } = require('./match.cjs');

function createSmartBot({ width, height }) {
  const drive = createDriver();
  const margin = 5;
  const rows = [margin, height / 3, height * 2 / 3, height - margin];
  const waypoints = rows.flatMap((y, index) => {
    const left = { x: margin, y };
    const right = { x: width - margin, y };
    return index % 2 === 0 ? [left, right] : [right, left];
  });
  waypoints.push({ x: width / 2, y: height / 2 });
  let waypointIndex = 0;

  return async (tank, visible, command) => {
    const enemies = byDistance(tank, visible, 'tank');
    // The server's scan currently reports tank IDs. Fall back to distance when HP is absent.
    const priority = enemy => enemy.distance + (enemy.data?.hp ?? 100) / 10;
    const [enemy] = enemies.sort((first, second) => priority(first) - priority(second));
    if (enemy) {
      await aimAndFire(tank, enemy, command);
      const heading = angleTo(tank, enemy);
      if (enemy.distance < 5 || (tank.hp < 40 && enemy.distance < 9)) {
        await drive(tank, command, heading, 'backward');
      } else if (enemy.distance < 10) {
        // Approach at an angle to keep moving while the turret tracks the target.
        const flank = tank.id === 'tank1' ? 60 : -60;
        await drive(tank, command, heading + flank);
      } else {
        await drive(tank, command, heading);
      }
      return;
    }

    const [powerUp] = byDistance(tank, visible, 'powerup');
    if (distance(tank, waypoints[waypointIndex]) < 3) {
      waypointIndex = (waypointIndex + 1) % waypoints.length;
    }
    const target = powerUp?.distance < 10 ? powerUp : waypoints[waypointIndex];
    const heading = angleTo(tank, target);
    const sweep = target === powerUp ? 0 : Math.sin(Date.now() / 500) * 45;
    await command('turret', { angle: (heading + sweep + 360) % 360 });
    await drive(tank, command, heading);
  };
}

runBot('Smart Bot', createSmartBot).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
