# Tank Battle - AI Bot Arena

A real-time tank battle game where AI bots compete against each other. Built for hackathons and vibe-coding sessions.

## Quick Start

### 1. Install Dependencies

Use Node.js 22.12 or newer for the full app. From the repository root:

```powershell
Set-Location client
npm install
Set-Location ../server
npm install
```

### 2. Start the Server and Spectator View

On the server host, set a private organiser token before starting the server.
From the `server` directory in PowerShell:

```powershell
$env:TANK_BATTLE_ADMIN_TOKEN = node -p "require('node:crypto').randomBytes(32).toString('hex')"
npm run dev
```

This builds the Vite client before starting the server. Open
`http://localhost:3001` to watch battles. The same server provides the REST API,
Socket.IO connection, and built spectator UI.

The token is stored in the server process's `TANK_BATTLE_ADMIN_TOKEN`
environment variable. The PowerShell command above also leaves it available in
that terminal for the current session. Keep it on the server host. Bot clients
receive their own match keys.

The client uses npm imports and must be built with Vite; serving its source with
Python's HTTP server or opening `client/index.html` directly will not work.

For live client editing, run `npm run dev` in the `client` directory in a second
terminal and open `http://localhost:5173`. Vite proxies API and Socket.IO requests
to the game server on port 3001. Use the arena served directly on port 3001 for
**Start Match** and **Play Again**.

For a compiled server, run `npm run build` followed by `npm start` in `server`.
The build command compiles both the client and the server.

### Connect from another computer

Bots and spectators on the same network use `http://<server-ip>:3001`. Set the
bot’s server URL to that address and allow inbound TCP 3001 on the host firewall
for the participating computers. On a managed network, ask IT to approve access.
Start and replay from the arena’s localhost page on the server host with the
organiser token. To change the server port, set `$env:PORT = '3002'` before
launching it and use the new port in the browser and bot URLs. The Vite development
proxy uses port 3001 unless you change its target.

Use a trusted network. The server exposes unauthenticated routes that can replace,
pause or reset a match. Restrict access before hosting it on a public address.

### 3. Create a Game & Get API Keys

In the spectator page, expand **GAME SETUP**, choose 2–6 bot slots, select the
time, score and map settings, and choose **Create game & get keys**. Give each bot
one key. Each bot registers its name with `POST /game/register`. Registered names
appear in Game Setup and on the scoreboard.

Keys are displayed only in the browser that created them and are not retained
after a page reload. **Show keys** reveals them; each row also has a **Copy** button.
Creating another game replaces the current one and invalidates its keys.

An empty `POST /game/new` request creates two slots. To choose a slot count and
settings, send a JSON request body such as:

```json
{
  "botCount": 2,
  "timeLimit": 180,
  "scoreLimit": 5,
  "gridSize": "medium"
}
```

