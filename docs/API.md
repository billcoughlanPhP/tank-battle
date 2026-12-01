# Tank Battle API Reference

Complete REST API documentation for the Tank Battle game server.

**Base URL**: `http://localhost:3001`

---

## Table of Contents

1. [Authentication](#authentication)
2. [Game Management](#game-management)
3. [Tank Control](#tank-control)
4. [Demo Mode](#demo-mode)
5. [Data Structures](#data-structures)
6. [WebSocket Events](#websocket-events)
7. [Game Constants](#game-constants)
8. [Error Handling](#error-handling)

---

## Authentication

Tank control endpoints require a match key from `/game/new` and registration at
`/game/register`. Bots using the separate registry lobby authenticate with the
key assigned by that lobby.

### Methods

**Header** (recommended):
```
X-API-Key: your-api-key-here
```

**Query Parameter**:
```
/tank/status?apiKey=your-api-key-here
```

### Error Responses

**Missing API Key** (401):
```json
{"error": "Missing API key. Use X-API-Key header or ?apiKey="}
```

**Invalid API Key** (403):
```json
{"error": "Invalid API key"}
```

---

## Game Management

### Create New Game

Creates a new game and returns one API key per bot slot.

```
POST /game/new
```

**Request Body**: Empty `{}` for two slots, or
`{"botCount":3,"timeLimit":60,"scoreLimit":5,"gridSize":"medium"}`.
The response also includes a `gameId` and a `players` array for all slots.

**Response** (200):
```json
{
  "success": true,
  "message": "Game created. Share API keys with players.",
  "tank1": {
    "id": "tank1",
    "apiKey": "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
  },
  "tank2": {
    "id": "tank2",
    "apiKey": "f9e8d7c6-b5a4-3210-fedc-ba0987654321"
  }
}
```

---

### Register a Bot in the Match

```http
POST /game/register
X-API-Key: your-match-key
Content-Type: application/json

{"name":"My Bot"}
```

Use the key for the bot's slot. Names are trimmed and must be unique within the
match (case-insensitive) and 1–16 characters long. A successful request returns
`{"success":true,"tankId":"tank1","name":"My Bot"}` and updates the arena.
Retrying with the same key and name is safe. A duplicate name or an attempt to
rename a registered slot returns HTTP 409. The game state includes a
`registered` flag for each manual-match slot.

### Start Game

Starting or resuming play requires a direct loopback connection to the game server
and `Authorization: Bearer <TANK_BATTLE_ADMIN_TOKEN>`. The same rule applies to
`POST /lobby/start` and `POST /game/demo/start`. Requests without local organiser
authorisation return HTTP 403. The localhost browser may start a manual match
with the same token. Browser requests must use the same origin as the arena.
The browser sends the current `gameId` in the start body to identify the match.
For organiser commands, run `node server/admin.cjs` on the server host.

Starts a waiting manual match with at least two registered bots. Returns
HTTP 409 if fewer than two bots have registered. On a successful start, unused
slots are removed and their match keys are invalidated. Late registration with
one of those keys returns HTTP 403.

```
POST /game/start
```

**Response** (200):
```json
{"success": true, "message": "Game started!"}
```

**Error** (400):
```json
{"error": "Game already started or finished"}
```

---

### Play Again

```http
POST /game/replay
Authorization: Bearer <TANK_BATTLE_ADMIN_TOKEN>
Content-Type: application/json

{"gameId":"current-match-id","round":1}
```

The local organiser can replay a finished manual match. Supply the current
`gameId` and `round` from `GET /game/state`. Success starts the next round
straight away and increments `round`. Names, slot IDs, keys, map size, score
limit and round duration carry over. Tank state, scores and the timer reset.
Requests for an unfinished or stale round return HTTP 409.

### Stop/Pause Game

Pauses the running game.

```
POST /game/stop
```

**Response** (200):
```json
{"success": true, "message": "Game paused"}
```

---

### Resume Game

Resumes a paused game. Requires local organiser authorisation.

```
POST /game/resume
```

**Response** (200):
```json
{"success": true, "message": "Game resumed"}
```

---

### Set Game Configuration

Configure game time and score limit. Only works when game is paused or waiting.

```
POST /game/setConfig
```

**Request Body**:
```json
{
  "time": 180,
  "scoreLimit": 5
}
```

| Field | Type | Range | Description |
|-------|------|-------|-------------|
| `time` | number | 0-3600 | Match duration in seconds |
| `scoreLimit` | number | 1-99 | Kills needed to win |

**Response** (200):
```json
{"success": true, "message": "Config updated"}
```

---

### Get Game State

Returns the complete game state (for spectators).

```
GET /game/state
```

**Response**: See [SpectatorState](#spectatorstate) structure.

---

### Get Server Status

Quick server health check.

```
GET /status
```

**Response** (200):
```json
{
  "status": "ok",
  "game": {
    "status": "running",
    "tanks": ["tank1", "tank2"],
    "tick": 1234
  }
}
```

---

## Tank Control

All tank endpoints require [authentication](#authentication).

### Move Tank

Move the tank forward or backward.

```
POST /tank/move
```

**Request Body**:
```json
{"direction": "forward"}
```

| Field | Values | Description |
|-------|--------|-------------|
| `direction` | `"forward"`, `"backward"` | Movement direction |

**Response** (200):
```json
{
  "success": true,
  "tankId": "tank1",
  "action": "move",
  "direction": "forward"
}
```

**Error** (400):
```json
{"error": "Invalid direction. Use \"forward\" or \"backward\""}
```

---

### Rotate Tank Chassis

Rotate the tank body (chassis) left or right.

```
POST /tank/rotate
```

**Request Body**:
```json
{"direction": "left"}
```

| Field | Values | Description |
|-------|--------|-------------|
| `direction` | `"left"`, `"right"` | Rotation direction |

**Response** (200):
```json
{
  "success": true,
  "tankId": "tank1",
  "action": "rotate",
  "direction": "left"
}
```

---

### Rotate Turret

Rotate the turret to an absolute angle. Turret rotates independently of chassis.

```
POST /tank/turret
```

**Request Body**:
```json
{"angle": 45}
```

| Field | Type | Range | Description |
|-------|------|-------|-------------|
| `angle` | number | 0-360 | Absolute angle (0 = North, 90 = East) |

**Response** (200):
```json
{
  "success": true,
  "tankId": "tank1",
  "action": "turret",
  "angle": 45
}
```

**Note**: Turret rotates at 240°/second. Large angle changes take time.

---

### Fire Cannon

Fire the tank's main cannon.

```
POST /tank/fire
```

**Request Body**: Empty `{}`

**Response - Success** (200):
```json
{
  "success": true,
  "tankId": "tank1",
  "action": "fire"
}
```

**Response - Cooldown Active** (200):
```json
{
  "success": false,
  "tankId": "tank1",
  "action": "fire",
  "reason": "Cooldown active or tank dead"
}
```

**Note**: Fire cooldown is 0.8 seconds (reduced to 0.4s with Rapid Fire power-up).

---

### Scan Environment

Get all entities visible in the tank's field of view.

```
GET /tank/scan
```

**Response** (200):
```json
{
  "tankId": "tank1",
  "position": {
    "x": 5.5,
    "y": 10.2
  },
  "visible": [
    {
      "type": "tank",
      "x": 12.0,
      "y": 8.5,
      "data": {"id": "tank2"}
    },
    {
      "type": "powerup",
      "x": 7.0,
      "y": 9.0,
      "data": {
        "id": "powerup-42",
        "type": "health",
        "amount": 30
      }
    },
    {
      "type": "obstacle",
      "x": 6.0,
      "y": 10.0
    }
  ]
}
```

**Entity Types**:
| Type | Description | Data Fields |
|------|-------------|-------------|
| `tank` | Enemy tank | `id` |
| `powerup` | Collectible item | `id`, `type`, `amount` |
| `obstacle` | Wall/rock | - |

---

### Get Tank Status

Get detailed status of your own tank.

```
GET /tank/status
```

**Response** (200):
```json
{
  "tankId": "tank1",
  "id": "tank1",
  "x": 5.5,
  "y": 10.2,
  "chassisRotation": 135,
  "turretRotation": 45,
  "hp": 75,
  "alive": true,
  "fireCooldownRemaining": 0.3,
  "effects": {
    "shield": 0,
    "speedBoost": 5.2,
    "rapidFire": 0,
    "empDisabled": 0
  },
  "score": 2
}
```

| Field | Type | Description |
|-------|------|-------------|
| `x`, `y` | number | Position on grid (0-30) |
| `chassisRotation` | number | Body angle (0-360°, 0=North) |
| `turretRotation` | number | Turret angle (0-360°, 0=North) |
| `hp` | number | Health points (0-100) |
| `alive` | boolean | Is tank alive |
| `fireCooldownRemaining` | number | Seconds until can fire |
| `effects.*` | number | Seconds remaining for each effect |
| `score` | number | Kill count |

---

## Demo Mode

### Start Demo

Start an AI-controlled demonstration battle. Requires local organiser authorisation.

```
POST /game/demo/start
```

**Response** (200):
```json
{"success": true, "message": "Demo mode started"}
```

**Features**:
- Both tanks controlled by AI
- Tanks are invulnerable
- Auto-restarts after game end
- Timer frozen at 3:00

---

### Stop Demo

Stop demo mode.

```
POST /game/demo/stop
```

**Response** (200):
```json
{"success": true, "message": "Demo mode stopped"}
```

---

## Data Structures

### SpectatorState

Full game state returned by `/game/state` and WebSocket.

```typescript
{
  tick: number;              // Game tick counter (10/second)
  timeRemaining: number;     // Seconds left
  scoreLimit: number;        // Kills to win
  status: "waiting" | "running" | "stopped" | "finished";
  demoMode: boolean;
  winner: string | null;     // "tank1", "tank2", or null
  tanks: TankState[];
  grid: GridState;
  projectiles: ProjectileState[];
  score: {
    tank1: number,
    tank2: number
  };
  events: GameEvent[];
  visibility: {
    tank1: { visibleCells: string[] },
    tank2: { visibleCells: string[] }
  }
}
```

### TankState

```typescript
{
  id: string;                    // "tank1" or "tank2"
  x: number;                     // X position (0-30)
  y: number;                     // Y position (0-30)
  chassisRotation: number;       // Body angle (0-360°)
  turretRotation: number;        // Turret angle (0-360°)
  hp: number;                    // Health (0-100)
  alive: boolean;
  fireCooldownRemaining: number; // Seconds until can fire
  effects: {
    shield: number;              // Seconds remaining
    speedBoost: number;
    rapidFire: number;
    empDisabled: number;
  }
}
```

### GridState

```typescript
{
  width: number;                 // 30
  height: number;                // 30
  cells: number[][];             // 0=empty, 1=obstacle
  elevation: number[][];         // 0=low, 1=normal, 2=high
  powerUps: PowerUp[]
}
```

### PowerUp

```typescript
{
  id: string;
  type: "health" | "shield" | "speed" | "rapidfire" | "emp";
  x: number;
  y: number;
  amount: number;                // HP or duration
}
```

| Type | Effect | Amount |
|------|--------|--------|
| `health` | Restore HP | 30 HP |
| `shield` | Block next hit | 10 seconds |
| `speed` | 1.5x movement | 8 seconds |
| `rapidfire` | 2x fire rate | 8 seconds |
| `emp` | Disable enemy turret | 3 seconds |

### ProjectileState

```typescript
{
  id: string;
  path: Array<{x: number, y: number}>;
  hitPosition: {x: number, y: number};
  hitType: "tank" | "obstacle" | "terrain" | "none";
  ticksRemaining: number;
  tankId: string;                // Who fired
}
```

### GameEvent

```typescript
{
  type: "hit" | "kill" | "powerup" | "spawn" | "gameover";
  tick: number;
  data: any;
}
```

---

## WebSocket Events

Connect via Socket.IO to `ws://localhost:3001`.

### Receiving Events

**`gameState`**: Broadcasts full SpectatorState on every game tick.

```javascript
const socket = io('http://localhost:3001');
socket.on('gameState', (state) => {
  console.log('Tick:', state.tick);
  console.log('Tanks:', state.tanks);
});
```

---

## Game Constants

### Timing
| Constant | Value |
|----------|-------|
| Tick Rate | 10/second |
| Default Match Duration | 180 seconds |
| Default Score Limit | 5 kills |
| Respawn Time | 5 seconds |

### Tank Stats
| Constant | Value |
|----------|-------|
| Max HP | 100 |
| Move Speed | 3 units/second |
| Chassis Rotation | 120°/second |
| Turret Rotation | 240°/second |
| Fire Cooldown | 0.8 seconds |
| Projectile Damage | 25 HP |
| Projectile Range | 15 units |

### Vision
| Constant | Value |
|----------|-------|
| View Angle | 45° cone |
| View Range | 20 units |

### Map
| Constant | Value |
|----------|-------|
| Grid Size | 30 x 30 |
| Tank 1 Spawn | (2, 2) |
| Tank 2 Spawn | (27, 27) |

---

## Error Handling

### HTTP Status Codes

| Code | Meaning |
|------|---------|
| 200 | Success |
| 400 | Bad Request (invalid parameters) |
| 401 | Unauthorized (missing API key) |
| 403 | Forbidden (invalid API key) |
| 404 | Not Found |
| 500 | Server Error |

### Common Errors

```json
{"error": "Game not running"}
{"error": "Tank not found"}
{"error": "Tank not found or dead"}
{"error": "Invalid direction. Use \"forward\" or \"backward\""}
{"error": "Invalid angle. Provide a number 0-360"}
```

---

## Example: Simple Python Bot

```python
import requests
import math
import time

class TankBot:
    def __init__(self, api_key, server="http://localhost:3001"):
        self.server = server
        self.headers = {
            "X-API-Key": api_key,
            "Content-Type": "application/json"
        }

    def move(self, direction):
        return requests.post(
            f"{self.server}/tank/move",
            headers=self.headers,
            json={"direction": direction}
        ).json()

    def rotate(self, direction):
        return requests.post(
            f"{self.server}/tank/rotate",
            headers=self.headers,
            json={"direction": direction}
        ).json()

    def aim(self, angle):
        return requests.post(
            f"{self.server}/tank/turret",
            headers=self.headers,
            json={"angle": angle}
        ).json()

    def fire(self):
        return requests.post(
            f"{self.server}/tank/fire",
            headers=self.headers
        ).json()

    def scan(self):
        return requests.get(
            f"{self.server}/tank/scan",
            headers=self.headers
        ).json()

    def status(self):
        return requests.get(
            f"{self.server}/tank/status",
            headers=self.headers
        ).json()

    def calculate_angle(self, from_x, from_y, to_x, to_y):
        """Calculate angle from one point to another (0=North)"""
        dx = to_x - from_x
        dy = to_y - from_y
        return math.degrees(math.atan2(dx, -dy)) % 360

# Usage
bot = TankBot("your-api-key")

while True:
    my_status = bot.status()
    if not my_status.get("alive", False):
        time.sleep(0.5)
        continue

    scan_result = bot.scan()

    for entity in scan_result.get("visible", []):
        if entity["type"] == "tank":
            # Enemy found - aim and fire!
            angle = bot.calculate_angle(
                my_status["x"], my_status["y"],
                entity["x"], entity["y"]
            )
            bot.aim(angle)
            time.sleep(0.1)  # Wait for turret to rotate
            bot.fire()
            break
    else:
        # No enemy - patrol
        bot.move("forward")
        bot.rotate("right")

    time.sleep(0.1)
```
