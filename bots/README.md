# Tank Battle Bots

Example bots for the Tank Battle Hackathon.

## Sequential tournaments

Run the saved strategies in a round robin, with both spawn orders per pairing:

```powershell
node .\node\tournament.cjs
```

Add a final free-for-all with every selected bot:

```powershell
node .\node\tournament.cjs --final-ffa
```

Matches run sequentially, and standings/history are saved after each match.
See [the tournament guide](node/TOURNAMENT.md) for options, results and adding bots.

## Tested counter and cover strategies

The Node.js versions of Tank 1's counter strategy and Tank 2's cover strategy are
saved in [node/](node/README.md). From this directory, run both with:

```powershell
node .\node\play-match.cjs
```

This creates and plays a new match on `http://localhost:3001`. The bots require
Node.js 18 or newer and use full spectator-map information. See the linked README
for running either bot separately with an existing API key.

A third Node.js bot, `node/spawn-hunter.cjs`, identifies and guards the opponent's
spawn, pre-aims during the respawn delay, and fires when the opponent reappears.
It works with either tank's API key; see [the Node.js bot instructions](node/README.md#spawn-hunter).

For one match with all three, see the [three-bot runner](node/README.md#run-a-three-bot-match).

## Quick Start

### 1. Get your API Key

Ask the organiser for the arena URL and your match key from **Game Setup**.
From another computer, use the arena’s network address in `--server`.

### 2. Run a Bot

From the `bots` directory:
```bash
cd python
python -m pip install -r requirements.txt
python simple_bot.py --name "My Bot" --api-key YOUR_API_KEY --server http://localhost:3001
```

With a match key, `simple_bot.py` registers its name and waits for the organiser
to start. For your own bot, poll `GET /game/state` and act when `status` is `running`.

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
