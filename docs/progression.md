# Progression model

`npm run sim:progression` (`-- --class ranger`, `-- --json`) prints, per class,
how far each gear tier can safely push and how long each level takes. Model:
[src/lib/progressionSim.ts](../src/lib/progressionSim.ts). It reads the live
tuning (XP curve, distance × biome difficulty, species weights, spawn
configurations, class stats, armory pools/prices), so a tuning change shows up
on the next run.

## Method

1. **Zone**: every biome sampled at 5% distance steps → expected enemy health,
   DPS, XP (health / 10), coins, encounter size.
2. **Player**: class base stats + a full four-slot gear set at one quality's
   mid pool. Levels add nothing (as in the game) unless `perLevel` is set.
3. **Encounter**: enemies killed one at a time; damage taken is mitigated like
   `mitigateIncoming`, less regen; then rest to full. A zone is _safe_ if an
   average encounter costs at most `healthBudget` of max health.
4. **Levelling**: farm the safe zone with the best XP/hour; buy the next gear
   tier as soon as coins allow.

## Assumptions to calibrate

Knobs in `DEFAULT_SIM_OPTIONS`, marked `ASSUMPTION`: spell DPS share, gear
stat split, travel time, health budget, armory availability. Calibrate against
real play (minutes per level, furthest distance survived, deaths by distance)
before trusting absolute hours; until then read the _shape_ of the curve.

## Targets

Pacing targets the model is tuned against (maintainer to set):

| Milestone                       | Target |
| ------------------------------- | ------ |
| Minutes per level, early (1–10) | TBD    |
| Minutes per level, mid (10–30)  | TBD    |
| Hours to tundra far edge        | TBD    |
| Hours to Lv 50 (ascension)      | TBD    |
| Hours to Lv 100                 | TBD    |
