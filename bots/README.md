# Tank Battle bot examples

| Example | Python | Node.js | Behaviour |
|---------|--------|---------|-----------|
| Simple | [simple_bot.py](python/simple_bot.py) | [simple_bot.cjs](node/simple_bot.cjs) | Random patrol, visible enemies and power-ups |
| Smart | [smart_bot.py](python/smart_bot.py) | [smart_bot.cjs](node/smart_bot.cjs) | Waypoint patrol, target selection and evasive movement |

Ask the organiser for the arena URL and one match key per bot. Run each bot
with a different name and key. Use the server’s network address if you are
on another computer.

## Python

From the repository root:

```powershell
python -m pip install -r bots/python/requirements.txt
python bots/python/simple_bot.py --name "Python Simple" --api-key SIMPLE_KEY --server http://localhost:3001
python bots/python/smart_bot.py SMART_KEY http://localhost:3001 "Python Smart"
```

Start each bot in its own terminal.

## Node.js

Use Node.js 22.12 or later. The examples use built-in `fetch` and need no npm
packages. From the repository root, run each bot in its own terminal:

```powershell
node bots/node/simple_bot.cjs --api-key SIMPLE_KEY --name "Node Simple" --server http://localhost:3001
node bots/node/smart_bot.cjs --api-key SMART_KEY --name "Node Smart" --server http://localhost:3001
```

The organiser can start the match after two bots register. Both Node.js examples
poll `GET /game/state` for the match status and map dimensions, and use their own
tank status and scan for gameplay. They wait while the match is paused or finished
and use the same keys when the organiser selects **Play Again**. Use Ctrl+C to
stop a bot. If the organiser creates a new match, relaunch with a new key.

## API Reference

**Full documentation:** See [docs/API.md](../docs/API.md) or [docs/LLMS.txt](../docs/LLMS.txt) for LLM-optimized version.

Send `X-API-Key` to register and to call `/tank/*`. `GET /game/state` is public.

| Endpoint | Method | Body | Description |
|----------|--------|------|-------------|
| `/game/register` | POST | `{"name":"My Bot"}` | Register a match slot |
| `/game/state` | GET | - | Check whether the match is running |
| `/tank/move` | POST | `{"direction": "forward"\|"backward"}` | Move tank |
| `/tank/rotate` | POST | `{"direction": "left"\|"right"}` | Rotate chassis |
| `/tank/turret` | POST | `{"angle": 0-360}` | Aim turret (0=North) |
| `/tank/fire` | POST | `{}` | Fire! |
| `/tank/scan` | GET | - | Get visible entities |
| `/tank/status` | GET | - | Get own tank status |

### Scan Response

```json
{
  "tankId": "tank1",
  "position": {"x": 5.0, "y": 5.0},
  "visible": [
    {"type": "tank", "x": 10.0, "y": 8.0, "data": {"id": "tank2"}},
    {"type": "powerup", "x": 7.0, "y": 6.0, "data": {"type": "health", "amount": 30}},
    {"type": "obstacle", "x": 6.0, "y": 5.0}
  ]
}
```

## Power-Ups

| Type | Effect |
|------|--------|
| `health` | Heal HP |
| `shield` | Block next hit |
| `speed` | 1.5x movement speed |
| `rapidfire` | Shorter fire cooldown |
| `emp` | Disable enemy turret |

## Tips

1. **Scan often** - Fog of war means you only see what's in your turret's view cone
2. **Use cover** - Obstacles block shots and line of sight
3. **Collect power-ups** - They can turn the tide!
4. **Don't spam fire** - There's a cooldown
5. **Watch your HP** - Respawn takes 5 seconds

## Bot Ideas

- **Hunter** - Aggressively chase and shoot enemies
- **Camper** - Find good position, wait for enemies
- **Collector** - Prioritize power-ups, build advantages
- **Random** - Unpredictable movement, confuse enemies
- **Smart** - Use pathfinding, predict enemy movement

Happy hacking! 🎮
