# LANTERNWING POSTAL — dusk mail runs over a lantern archipelago

![make.fun](https://make.fun/badge/best-flight-game-20261219-1200.svg)
![rank](https://make.fun/badge/best-flight-game-20261219-1200/kuroro0125/makefun-lanternwing/rank.svg)
![reward](https://make.fun/badge/best-flight-game-20261219-1200/kuroro0125/makefun-lanternwing/reward.svg)

Entry for the make.fun bounty [best-flight-game-20261219-1200](https://make.fun/c/best-flight-game-20261219-1200).

Scope inventory: 16 postal contracts in 4 chapters plus a daily seed route
and free flight; 6 unlockable mail planes; 8 weathers; 12 landmark kinds;
16 achievements; procedural seeded island terrain and flyable ring courses;
energy/stall flight model with wind and fuel; landing finale graded
GREASED/GOOD/FIRM/ROUGH with PAPI glide guidance; saved stars, bests and
unlocks; a flight-log meta page (totals, grade tally, per-route bests,
achievements, seed history); chase view over recognisable terrain with the
aircraft in frame; six-plus lit HUD systems (airspeed tape with stall band,
altitude AGL/MSL, compass tape, vertical speed, artificial horizon, fuel,
score/combo, minimap, wind, objective bearing/distance); live autopilot
attract title; procedural audio; keyboard, mouse and touch controls;
engineered `?shot=` scenes and a `?selftest=1` suite.

## How to fly

- Arrow keys / WASD: pitch and turn (Up/W climbs).
- Shift/Ctrl or R/F: throttle. Hold Space for full throttle.
- Thread each glowing delivery ring in order; centre hits and combos score
  more and top up fuel. Watch airspeed — below the red band you stall:
  nose down and add throttle to recover.
- After the last ring, land on the home runway: follow the PAPI lights
  (2 white / 2 red is on the glide path), touch down gently past the
  threshold, aligned with the centreline.
- P/Esc pause, M contract map, 0 mute. Click menus; drag to steer.

## Layout

`game/` is the static game (ES modules, no network, no build step):
`game/js/data/` content tables, `game/js/systems/` pure flight simulation,
`game/js/render/` canvas views and HUD, `game/js/main.js` boot and screens.
`main.ts` hands the game in: it copies `game/` and `screenshots/` to the
output directory and writes `dossier.json` with the kit's `buildDossier`.
