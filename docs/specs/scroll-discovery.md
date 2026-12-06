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
- At the Arcanum, **Unseal** offers **3 spells** from that school (4 from a
  miniboss). You pick one and get its L1 scroll.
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
| Seal pity        | `sealPity` counts consecutive seals of schools you can't learn; at **4** the next seal is one of your schools (the species' school if it is one of yours, else a random own school). Resets on any own-school seal. Hidden, like `passivePity`. |
| Miniboss         | Its one guaranteed seal is always one of your schools (species' school if yours, else random own). It unseals with **4** choices.                                                                                                               |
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
| Save format      | `sealedScrolls` (school → kind `mob`/`boss` → count; kind keeps a miniboss seal's 4-choice offer), `sealOffers` (school → kind → saved spells), `sealPity`; all defaulted in `loadGame` (`migrateSeals`). **Save-format change.**               |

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
| gnome       | forest         | arcane, frost |
| boar        | forest         | earth, fire   |
| fairy       | forest         | light, arcane |
| fungiant    | forest         | earth, fire   |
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

Coverage: forest has all 6 schools (3 slots each), desert has all but frost, and
tundra has all but fire.

## Flows

**Drop.** `Enemy.dropLoot` `scroll` → `new SealedScroll({ school })`, where
`rollSealSchool(speciesSchools, ctx, sealPity, boss)` picks the school. The roll
dispatches `advanceSealPity(school)` (at loot time, like `advancePassivePity`).
Pickup dispatches `addSealedScroll(school, kind)` (`boss` from a miniboss) and
`recordDrop(entry, "sealed:<school>")`.

**Unseal.** Arcanum → Unseal lists held seals by school (your schools first).
Choosing one shows its offer as `AbilityCard`s with the usual reading hint
(Learn / Upgrade / Merge / Max / off-class). If the school has no saved offer,
`openSeal(school, kind, rollSealOffer(state, school, kind))` saves one (ignored
if one is already saved). Picking a card dispatches `unseal(school, kind, spell)`:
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
   pool, small schools, miniboss size, no duplicates). No runtime change.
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

## Follow-ups

- Passives: apply species schools to the **epic** passive school roll, and a
  sealed epic that offers 1 of 3 epics.
- Research (essence from dispels → a guaranteed chosen spell) and a bounty board.
