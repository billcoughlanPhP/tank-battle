# Sequential tournaments

Requires Node.js 18 or newer. No additional npm packages are needed. Start the
game server on this host and set the matching `TANK_BATTLE_ADMIN_TOKEN` in the
organizer's terminal. Then run this in PowerShell:

```powershell
Set-Location 'C:\git\tank-battle-main\tank-battle-main\bots\node'
node .\tournament.cjs
```

The default roster is Counter, Cover, and Spawn Hunter. Every pair plays twice,
swapping spawn sides: six duels in one round. Matches run one at a time. Bot
identities and points follow the strategy, rather than the temporary tank slot.
Each match resets all controllers and uses a freshly generated map. The swapped
games use independently generated maps, not identical seeded maps.

## Optional final free-for-all

```powershell
node .\tournament.cjs --final-ffa
```

After all duels finish, **every selected bot** enters one final battle. Spawn
slots are seeded from round-robin standings. Its winner is the tournament
champion; round-robin points remain unchanged and are reported separately. A
drawn final has no single champion. A tied round-robin leaderboard can have
shared leaders.

## Options

```powershell
# Three complete rounds: 18 duels plus one final.
node .\tournament.cjs --rounds 3 --final-ffa

# Short matches and a chosen output directory.
node .\tournament.cjs --duration 30 --score-limit 1 --grid-size small --final-ffa --output .\tournaments\quick-test

# Select particular bots, on a different server.
node .\tournament.cjs --bots counter,spawn-hunter --server http://localhost:3002

# Preview fixtures without contacting the server or starting a game.
node .\tournament.cjs --final-ffa --dry-run

node .\tournament.cjs --help
```

Match durations are 30–3600 seconds, score limits 1–99, and map sizes `small`,
`medium`, or `large`. Defaults are 180 seconds, first to five kills, and medium.
A default six-duel round can take up to 18 minutes of game time; the final adds
up to three minutes. `--verbose` includes individual strategy decisions.

## Tracking and reports

Standings are printed after every match and atomically saved to:

```text
tournaments/<run-id>/tournament.json
```

The report contains fixtures, stable bot IDs/names, slot assignments, standings,
individual results, kills/deaths, damage, accuracy, pickups, map layouts and
fingerprints, controller metrics, and the separate final result. API keys stay
in memory and are not saved. Each default run gets a new directory; `--output`
selects a directory explicitly and replaces its previous `tournament.json`.

Scoring is **3 points for a win, 1 for a draw, 0 for a loss**. Tie-breaks are
points, wins, score difference, and damage. Bot IDs determine display order only
when those values all tie; such bots remain joint leaders.

Watch the current battle at `http://localhost:3001`. The right-hand panel contains
game setup and API keys; use its minus/plus button to minimise or expand it. Tournament
standings and history remain available in the terminal, JSON reports and read-only
results API. Runs using custom `--output` directories still publish a copy under
`bots/node/tournaments/<run-id>/tournament.json` while retaining the full original
report at the requested output path. The read-only `/tournaments` and
`/tournaments/<run-id>` APIs expose result fields without credentials or map data.

The runner registers bots and sends heartbeats throughout the tournament. A local
lock prevents two tournament runners in this installation from controlling the
same server. It refuses to replace a running or paused game. Finish that game or
stop demo mode first. Do not run another bot runner on the same match.

Ctrl+C pauses only this runner's active match, records `interrupted`, and preserves
completed results. A controller error similarly pauses the owned game and records
`failed`. If another client replaces the game, the runner stops without pausing
that client's game. Partial tournament resume is not implemented: the results
remain available, and a new run starts a new tournament.

## Strategies and more bots

`bots.json` lists the supplied strategies:

| ID | Module | Factory |
| --- | --- | --- |
| `counter` | `tank1-counter.cjs` | `createCounterTank` |
| `cover` | `tank2-cover.cjs` | `createTacticalTank` |
| `spawn-hunter` | `spawn-hunter.cjs` | `createSpawnHunter` |

All three use full spectator-map information, can play from any of the six spawn
slots, select live opponents in a free-for-all, and account for firing lanes from
all live enemies. The counter/cover filenames retain their original names, but
no longer imply fixed slots.

Add another local module/factory to `bots.json`, or pass `--config path\to\bots.json`.
Select 2–6 unique IDs with `--bots`. Only use manifests/modules you trust: these
are local Node.js modules executed by the runner.

Factories return an async controller with this interface:

```js
async function control(ownTank, spectatorState, apiKey, drive, fire) { /* ... */ }
```

The runner calls it once per observed game tick while the bot is alive. Factories
may accept `{ log }` and expose `metrics` on the returned controller. Live death,
kill, damage and pickup totals are derived from game events. Final statistics come
from the server. Every match creates fresh strategy instances.

## Tests

```powershell
node --test tournament.test.cjs multiplayer.test.cjs spawn-hunter.test.cjs
```

Checks cover fixture coverage/swaps, standings/draws, reports without credentials,
locks, interruptions/failures, all six tank slots, targeting, spawn knowledge,
hiding and firing gates. Tests use a separate local test endpoint.
