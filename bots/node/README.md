# Tank Battle strategy bots

## Tournaments

Run `node tournament.cjs` for sequential round-robin duels, or add `--final-ffa`
for a final battle with every selected bot. The default three strategies play six
duels with swapped spawn sides, then the optional final. Results and standings are
saved after every match. See [TOURNAMENT.md](TOURNAMENT.md) for all options,
scoring, reports and adding bots.

These are the two strategies developed and tested together:

- `tank1-counter.cjs`: Tank 1 flanks onto valid firing terrain, denies reachable
  health pickups, collects combat boosts, and presses an advantage.
- `tank2-cover.cjs`: Tank 2 identifies cover, takes routes weighted against enemy
  firing lanes, retreats between shots, and seeks protected firing positions.

Both read `/game/state` for the full map, live power-ups, and both tank positions.
They use spectator information rather than limiting themselves to scan visibility.
They work from either tank slot and support 2–6 players. The filenames preserve
their original names; free-for-all targeting considers multiple opponents.

Requires Node.js 18 or newer. No additional npm packages are needed for the bots.

## Spawn hunter

`spawn-hunter.cjs` is a third strategy, usable as either tank. It identifies the
opponent's spawn from the server's six map spawn rules, confirms it from respawn events and
alive/dead transitions, and routes to a reachable firing position 5–12 units away.
It checks buildings and elevation, favours positions outside the opponent's initial
facing direction, pre-aims while the enemy is dead, and fires at a live opponent as
soon as range, alignment, line of fire, and cooldown allow. It tracks the opponent
after spawning instead of continuing to shoot at the spawn coordinate.

The hunter also pairs firing positions with nearby cover. It retreats after an
exposed shot, while cooling down, or when injured; holds behind buildings or
raised terrain; and favours routes outside enemy firing lanes. It can make short
detours for health when damaged. During the opponent's respawn delay it hides,
then returns early enough to pre-aim at the spawn. If the map offers no reachable
cover, it continues the ambush rather than inventing a safe hiding spot.

```powershell
node .\spawn-hunter.cjs YOUR_API_KEY
```

An optional second argument sets the server URL, and a third sets the name to
register in the match. Create a game first,
supply either tank's key, and run a different bot with the other key. Start the
match after both bots connect. As with the other bots, it uses full spectator-map
information. It guards the spawn rather than chasing enemies across the map, so an
opponent that stays away from its spawn can avoid that ambush. The server currently
respawns tanks at their original spawn after five seconds; the bot waits for the
actual live state rather than firing solely on a timer. This does not guarantee a
hit on the exact spawn tick: API latency, turret movement and cooldown still apply.

The existing `play-match.cjs` continues to run the counter versus the cover bot.
Import `createSpawnHunter` from `spawn-hunter.cjs` to use it in another match runner.

To create a new match against Tank 1's counter strategy, run:

```powershell
node .\play-spawn-match.cjs
```

This assigns the spawn hunter to Tank 2 and replaces the current match. Both
runners accept an optional server URL. Run `node --test spawn-hunter.test.cjs`
to check spawn inference, camping positions, respawn reactions, firing gates,
cover selection, retreats, timed returns, and health recovery.

## Run a three-bot match

From the repository root on the server host, with the arena running and its
organiser token set in your terminal:

```powershell
node bots/node/run-three-bot-match.cjs
```

Counter, Cover and Spawn Hunter play on the medium map for up to 60 seconds
with a five-kill limit. The arena must be empty or finished. Pass a localhost URL
such as `http://localhost:3002` to use another port. The runner exits at the end
of the round. Standalone Node bots can stay connected for **Play Again**.

## Play both strategies

Start the game server on this host and set its `TANK_BATTLE_ADMIN_TOKEN`
in the organiser’s terminal. From the repository root, run this in PowerShell:

```powershell
Set-Location bots/node
node .\play-match.cjs
```

This creates a fresh game, obtains both API keys, starts the match, and controls
both tanks until it ends. It replaces the current game. Watch at
`http://localhost:3001`. Results and strategy decisions are printed to the terminal.

To use a different port on the same host:

```powershell
node .\play-match.cjs http://localhost:3002
```

## Run the bots separately

From the `bots/node` directory, create a game and start each bot with its corresponding API key:

```powershell
$game = Invoke-RestMethod -Method Post -Uri 'http://localhost:3001/game/new'
$game.tank1.apiKey
$game.tank2.apiKey
```

In separate terminals, substitute the keys returned above:

```powershell
node .\tank1-counter.cjs TANK1_API_KEY
node .\tank2-cover.cjs TANK2_API_KEY
```

After both bots register, start the match from the server host using the
organiser token:

```powershell
node ../../server/admin.cjs start
```

Each bot registers its strategy name by default. Pass the server URL and then a
name to override it. Use the arena’s network URL on another computer.
Each bot polls `GET /game/state` about every 250 ms while waiting or paused and
sends gameplay commands when `status` is `running`. After a manual match ends, it waits for **Play Again**
and uses the same key for the next round. A new match generates new keys, so
restart the standalone bots with the new keys. Do not run
the pair runner and standalone bots at the same time, or combine these with demo
mode: multiple controllers would issue conflicting commands.

## Shared files

- `common.cjs`: HTTP requests, angle calculations, collision-aware path helpers.
- `runner.cjs`: standalone bot lifecycle and movement/fire actions.
- `play-match.cjs`: one-command match runner for both strategies.

The strategy bodies are preserved from the tested implementations. Their shared
HTTP helper is configurable, and each strategy now has a standalone entry point.
