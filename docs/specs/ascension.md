# Ascension & spell schools — design spec

Agreed design from the Ascension design session (2026-10-10). Builds on the draft in
`src/config/classes.ts` (class/school tables + `getAscendedClass`/`getAscendedSchools`,
unused until now) and the Abilities system (`docs/specs/abilities-ui.md`).

## Summary

Every spell belongs to one **school**. A character can learn any spell in a school it
has — no more per-class spell lists. A base class has the schools in `class_schools`.
At **level 50** the **Altar of Ascension** in town opens a short **trial** (one boss,
simple to beat). Winning it locks in a **second class**; the pair names an **ascended
class** (15 total) with its own sprite, resource and the **combo schools** from every
pairing of the two classes' schools. Ascension is permanent but can be **respecced**
for **1000 coins + 1 Soul Prism, applied instantly at the altar (no trial)**
(maintainer change, 2026-10-15).

## Decisions (maintainer-confirmed)

| Topic              | Decision                                                                                                                                                                                                                                                                                                                                                              |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Spell gating       | **School-gated.** Each spell has exactly one school; learnable iff the character has that school. `SpellDef.classes` is replaced by `school`. Cross-class learning is intended (experimentation).                                                                                                                                                                     |
| Base schools       | Keep the draft: Warrior arcane/fire · Cleric light/fire · Mage fire/frost/arcane/earth · Occultist frost/dark · Ranger arcane/earth.                                                                                                                                                                                                                                  |
| Ascension trigger  | Player level **50** (new cap **100**; XP past 100 is discarded). Altar POI in town → trial arena.                                                                                                                                                                                                                                                                     |
| Second class       | Any of the 5 (incl. own class). Pair → ascended class via `ascended_classes`; order-independent name.                                                                                                                                                                                                                                                                 |
| Schools gained     | Base schools of both classes + every combo school from pairing them (`getAscendedSchools`). Pure paths double up: Priest (cleric×cleric) = light, fire, divine, holy, flare.                                                                                                                                                                                          |
| Stats              | **Unchanged** — base stats stay the starting class's, an independent system.                                                                                                                                                                                                                                                                                          |
| Resource           | **Fixed per ascended class** (table below), replacing the base class's resource.                                                                                                                                                                                                                                                                                      |
| Identity           | Ascended title + unique sprite (KingBell pack) with a per-class weapon row.                                                                                                                                                                                                                                                                                           |
| Trial              | Altar → 1-room arena vs **one new boss shared by all paths**. A minor memorable moment, simple to beat: **large HP pool, modest damage**; one ability, a **big spell nuke that slowly charges** (telegraphed). Death = back to town, no loss; the second class is confirmed only on a win. Loadout changes stay **town-only** (none at the altar/arena).              |
| Respec             | **1000 coins + 1 Soul Prism, applied instantly at the altar (no trial).** Maintainer change 2026-10-15 (was: then win the trial again). Any ascension change (ascend, respec, god mode) applies live: sprite, resource bar, HUD and loadout update without a reload; spells dormant under the new schools are unequipped and shown disabled (maintainer, 2026-10-16). |
| Soul Prism         | Special item. Very rare drop, **minibosses only, 0.25%**. Also craftable at the Arcanum from **5 Ember Core + 5 Frost Shard + 5 Void Pearl + 200 coins**. Excluded from the Blacksmith special slot (no bonus).                                                                                                                                                       |
| Lost-school spells | **Kept, dormant**: stay in `learnedSpells` at their level, can't be slotted until the school is regained; unslotted on load/respec.                                                                                                                                                                                                                                   |
| New spells         | **None in this epic.** Combo schools are wired and shown; ascended spells land later, one PR each (scaling + recipe per AGENTS.md).                                                                                                                                                                                                                                   |
| Save format        | Add `ascension: { class: AscendedClass; second: PlayerName } \| null`. `character` stays the base class. Old saves load `null`. Dormancy is derived, no field.                                                                                                                                                                                                        |
| UI                 | School badge on ability cards, scrolls and Arcanum. Character screen lists the player's schools. **Nothing greyed/locked** pre-ascension (the future pick is unknown).                                                                                                                                                                                                |

## Spell → school (approved; editable in the PR)

