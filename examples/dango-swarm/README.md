# Dango Swarm

A top-down shooter: Mochi against waves of angry dango. It is the second game of
[#344](https://github.com/alanrsoares/mochi/issues/344), and it asks if state that never
changes can keep up with about 1,000 moving objects. So far it has the rules, their tests and
the benchmark; the page is not there yet.

| File | Purpose |
|---|---|
| `src/rules.mochi` | `step : State -> Input -> State`, 60 times a second: phases, waves, Mochi, hits, pickups and the events of the tick |
| `src/enemies.mochi` | The four kinds of dango: how each one moves, shoots and comes to the field |
| `src/swarm.mochi` | Finds the enemies near a place, in a row that is in order from left to right |
| `src/motion.mochi` | Directions, distances and chance, with no sine, so each engine gives the same game |
| `src/bot.mochi` | A simple computer player |
| `src/rules.spec.mochi` | Tests: limits that hold in each state, each kind of dango, and full games by the computer player |
| `bench/play.mochi` | A late wave that does not end, for the benchmark |
| `bench/layouts.mochi` | The same objects in three layouts, for the benchmark |

The benchmark runs the rules in headless Chromium, as JavaScript and as WebAssembly. It needs
the Chromium of Playwright, or the path of another one in `CHROMIUM`:

```bash
bun scripts/bench-swarm.ts           # times, garbage and pauses; less than a minute
bun scripts/bench-swarm.ts layouts   # only the layouts
```

An object is a record with two vectors, `at` and `v`. A flat record with four numbers takes a
little less time and memory, but `shot.at + shot.v` reads better, and both use much less than
1% of a frame. One array for each field takes more time and more memory than records.
