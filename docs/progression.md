# Progression model

`npm run sim:progression` (`-- --class ranger`, `-- --json`) prints, per class,
how far each gear tier can safely push and how long each level takes. Model:
[src/lib/progressionSim.ts](../src/lib/progressionSim.ts). It reads the live
tuning (XP curve, per-biome level bands, species weights, spawn
configurations, class stats, armory pools/prices), so a tuning change shows up
on the next run. It ends each class with a pass/fail pacing check.

## Method

1. **Zone**: every biome sampled at 5% distance steps. Area level runs across
   the biome's band (`LEVEL_BANDS`: Forest 1–20, Desert 15–35, Tundra 30–50);
   stats scale with `statMultiplierForLevel` from species base stats (already
   cut by `ENEMY_BASE_SCALE`) → expected enemy health, DPS, XP (`killXp`),
   coins, encounter size.
2. **Player**: class base stats + a full four-slot gear set at one quality's
   mid pool, plus the game's flat per-level gains (`LEVEL_STAT_GAINS`).
3. **Encounter**: enemies killed one at a time; damage taken is mitigated like
   `mitigateIncoming`, less the share avoided by moving and dashing, less regen;
   then rest to full. A zone is _safe_ if an
   average encounter costs at most `healthBudget` of max health.
4. **Levelling**: farm the safe zone with the best XP/hour after XP falloff
   (`xpFalloff`: full at or above your level, none 10+ below; past Lv 50 you
   count as 50); buy the next gear tier as soon as coins allow.

## Assumptions to calibrate

Knobs in `DEFAULT_SIM_OPTIONS`, marked `ASSUMPTION`: spell DPS share, gear
stat split, travel time, health budget, armory availability, damage avoided
(dash). Calibrate against
real play (minutes per level, furthest distance survived, deaths by distance)
before trusting absolute hours; until then read the _shape_ of the curve.

## Targets

Pacing targets (maintainer, 2026-12-23), checked per class by `pacing()`: a
class passes a milestone when its simulated hours are within 25% of the
target.

| Milestone               | Level | Target |
| ----------------------- | ----- | ------ |
| Forest boss             | 20    | ~2 h   |
| Desert boss             | 35    | ~6 h   |
| Tundra boss / Ascension | 50    | ~12 h  |

Levels 50–100 are a later epic.

## Results (retune #1153, first numbers)

| Class     | Lv 20 | Lv 35 | Lv 50  | Check        |
| --------- | ----- | ----- | ------ | ------------ |
| Cleric    | 2.2 h | 6.8 h | 13.4 h | pass         |
| Mage      | 2.0 h | 6.2 h | 12.0 h | pass         |
| Occultist | 1.8 h | 5.6 h | 10.9 h | pass         |
| Ranger    | 1.8 h | 5.5 h | 10.7 h | pass         |
| Warrior   | 0.9 h | 2.8 h | 5.4 h  | fast (known) |

The Warrior's base health and defence make it about twice as fast; class base
stats are out of the retune's scope, so it waits for a class balance pass.
Final numbers come from the maintainer's playtest.