| Class kit | Spell → school                                                                              |
| --------- | ------------------------------------------------------------------------------------------- |
| Warrior   | BattleStomp, Charge, Whirlwind → arcane · Enrage, Retaliation → fire                        |
| Cleric    | Heal, Faith, Smite → light · Consecration, PowerInfusion → fire                             |
| Mage      | Fireball → fire · Frostbolt → frost · Invocation, ManaShield → arcane · EarthShield → earth |
| Occultist | BloodFurnace, Enfeeble, SiphonSoul → dark · kit Fireball → **Frostbolt**                    |
| Ranger    | AimedShot, Focus, Multishot → arcane · SnareTrap → earth                                    |

Occultist loses fire, so Fireball leaves its kit (Frostbolt for now). Existing Occultist
saves keep a learned Fireball **dormant** (behavior change for those saves).

Consequence: base classes can now learn each other's spells (e.g. Warrior → ManaShield,
AimedShot, Fireball). Some spells will want class-agnostic names (backlog).

## Ascended classes

Sheets from `assets/source/50_Characters_KingBell` (`_C/_D/_E` = Set 2). Approved,
tweak after seeing them in game.

| Ascended     | Pair                  | Sheet        | Weapon row     | Resource |
| ------------ | --------------------- | ------------ | -------------- | -------- |
| Knight       | warrior × warrior     | 4 Warrior_B  | sword + shield | Rage     |
| Paladin      | cleric × warrior      | 25 King_A    | sword + shield | Mana     |
| Death Knight | occultist × warrior   | 4 Warrior_D  | sword + shield | Rage     |
| Enchanter    | mage × warrior        | 10 Wizard_B  | wand           | Mana     |
| Warden       | ranger × warrior      | 2 Champion_D | short bow      | Energy   |
| Priest       | cleric × cleric       | 8 Magician_D | staff          | Mana     |
| Elementalist | cleric × mage         | 7 Magician_C | staff          | Mana     |
| Monk         | cleric × occultist    | 19 Ninjas_A  | none           | Energy   |
| Druid        | cleric × ranger       | 23 Hunter_A  | staff          | Mana     |
| Wizard       | mage × mage           | 7 Magician_A | staff          | Mana     |
| Warlock      | mage × occultist      | 24 Hunter_D  | wand           | Mana     |
| Conjurer     | mage × ranger         | 11 Sages_A   | wand           | Mana     |
| Necromancer  | occultist × occultist | 22 Spy_B     | staff          | Mana     |
| Assassin     | occultist × ranger    | 14 Rogue_D   | none           | Energy   |
| Hunter       | ranger × ranger       | 27 Archer_A  | short bow      | Energy   |
| Trial boss   | —                     | 49 Oni_C     | — (2× scale)   | —        |

## Open questions

None open. Boss HP/damage/charge-time numbers are set in the boss PR for review.

## Build order (one PR each)

1. **Spell schools** — `SpellSchool` type + `school` on `SpellDef` (replaces `classes`);
   move `classes.ts` tables to typed, tested `src/lib/schools.ts`; `isOnClass` → school check;
   Occultist kit Fireball → Frostbolt; dormant spells unslotted on load. Tests.
2. **School badges** — ability cards, scroll tooltip, Arcanum; schools on Character screen.
3. **Level cap 100** — XP stops at 100; HUD shows MAX.
4. **Ascended sprites** — extend `scripts/build-player-sheets.ts` with the 15 sheets + boss;
   LoadScene registers them; portraits.
5. **Ascension state** — `ascension` save field + migration, `ascend`/`respec` reducers,
   schools/resource/sprite derived from it; god-mode toggle for testing.
6. **Altar POI + trial arena + boss** — town POI, path picker (shows schools gained),
   arena scene, boss, win → `ascend`.
7. **Soul Prism + respec** — special item, miniboss drop, Arcanum recipe, altar respec:
   1000 coins + 1 Soul Prism, applied instantly at the altar (no trial) — maintainer
   change, 2026-10-15.

## Backlog (not in this epic)

- **School resonance** — 3+ slotted spells of one school → small set bonus.
- **School weaving** — casting two schools within ~3 s triggers their combo school's effect.
- **Ascension preview** — altar shows every path pre-L50 (schools, sprite).
- ~~**Class-agnostic spell renames**~~ — done (display names only; ids, saves and
  recipe keys unchanged): Enrage → Fury, AimedShot → Piercing Bolt, Multishot → Volley,
  Smite → Radiant Strike, BattleStomp → Rupture, ManaShield → Barrier; PowerInfusion
  unchanged.
- Ascended-school spells, one per PR. Design: [ascended-spells.md](ascended-spells.md).
