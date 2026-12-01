const routes = new Map([
  ['start', '/game/start'],
  ['resume', '/game/resume'],
  ['demo', '/game/demo/start'],
  ['lobby', '/lobby/start'],
]);

async function adminAction(action, port = process.env.PORT || '3001') {
  const route = routes.get(action);
  if (!route) throw new Error('Usage: node admin.cjs <start|resume|demo|lobby> [port]');
  const token = process.env.TANK_BATTLE_ADMIN_TOKEN;
  if (!token) throw new Error('Set TANK_BATTLE_ADMIN_TOKEN to the server’s organizer token.');
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) throw new Error('Invalid server port.');
  const response = await fetch(`http://127.0.0.1:${Number(port)}${route}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || `Organizer request failed (${response.status}).`);
  return result;
}

function localPort(server) {
  const url = new URL(server || 'http://localhost:3001');
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    throw new Error('Run organizer commands on the Tank Battle server host.');
  }
  return url.port || '80';
}

module.exports = { adminAction, localPort };

if (require.main === module) {
  adminAction(process.argv[2], process.argv[3])
    .then(result => console.log(result.message || 'Organizer command completed.'))
    .catch(error => { console.error(error.message); process.exitCode = 1; });
}