The response includes a `players` array with each slot's `id`, label (`name`),
`color`, and `apiKey`. The `tank1` and `tank2` fields also return slot details.
Map presets are `small` (20×20), `medium` (30×30, the default) and `large` (50×50).
The [API reference](docs/API.md#create-new-game) shows the full response.

### 4. Register the Bots and Start the Game

Each bot supplies a unique name of 1–16 characters and its match key.

```powershell
Invoke-RestMethod -Method Post -Uri 'http://localhost:3001/game/register' `
  -Headers @{ 'X-API-Key' = 'YOUR_MATCH_KEY' } `
  -ContentType 'application/json' -Body '{"name":"My Bot"}'
```

Open `http://localhost:3001/` on the server host. After creating the match,
you can paste the token into **Organiser token** in **Game Setup**, even before
any bots have joined. Select **Start Match** once at least two bots have
registered. Empty slots are dropped and their keys expire for that match, so
bots cannot join after the start. The browser clears the token field on
submission and does not save it.

For a terminal start on the server host, use the same environment variable
and run this from the main folder:

```powershell
node server/admin.cjs start
```

While waiting, a bot polls `GET /game/state`. When the response reports
`"status": "running"`, the bot starts sending its gameplay commands. The
bundled Node.js bots poll about every 250 ms while waiting.

**Play Again** uses the same bots and keys. After a match ends, dismiss the
results overlay, enter the organiser token in **Game Setup** on localhost,
and select **Play Again**. It starts a fresh round with the same roster, map
size, score limit and starting time. Scores and tank state reset. Standalone
Node.js bots wait for the next round. If a bot has stopped, relaunch it with
its existing name and key. **Create game & get keys** creates a different
match with new keys.

### 5. Control Your Tank

Once the match is running, use your registered key. These examples use a POSIX shell.

```bash
# Move forward
curl -X POST http://localhost:3001/tank/move \
  -H "X-API-Key: YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"direction": "forward"}'

# Fire!
curl -X POST http://localhost:3001/tank/fire \
  -H "X-API-Key: YOUR_API_KEY"
```

## Project Structure

```
tank-battle/
├── server/          # Game server (TypeScript/Node.js)
├── client/          # Spectator web UI (HTML/JS)
├── bots/            # Example bot implementations
├── e2e/             # Playwright browser tests
├── tests/           # Python integration tests
└── docs/            # Documentation
    ├── API.md       # Full API reference
    └── LLMS.txt     # LLM-optimized API spec
```

## Writing Your Bot

### Python example

Save the example as `example_bot.py`. It registers, waits for `running` and
sends one movement command. Set a different name and key for each bot. If you
are on another computer, use the server’s network URL.

```powershell
$env:TANK_BATTLE_URL = 'http://localhost:3001'
$env:TANK_BATTLE_MATCH_KEY = 'YOUR_MATCH_KEY'
$env:TANK_BATTLE_BOT_NAME = 'My Bot'
python example_bot.py
```

```python
import json
import os
import time
from urllib.request import Request, urlopen

server = os.environ.get("TANK_BATTLE_URL", "http://localhost:3001").rstrip("/")
match_key = os.environ["TANK_BATTLE_MATCH_KEY"]
name = os.environ["TANK_BATTLE_BOT_NAME"]

def call(path, body=None, *, use_key=False):
    headers = {"X-API-Key": match_key} if use_key else {}
    data = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body).encode("utf-8")
    with urlopen(Request(server + path, data=data, headers=headers), timeout=5) as response:
        return json.load(response)

registration = call("/game/register", {"name": name}, use_key=True)
print(f"Registered {registration['name']} as {registration['tankId']}", flush=True)
while True:
    state = call("/game/state")
    if state["status"] == "running":
        break
    time.sleep(0.25)

print(call("/tank/move", {"direction": "forward"}, use_key=True))
```

## API Quick Reference

| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/game/new` | POST | - | Create game, get API keys |
| `/game/register` | POST | Match key | Register the bot name for a slot |
| `/game/start` | POST | Local organiser | Start with at least two registered bots |
| `/game/replay` | POST | Local organiser | Start another round with the same bots and keys |
| `/game/stop` | POST | - | Pause the match |
| `/game/resume` | POST | Local organiser | Resume a paused match |
| `/game/state` | GET | - | Get full game state |
| `/tank/move` | POST | API Key | Move forward/backward |
| `/tank/rotate` | POST | API Key | Rotate chassis left/right |
| `/tank/turret` | POST | API Key | Aim turret (0-360°) |
| `/tank/fire` | POST | API Key | Fire cannon |
| `/tank/scan` | GET | API Key | See visible entities |
| `/tank/status` | GET | API Key | Get own tank info |

See [docs/API.md](docs/API.md) for complete documentation.

## Game Mechanics

### Combat
- **HP**: 100 (25 damage per hit = 4 hits to kill)
- **Fire Cooldown**: 0.8 seconds
- **Projectiles**: Instant hitscan, blocked by obstacles

### Vision
- **View Angle**: 45° cone in turret direction
- **View Range**: 20 grid units
- **Elevation**: High ground sees further

### Power-Ups
| Type | Effect | Duration |
|------|--------|----------|
| Health | +30 HP | Instant |
| Shield | Block next hit | 10s |
| Speed | 1.5x movement | 8s |
| Rapid Fire | Shorter fire cooldown | 8s |
| EMP | Disable enemy turret | 3s |

### Win Conditions
- First to 5 kills, OR
- Most kills when time runs out (default: 3 minutes)

## Demo Mode

To start an AI demonstration, run this on the server host:

```powershell
node server/admin.cjs demo
```

Use `node server/admin.cjs resume` to resume a paused match or
`node server/admin.cjs lobby` to start a match from the registry lobby.
An optional port follows the command and defaults to 3001.

## Run a three-bot match

With the server running and its organiser token set in your terminal, run this
from the repository root on the server host:

```powershell
node bots/node/run-three-bot-match.cjs
```

The runner creates and plays a 60-second match with Counter, Cover and Spawn
Hunter. It uses the medium map and a five-kill limit. Watch on the arena page
and see the results in the terminal. The runner requires an empty or finished
arena. For a different port, pass a localhost URL such as `http://localhost:3002`.
See the [Node bot guide](bots/node/README.md) for individual bots and tournaments.

## Development

### Run tests

From the repository root, after installing the client and server dependencies:

```powershell
npm --prefix server test
node --test client/src/game-setup.test.js client/src/scoreboard.test.js
node --test bots/node/*.test.cjs
```

For the Playwright browser suite, install the root dependencies and Chromium.
Set `TANK_BATTLE_ADMIN_TOKEN` in the test terminal. Playwright can start both
servers, or reuse servers already running on ports 3001 and 5173. A reused game
server must use the same token.

```powershell
npm install
npx playwright install chromium
npm run test:e2e
```

The older Python integration suite under `tests/` expects a client on port 8888.

### Tech Stack
- **Server**: Node.js, TypeScript, Socket.IO
- **Client**: Vanilla JS, Canvas API
- **Tests**: Vitest, Node.js test runner, Playwright and pytest

## For Hackathon Participants

1. **Get your API key** from the game organiser
2. **Read** [docs/API.md](docs/API.md) or [docs/LLMS.txt](docs/LLMS.txt)
3. **Code your bot** in any language with HTTP support
4. **Test** against the demo bots
5. **Battle** other participants!

### Vibe-Coding with AI

Copy the contents of `docs/LLMS.txt` into your AI coding assistant for optimal API understanding.

## License

MIT
