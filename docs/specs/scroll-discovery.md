# Scroll discovery — design spec

**Approved by the maintainer (2026-12-06).** Decisions were confirmed in a design
Q&A. Numbers are placeholders, tuned in each story's PR.

## Problem

A `scroll` drop is a uniform roll over every droppable spell
(`SCROLL_DROP_WEIGHTS`, `src/lib/scrollDrops.ts`). There are 24 base-school spells,
and off-class spells are in the pool:

| Class     | Schools                    | Usable share of drops |
| --------- | -------------------------- | --------------------- |
| Mage      | fire, frost, arcane, earth | 17 / 24 (71%)         |
| Warrior   | arcane, fire               | 13 / 24 (54%)         |
| Ranger    | arcane, earth              | 11 / 24 (46%)         |
| Cleric    | light, fire                | 8 / 24 (33%)          |
| Occultist | frost, dark                | 5 / 24 (21%)          |

Each spell drops at 1 in 24, and an L3 spell needs 9 L1 scrolls (merge 3 → 1,
twice). The player can't steer drops, so finding a specific spell is luck alone.

## Goals

1. **Agency**: where you hunt decides which schools drop.
2. **A decision on each drop**: a drop is a choice, not a fixed spell.
3. **Progress**: rolls favour spells you can use and are close to merging, and a
   counter guarantees one of your schools after a run of off-class drops.

