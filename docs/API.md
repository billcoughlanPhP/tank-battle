# Tank Battle API Reference

REST and Socket.IO reference for manual matches and tank controls.

The default arena URL is `http://localhost:3001`. Bots on another computer use
`http://<server-ip>:3001` or the port configured on the host. See the
[network setup](../README.md#connect-from-another-computer).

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

Match registration requires the `X-API-Key` header. The query form below is
accepted by `/tank/*`. Tank requests using a valid but unregistered manual-match
key return HTTP 409.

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

Creates a new game and returns one API key per bot slot. Requires a direct
localhost connection and `Authorization: Bearer <TANK_BATTLE_ADMIN_TOKEN>`.
Requests without local organiser authorisation return HTTP 403.

```
POST /game/new
```

Send an empty object for two slots, or send settings such as
`{"botCount":3,"timeLimit":60,"scoreLimit":5,"gridSize":"medium"}`.

| Field | Accepted values | Default |
|-------|-----------------|---------|
| `botCount` | Integer from 2 to 6 | 2 |
| `timeLimit` | Integer from 30 to 3600 seconds | 180 |
| `scoreLimit` | Integer from 1 to 99 kills | 5 |
| `gridSize` | `small`, `medium` or `large` | `medium` |

To supply initial slot labels, pass `bots: [{ "name": "Alpha" }, { "name": "Omega" }]`
in place of `botCount`. Each bot still registers its name separately.

The HTTP 200 response includes `success`, `message`, `gameId`, `timeLimit`,
`scoreLimit`, `gridSize` and `players`. Each player has `id`, `name`, `color`
and `apiKey`. The response also exposes each player under its slot ID, for
example `tank1.apiKey` and `tank2.apiKey`. Invalid settings return HTTP 400.
A successful request replaces the current match and invalidates its keys.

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

Creating, starting or resuming play requires a direct loopback connection to the game server
and `Authorization: Bearer <TANK_BATTLE_ADMIN_TOKEN>`. The same rule applies to
`POST /lobby/start` and `POST /game/demo/start`. Requests without local organiser
authorisation return HTTP 403. The localhost browser may start a manual match
with the same token. Browser requests must use the same origin as the arena.
The request can include the current `gameId` from `GET /game/state`. A stale ID
returns HTTP 409.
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

Bots should poll this endpoint before sending gameplay commands. Start or resume
sending commands when `status` is `running`. `stopped` means paused. Use `gameId`
and `round` to follow a manual match across replays.

See [SpectatorState](#spectatorstate) for the response.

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

The base cooldown is 0.8 seconds. Rapid Fire shortens it.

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
| `x`, `y` | number | Position in the current grid |
| `chassisRotation` | number | Body angle (0-360°, 0=North) |
| `turretRotation` | number | Turret angle relative to chassis (0–360°) |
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
  gameId?: string;           // Manual match identifier
  round?: number;            // Manual match round, starting at 1
  timeRemaining: number;     // Seconds left
  scoreLimit: number;        // Kills to win
  status: "waiting" | "running" | "stopped" | "finished";
  demoMode: boolean;
  winner: string | null;     // Winning tank ID, or null
  tanks: TankState[];
  grid: GridState;
  projectiles: ProjectileState[];
  score: Record<string, number>; // By tank ID
  events: GameEvent[];
  visibility: Record<string, { visibleCells: string[] }>;
  matchStats?: Record<string, TankStats>; // Finished matches
}
```

Finished-match `TankStats` include `shotsFired`, `shotsHit`, `damageDealt`,
`kills`, `deaths`, `powerUpsCollected` and `survivalTime` in seconds.

### TankState

```typescript
{
  id: string;
  name: string;
  color: string;                  // Hex colour
  registered?: boolean;           // Manual match registration
  x: number;
  y: number;
  chassisRotation: number;        // Absolute angle (0° = North)
  turretRotation: number;         // Angle relative to chassis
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
  width: number;
  height: number;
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
| `rapidfire` | Shorten the fire cooldown | 8 seconds |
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

Connect with a Socket.IO client using the arena’s HTTP URL.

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
| Small | 20 × 20 |
| Medium | 30 × 30 |
| Large | 50 × 50 |

Spawns depend on the map dimensions and the slot. Use `grid.width` and
`grid.height` to size a bot’s map model.

---

## Error Handling

### HTTP Status Codes

| Code | Meaning |
|------|---------|
| 200 | Success |
| 400 | Bad Request (invalid parameters) |
| 401 | Unauthorized (missing API key) |
| 403 | Forbidden (invalid key or failed local organiser check) |
| 404 | Not Found |
| 409 | Conflict (registration, roster or round state) |
| 500 | Server Error |

### Common Errors

```json
{"error": "Tank not found"}
{"error": "Tank not found or dead"}
{"error": "Invalid direction. Use \"forward\" or \"backward\""}
{"error": "Invalid angle. Provide a number 0-360"}
```

---

## Python example

The [README’s Python example](../README.md#python-example) registers with a match
key, waits for `running` and sends a movement command.
