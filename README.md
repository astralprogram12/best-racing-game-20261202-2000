# Cinderline GP — best-racing-game-20261202-2000

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/astralprogram12/best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/astralprogram12/best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

Bounty: "Make the best racing game", https://make.fun/bounty/best-racing-game-20261202-2000
Prize: $100 total (top 50 paid). Deadline: Fri 2026-12-04 03:00 WIB.

## What it is

Cinderline GP — a high-contrast, elevated 2.5D top-down tarmac circuit racer in pure HTML5 Canvas 2D (zero libraries, offline Web Audio synthesis). Three original circuits, three car classes with genuinely different handling, six cars a grid (player + 5 AI), a standing start, lap/position/speed HUD, and a checkered finish that means something.

- **Tracks:** Saffron Switchback (canyon hairpin, golden hour) · Saltflat Needle (slipstream straights, high noon) · Harbor Dockyard (pier hairpins, dusk floodlights). Closed Catmull-Rom splines with apex curbs, braking boards and a baked rubber racing line.
- **Cars:** Vipera-4 (open-wheel dart, best grip) · Kodiak GT (widebody wedge, top speed) · Mantis Evo (twin-boom prototype, best exit).
- **Depth:** early braking loads front grip for an Apex Exit Surge; braking late inside a turn washes wide toward the gravel. Slipstream drafting, slip-angle drifting, persistent skid marks, smoke, sparks and brake-light trails.
- **Controls:** W/↑ throttle, S/↓ brake, A/D steer, Space drift, R restart, 1–3 car swap, Esc garage, M mouse steer. Mouse: garage/track picker and finish actions.

## Play it

Serve `game/` and open it in desktop Chrome (no network, no build step):

```sh
node serve.ts        # serves game/ on http://localhost:8080 (workspace helper)
```

Or open `game/index.html` from any static server. `?shot=cover|start|drift|finish` stages a deterministic screenshot scene; `?seed=N` varies the AI field.

## Hand in

`main.ts` (Node 22 stdlib) copies `game/` + `screenshots/` to `/output` and writes `/output/dossier.json` via `vendor/makefun-game.ts` (unchanged). It also validates every screenshot deterministically (PNG/JPEG magic, pixel dimensions, byte cap) before the dossier is built.

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```