Out of scope: passives (see [Follow-ups](#follow-ups)), research/essence currency,
bounty board.

## Summary

- Every species has 1–2 **scroll schools** (`scroll_schools` in `enemies.json`).
  Biomes get their school mix from their species.
- A `scroll` drop becomes a **sealed scroll** of one school: "Sealed Fire Scroll".
  You know the school, not the spell.
- At the Arcanum, **Unseal** offers **3 spells** from that school. You pick one
  and get its L1 scroll.
- The offer is **weighted** towards spells you can learn, haven't maxed, and are
  close to merging.
- **Seal pity**: after a run of off-class seals, the next seal is one of your
  schools.
- The Bestiary shows each species' scroll schools once you have looted that seal
  from it.

## Decisions (maintainer-confirmed)

| Topic            | Decision                                                                                                                                                                                                                                        |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Forest fairness  | The starter biome must not make any class's abilities harder to find. Every forest species has **2** schools, and each base school fills exactly **3** of the 18 forest slots. Desert and tundra stay **themed**.                               |
| School source    | Per **species**, not per biome: `scroll_schools: SchoolType[]` (1–2 base schools) on each `enemies.json` entry. A miniboss uses its species' schools.                                                                                           |
| Wild roll        | 80% of seals take a school from the species' list (evenly). 20% are **wild**: any base school, with your own schools weighted ×3. Placeholder.                                                                                                  |
| Seal pity        | `sealPity` counts consecutive seals of schools you can't learn; at **3** the next seal is one of your schools (the species' school if it is one of yours, else a random own school). Resets on any own-school seal. Hidden, like `passivePity`. |
| Miniboss         | Its one guaranteed seal is always one of your schools (species' school if yours, else random own). It unseals like any other seal (3 choices; maintainer, 2026-12-06: a bigger miniboss offer wasn't worth the extra save state).               |
| Drop rates       | Unchanged: `SCROLL_DROP_RATE` (mob 5%, miniboss 1). Only what drops changes.                                                                                                                                                                    |
| Offer pool       | The seal's base school's spells, **plus** combo-school spells that contain that base school and that your ascension has (a fire seal can offer Eruption to a lava character).                                                                   |
| Small schools    | When the pool has fewer spells than the offer size, the offer is the whole pool (frost today: Frostbolt only, so it unseals straight to Frostbolt with no pick). Confirmed.                                                                     |
| Offer weighting  | Per spell, drawn without replacement: unlearned and learnable **3** · learned, below max **2**, **+2** if one more L1 completes a merge · maxed **0.5** · off-class **1**. Placeholder.                                                         |
| Unseal location  | **Town only** (confirmed), Arcanum → new **Unseal** tab. Free. Taking seals back to town is part of the loop.                                                                                                                                   |
| Offer persists   | The offer is rolled the first time a seal is opened and **saved** until you pick, so closing the panel or reloading doesn't reroll it.                                                                                                          |
| Rerolls          | **None.** The saved offer is final.                                                                                                                                                                                                             |
| Off-class seals  | Can be unsealed (the result is an off-class scroll, as now: sell or dispel), or sold sealed. Sealed sell value = an L1 scroll's.                                                                                                                |
| Existing scrolls | Unread `scrolls` stay as they are. Crafting (Arcanum → Craft), merging and god-mode starter scrolls are unchanged and still produce named scrolls.                                                                                              |
| Bestiary         | Looting a seal records `sealed:<school>` in that entry's `seenDrops`. Species pages list revealed scroll schools; unrevealed ones show `?`.                                                                                                     |
| Visual           | One sealed-scroll sprite with a wax seal tinted by `SchoolBadge` colour; the world drop and the Scrolls-tab icon use it.                                                                                                                        |
| Save format      | `sealedScrolls` (school → count), `sealOffers` (school → saved spells), `sealPity`; all defaulted in `loadGame` (`migrateSeals`). **Save-format change.**                                                                                       |

## Species → scroll schools

The forest is balanced: each base school appears 3 times. Desert and tundra are
themed, so they are places to farm particular schools.

| Species     | Biomes         | Schools       |
| ----------- | -------------- | ------------- |
| baby-ghoul  | forest         | dark, frost   |
| skeleton    | forest         | dark, frost   |
| ghoul       | forest, desert | dark, light   |
| imp         | forest, desert | fire, arcane  |
| fungant     | forest         | earth, light  |
| gnome       | forest         | arcane, light |
| boar        | forest         | earth, fire   |
| fairy       | forest         | frost, arcane |
| fungiant    | forest         | earth, fire   |
| golem       | forest (POI)   | earth, arcane |
| ogre        | forest (POI)   | earth, fire   |
| satyr       | desert, tundra | earth, light  |
| egbert      | desert, tundra | light         |
| bandit      | desert         | arcane        |
| orc         | desert         | fire          |
| bog-horror  | desert         | dark, earth   |
| devil       | desert         | fire          |
| dinosaur    | desert         | earth         |
| slime       | tundra         | arcane        |
| frost-ninja | tundra         | frost         |
| gel-slime   | tundra         | frost         |
| troll       | tundra         | frost, earth  |
| hexer       | tundra         | arcane, dark  |
| bonecaller  | tundra         | dark          |

POI-only species (#1098) sit outside the random pool, so they are left out of
the balance count.

Coverage: forest has all 6 schools (3 slots each), desert has all but frost, and
tundra has all but fire.

## Flows

**Drop.** `Enemy.dropLoot` `scroll` → `new SealedScroll({ school })`, where
`rollSealSchool(speciesSchools, ctx, sealPity, boss)` picks the school. Pickup
dispatches `addSealedScroll(school)`, which
updates `sealPity`, and
`recordDrop(entry, "sealed:<school>")` (plus the loot row's `scroll`, so the
Bestiary loot list still reveals it).

**Unseal.** Arcanum → Unseal lists held seals by school (your schools first).
Choosing one shows its offer as `AbilityCard`s with the usual reading hint
(Learn / Upgrade / Merge / Max / off-class). If the school has no saved offer,
`openSeal(school, rollSealOffer(state, school))` saves one (ignored
if one is already saved). Picking a card dispatches `unseal(school, spell)`:
the reducer checks the spell is in the saved offer, removes one seal and the
offer, and adds an L1 scroll to `scrolls`. With a
single-spell pool, the result is shown and confirmed with one button.

**Scrolls tab.** Sealed scrolls show beside named ones, with the tooltip "Sealed
<School> Scroll — unseal at the Arcanum". There is no Learn button.

**Merchant.** Seals can be sold; the value comes from `SellValuePopup`.

## Rules (mechanics)

- The pure logic lives Phaser-free in `src/lib/sealedScrolls.ts`:
  `rollSealSchool`, `sealOffer`, `offerWeight`, `nextSealPity`. Every function
  takes an injected `roll`/RNG so tests can fix the outcome.
- `rollScrollSpell` stays, only for god mode, debug and tests. No enemy drop
  calls it.
- The reducer guards mirror the lib (as `scrollStatus` mirrors `readScroll`), so
  UI buttons and the store can't disagree.
- `SealedScroll` follows the pickup lifecycle of `Scroll` (`initializePickup`,
  an idempotent `cleanup()`).
- A test fails when a species has no `scroll_schools`, or lists a non-base school.

## Stories

One PR each, in order. Every story ends with typecheck, lint, test, format:check
and build passing.

1. **Spec + roadmap** (this PR).
2. **Data + school roll**: `scroll_schools` in `enemies.json` and its type; add
   `rollSealSchool` and `nextSealPity` with tests (coverage, wild roll, pity,
   miniboss floor). No runtime change.
3. **Offer logic**: `sealOffer` and `offerWeight` with tests (weights, combo-school
   pool, small schools, no duplicates). No runtime change.
4. **Save slices + reducers**: `sealedScrolls`, `sealOffers` and `sealPity`;
   `addSealedScroll`, `openSeal`, `unseal` and `sellSealedScroll`; `loadGame`
   defaults and migration tests. **Save-format change.**
5. **Drop path**: the `SealedScroll` entity and its sprite (tinted seal);
   `dropLoot`/miniboss route `scroll` to seals; `recordDrop` `sealed:<school>`.
   This is the first PR players notice. Screenshots of the world drop.
6. **Arcanum Unseal tab + Scrolls tab + Merchant**: the UI for the flows above,
   with component tests and mobile landscape screenshots.
7. **Bestiary**: scroll schools on species pages (revealed or `?`).
8. **Tuning pass**: simulate drops per class and biome (a script, like the
   resource-balance budgets), then propose final wild %, pity and weights for
   review. Check that, with spawn and tier weights, every 2-school class has
   about the same forest odds of an own-school seal. Adjust the forest table if
   it doesn't.

## Tuning

**Accepted (maintainer, 2026-12-06); applied in #1073.** The tables below are
the results at the pre-tuning values (pity 4, original gnome/fairy schools).

Reproduce with `npm run seals:sim` (`scripts/sim-seal-drops.ts`, 1000 runs per
cell, seed 1064). It uses the game's spawn weighting (`speciesWeights`, by tier
and distance) and the real `rollSealSchool`, `nextSealPity` and `sealOffer`,
with pity carried across drops. What-ifs use mirrors of those rolls with the
knobs as parameters; a test pins the mirrors to the real functions.

Model: mob seals only (a miniboss seal is always own-school, so it only helps);
distance uniform over the biome; each seal from an independent kill (at a 5%
drop rate, consecutive seals rarely come from one pack); one seal ≈ 20 kills.
The player starts with their starting spell at L1, picks the target spell when
offered, else an unlearned spell; off-class seals are sold.

### Proposed values

| Knob                   | Now                                    | Proposed                                   | Why                                                                                                                                          |
| ---------------------- | -------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `SEAL_WILD_CHANCE`     | 0.2                                    | **0.2** (keep)                             | 0.3 adds ~2.6 pts own share but thins biome themes; 0.1 costs ~3 pts and widens the forest spread.                                           |
| `SEAL_WILD_OWN_WEIGHT` | 3                                      | **3** (keep)                               | ×2 costs ~2 pts own share and ~5% more seals to learn all.                                                                                   |
| `SEAL_PITY_THRESHOLD`  | 4                                      | **3**                                      | ~5% fewer seals to learn all / reach L3 for 2-school classes; caps a dry run at 3 seals (~60 kills) instead of 4 (~80). Own share unchanged. |
| `OFFER_WEIGHT`         | 3 / 2 / +2 / 0.5 / 1                   | **keep**                                   | `unlearned` 4 learns all ~8% faster but slows L3 ~5%: a trade, not a win. `nearMerge` 3 changes L3 by ~3%.                                   |
| Forest table           | gnome arcane+frost, fairy light+arcane | **gnome arcane+light, fairy arcane+frost** | One swap between forest-only species: 2-school spread 5.7 → 1.5 pts. Each school still fills 3 forest slots; desert/tundra untouched.        |

### Forest fairness

Own-school odds of a forest mob seal (exact, no pity) by distance `d` from the
start (0 = start, 1 = far edge):

| Class     | d=0   | d=0.5 | d=1   | Mean  | With proposed swap (d=0 / 0.5 / 1) |
| --------- | ----- | ----- | ----- | ----- | ---------------------------------- |
| Warrior   | 38.8% | 38.7% | 39.2% | 38.8% | 38.8 / 38.7 / 39.2%                |
| Cleric    | 37.2% | 38.7% | 41.3% | 39.0% | 38.8 / 38.7 / 39.2%                |
| Ranger    | 38.8% | 38.7% | 39.2% | 38.8% | 38.8 / 38.7 / 39.2%                |
| Occultist | 40.0% | 38.7% | 35.5% | 38.3% | 38.4 / 38.7 / 37.6%                |
| Mage      | 70.8% | 70.5% | 71.5% | 70.7% | 69.2 / 70.5 / 73.6%                |

The averages already meet the rule (spread 0.7 pts); the gap is by distance:
the far edge favours fungiant (the forest's only tier 3, earth+fire), and near
the start Cleric's light is under-weighted. The 1.5-pt floor is fungiant: no
two schools cover all four 2-school classes.

### Class × biome (current values)

Learn all: seals until every learnable spell is learned. L3: seals until the
starting spell has 9 more L1s. Mean / p90. Pity-forced: share of seals the pity
made own-school. The longest off-class streak always reaches the pity cap (4).

| Class       | Biome  | Own share | Pity-forced | Spells | Learn all | Seals to L3 (spell) |
| ----------- | ------ | --------- | ----------- | ------ | --------- | ------------------- |
| Warrior     | forest | 42.7%     | 5.8%        | 13     | 61 / 88   | 112 / 158 Whirlwind |
| Warrior     | desert | 49.8%     | 3.6%        | 13     | 63 / 91   | 117 / 165           |
| Warrior     | tundra | 34.8%     | 9.3%        | 13     | 69 / 95   | 92 / 128            |
| Cleric      | forest | 43.5%     | 5.5%        | 8      | 53 / 70   | 43 / 59 Smite       |
| Cleric      | desert | 54.0%     | 2.8%        | 8      | 47 / 62   | 38 / 52             |
| Cleric      | tundra | 34.2%     | 9.7%        | 8      | 65 / 91   | 37 / 49             |
| Ranger      | forest | 43.0%     | 5.8%        | 11     | 58 / 75   | 42 / 57 SnareTrap   |
| Ranger      | desert | 46.8%     | 4.5%        | 11     | 53 / 71   | 35 / 48             |
| Ranger      | tundra | 41.7%     | 6.3%        | 11     | 63 / 81   | 50 / 68             |
| Occultist   | forest | 43.0%     | 5.9%        | 5      | 20 / 32   | 43 / 59 Frostbolt   |
| Occultist   | desert | 30.5%     | 11.7%       | 5      | 21 / 31   | 90 / 120            |
| Occultist   | tundra | 54.8%     | 2.6%        | 5      | 18 / 29   | 30 / 40             |
| Mage        | forest | 71.4%     | 0.5%        | 17     | 66 / 90   | 83 / 117 Fireball   |
| Mage        | desert | 71.3%     | 0.5%        | 17     | 61 / 85   | 57 / 79             |
| Mage        | tundra | 66.8%     | 0.8%        | 17     | 214 / 352 | 346 / 490           |
| Paladin     | forest | 56.6%     | 2.2%        | 20     | 67 / 90   | 78 / 112 Smite      |
| Paladin     | desert | 68.8%     | 0.7%        | 20     | 65 / 88   | 64 / 89             |
| Paladin     | tundra | 47.5%     | 4.3%        | 20     | 142 / 216 | 73 / 101            |
| Necromancer | forest | 42.8%     | 5.9%        | 8      | 50 / 66   | 43 / 60 Frostbolt   |
| Necromancer | desert | 30.3%     | 11.8%       | 8      | 101 / 136 | 91 / 123            |
| Necromancer | tundra | 54.7%     | 2.5%        | 8      | 37 / 47   | 29 / 40             |

Paladin = Cleric + Warrior; Necromancer = Occultist × 2.

### What-ifs (forest, means)

| Rules         | Warrior own / learn all / L3 | Occultist own / learn all / L3 | Mage own / learn all / L3 | 2-school spread |
| ------------- | ---------------------------- | ------------------------------ | ------------------------- | --------------- |
| current       | 38.8% / 60 / 111             | 38.3% / 19 / 43                | 70.7% / 65 / 82           | 5.7%            |
| wild 10%      | 36.1% / 64 / 118             | 35.5% / 20 / 46                | 68.8% / 67 / 85           | 6.5%            |
| wild 30%      | 41.4% / 58 / 106             | 41.0% / 19 / 41                | 72.6% / 64 / 80           | 5.0%            |
| wild own ×2   | 36.8% / 63 / 116             | 36.3% / 20 / 45                | 69.6% / 66 / 83           | 5.7%            |
| pity 3        | 38.8% / 57 / 105             | 38.3% / 19 / 40                | 70.7% / 65 / 82           | 5.7%            |
| pity 5        | 38.8% / 62 / 117             | 38.3% / 20 / 45                | 70.7% / 66 / 82           | 5.7%            |
| `unlearned` 4 | 38.8% / 55 / 116             | 38.3% / 19 / 43                | 70.7% / 61 / 85           | 5.7%            |
| `nearMerge` 3 | 38.8% / 61 / 108             | 38.3% / 19 / 43                | 70.7% / 65 / 81           | 5.7%            |

Own share here is exact without pity; the class × biome table's is simulated
with pity, hence higher.

### Flagged, not proposed

- **Warrior's L3 is ~2.6× slower** (112 seals vs ~43 for Cleric, Ranger and
  Occultist): arcane has 8 spells, so a 3-card arcane offer rarely shows
  Whirlwind. Pool size, not drop odds, drives this; options (a bigger offer for
  large pools, or a stronger `nearMerge`) need a design call.
- **Tundra has no fire species**: Mage needs 214 seals to learn all there (66 in
  the forest), Paladin 142. Desert has no frost: Necromancer 101 (50 in the
  forest). This is the themed-biome design working as specified; flagging the
  size of the gap.

## Follow-ups

- Passives: apply species schools to the **epic** passive school roll, and a
  sealed epic that offers 1 of 3 epics.
- Research (essence from dispels → a guaranteed chosen spell) and a bounty board.
