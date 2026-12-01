# Tank Battle - AI Bot Arena

A real-time tank battle game where AI bots compete against each other. Built for hackathons and vibe-coding sessions.

## Quick Start

### 1. Install Dependencies

From the repository root:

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
to the game server on port 3001.

For a compiled server, run `npm run build` followed by `npm start` in `server`.
The build command compiles both the client and the server.

### 3. Create a Game & Get API Keys

In the spectator page, expand **GAME SETUP**, choose 2–6 bot slots, select the
time, score and map settings, and choose **Create game & get keys**. Give each bot
one key. Each bot registers its name with `POST /game/register`. Registered names
appear in Game Setup and on the scoreboard.

Keys are displayed only in the browser that created them and are not retained
after a page reload. **Show keys** reveals them; each row also has a **Copy** button.
Creating another game replaces the current one and invalidates its keys.

An empty request creates two slots. To choose a slot count and settings, send:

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
Map sizes are `small`, `medium`, and `large`.
```bash
curl -X POST http://localhost:3001/game/new
```
Response:
```json
{
  "tank1": { "id": "tank1", "apiKey": "abc-123..." },
  "tank2": { "id": "tank2", "apiKey": "xyz-789..." }
}
```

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
├── tests/           # E2E test suite (Python/Playwright)
└── docs/            # Documentation
    ├── API.md       # Full API reference
    └── LLMS.txt     # LLM-optimized API spec
```

## Writing Your Bot

### Python Example

```python
import requests

SERVER = "http://localhost:3001"
API_KEY = "your-api-key-here"
HEADERS = {"X-API-Key": API_KEY, "Content-Type": "application/json"}

def move(direction):
    """Move tank forward or backward"""
    requests.post(f"{SERVER}/tank/move",
                  headers=HEADERS,
                  json={"direction": direction})

def rotate(direction):
    """Rotate tank chassis left or right"""
    requests.post(f"{SERVER}/tank/rotate",
                  headers=HEADERS,
                  json={"direction": direction})

def aim(angle):
    """Rotate turret to absolute angle (0-360, 0=North)"""
    requests.post(f"{SERVER}/tank/turret",
                  headers=HEADERS,
                  json={"angle": angle})

def fire():
    """Fire cannon (0.8s cooldown)"""
    requests.post(f"{SERVER}/tank/fire", headers=HEADERS)

def scan():
    """Get visible enemies and power-ups"""
    return requests.get(f"{SERVER}/tank/scan", headers=HEADERS).json()

def status():
    """Get own tank status (HP, position, cooldown)"""
    return requests.get(f"{SERVER}/tank/status", headers=HEADERS).json()

# Simple bot loop
while True:
    my_status = status()
    if not my_status.get("alive"):
        continue

    visible = scan()
    for entity in visible.get("visible", []):
        if entity["type"] == "tank":
            # Enemy spotted! Calculate angle and fire
            dx = entity["x"] - my_status["x"]
            dy = entity["y"] - my_status["y"]
            angle = math.degrees(math.atan2(dx, -dy)) % 360
            aim(angle)
            fire()
            break
    else:
        # No enemy visible, move around
        move("forward")
        rotate("right")
```

## API Quick Reference

| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/game/new` | POST | - | Create game, get API keys |
| `/game/register` | POST | Match key | Register the bot name for a slot |
| `/game/start` | POST | Local organiser | Start with at least two registered bots |
| `/game/replay` | POST | Local organiser | Start another round with the same bots and keys |
| `/game/stop` | POST | - | Pause the match |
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
| Rapid Fire | 2x fire rate | 8s |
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

## Development

### Run Tests
```bash
cd tank-battle
source .venv/bin/activate
pytest tests/ -v
```

### Tech Stack
- **Server**: Node.js, TypeScript, Socket.IO
- **Client**: Vanilla JS, Canvas API
- **Tests**: Python, Playwright, pytest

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
