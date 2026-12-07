# Passives — design spec

**Approved by the maintainer (2026-11-26).** It fills the 5 locked passive
slots plumbed by the Abilities epic ([abilities-ui.md](abilities-ui.md): empty
`PASSIVE_DEFS`, `PassiveType = never`, saved `passiveLoadout`). **Decisions** are
maintainer-confirmed (design Q&A, 2026-11-19 → 26). Names, augments and the
catalogue are approved; numbers are placeholders, tuned in each story's PR.

## Summary

Passives are always-on bonuses that sit in the 5 passive slots. Each passive has a
fixed **tier**, which matches the gear qualities (common · fine · rare · epic ·
legendary). Tiers get stronger, and each tier adds a layer to the one below:

- **Common–rare**: stat bonuses only (stats, duration, defence, resource, cooldown,
  combat extras, CC reduction).
- **Epic**: rare-level stats plus a **school-wide** augment ("fire spells …").
- **Legendary**: stats plus a **named-ability** augment that changes how that ability
  plays ("Immolate's jump splits to two targets"). Each ability gets **two**
  legendaries, designed to stack.

Passives drop as **passive scrolls** and are learned from the Scrolls tab like spells.
They have no levels and no merging.

## Decisions (maintainer-confirmed)

| Topic           | Decision                                                                                                                                                                                                                                                                                                                                                                                                   |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tier model      | **Separate per tier.** Every passive is its own id with one fixed tier. There is no upgrade line.                                                                                                                                                                                                                                                                                                          |
| Tier content    | Common = 1 stat · Fine = 1 stronger stat + 1 minor stat · Rare = 2 stats or 1 stat + 1 utility · Epic = rare-level stats + school augment · Legendary = stats + named-ability augment.                                                                                                                                                                                                                     |
| Stat form       | **% of total stat** (after gear and boons). Crit chance is in points, as it is today.                                                                                                                                                                                                                                                                                                                      |
| Stat pool       | Existing stats · duration + effect strength % · resource + cooldown · combat extras (crit damage, lifesteal, damage reduction, thorns) · **CC reduction**.                                                                                                                                                                                                                                                 |
| Augment targets | **Epic = school-wide. Legendary = named ability.** Passives are exempt from the ascended-spells "no named cross-references" rule; spells still never name each other.                                                                                                                                                                                                                                      |
| Legendary count | **2 per ability**, complementary, designed to stack.                                                                                                                                                                                                                                                                                                                                                       |
| Stacking        | **Unique by id**, no tier cap: any 5 distinct passives, 5 legendaries included.                                                                                                                                                                                                                                                                                                                            |
| Gating          | Stat passives (common–rare) are **universal**. Epic needs its school. Legendary needs the named ability's school. Off-school scrolls can't be read ("Fire school"), so sell or dispel them.                                                                                                                                                                                                                |
| Missing ability | A legendary whose ability isn't in the active loadout can still be equipped; it is **shown inactive** ("Requires Fireball equipped") and has no effect.                                                                                                                                                                                                                                                    |
| Learning        | Mirrors actives: read from Equipment → Scrolls, which **auto-fills the first empty passive slot** (works mid-run). Swapping is **town only**.                                                                                                                                                                                                                                                              |
| Slot unlocks    | **0 slots at start**; one unlocks at player level **10, 20, 30, 40, 50**. Every locked slot shows a padlock + "Lv N", the next unlock darker. Changes the Abilities spec (all 5 open at L1). Learning with no free unlocked slot just learns ("open Abilities to equip"). On load, passives in now-locked slots move in order into the lowest unlocked slots; any left over are unslotted (still learned). |
| Caps            | **None for now.** Added only if stacking proves game-breaking.                                                                                                                                                                                                                                                                                                                                             |
| Cost reduction  | Applies to **mana, rage and energy** costs only; **health costs are not reduced** (2026-11-26).                                                                                                                                                                                                                                                                                                            |
| Duplicates      | A learned passive can't be read again. **Sell** for gold by tier, or **Dispel** at the Arcanum. No merge-3.                                                                                                                                                                                                                                                                                                |
| Drops           | Own `passive` loot entry. The **tier is rolled on drop** and weighted towards common. Difficulty pushes rolls up. Bosses/minibosses roll with an **epic+ floor**.                                                                                                                                                                                                                                          |
| Visual          | Passive scroll = **new silhouette** in the **gear rarity palette**. Ability scrolls keep their L1–L3 look.                                                                                                                                                                                                                                                                                                 |
| Icons           | Reuse art in a tier frame: stat passive = stat icon · epic = school icon · legendary = the named ability's `atlas-icons` frame + orange frame + corner gem.                                                                                                                                                                                                                                                |
| Scope           | Framework + stat passives + epics for the **6 base schools** + 2 legendaries per **base-school spell** (24 spells → 48). Combo-school epics/legendaries are a follow-up epic.                                                                                                                                                                                                                              |
| Process         | This spec PR first; the epic and stories are created after approval.                                                                                                                                                                                                                                                                                                                                       |

## Tiers

Gear quality colours (`src/entities/Loot/*.ts`). Budgets are _proposed_ (% of total
stat).

| Tier      | Colour    | Content                           | Budget (proposed)  | Drop weight |
| --------- | --------- | --------------------------------- | ------------------ | ----------- |
| Common    | `#bbbbbb` | 1 stat                            | ~5%                | 50          |
| Fine      | `#00dd00` | 1 stat + 1 minor                  | ~8% + ~3%          | 28          |
| Rare      | `#0077ff` | 2 stats, or 1 stat + 1 utility    | ~10% + ~6%         | 15          |
| Epic      | `#9900ff` | rare-level stats + school augment | ~8% + ~8%, augment | 6           |
| Legendary | `#ff9900` | 1 themed stat + named augment     | ~6%, augment       | 1           |

## Rules (mechanics — proposed, open to override)

- **Burn never downgrades (mechanics).** Burn uses `refresh` stacking: one burn per
  enemy, and the newest application replaces damage and duration. A passive-added
  burn (Kindling, Sanctified Ground, Burning Retort) is therefore skipped on an
  already-burning target, so it can't overwrite a stronger burn.
- **Vengeance (mechanics).** Retaliation still reflects immediately; each reflected hit
  also stores 50% of its damage. When the boon expires, the total is dealt as one
  physical hit to every enemy within 140 px of the player, then the store clears.
  Recasting keeps accumulating. No nova if the player is dead, the augment was
  swapped out meanwhile, or the spell is destroyed (cleanup).
- **Hallowed Trail (mechanics).** Read at cast: that zone follows the player for its
  whole lifespan at radius x0.75 (60 px), keeping its cast offset under the player's
  feet; ticks, interval and lifespan are unchanged. It is moved after the physics
  step each frame (`AreaEffect` `follow`, released in `cleanup()`) and stops, staying
  put, if the player goes inactive. Swapping the passive mid-zone applies on the next
  cast. Radius augments multiply through `consecrationRadius` (with Sanctified
  Ground: 80 x 1.3 x 0.75 = 78 px).
- **Duration bonuses keep whole ticks (mechanics).** For ticking effects (DoTs, HoTs,
  per-second boons), a duration bonus rounds the new duration **up** to the next
  whole tick interval. Any bonus > 0 adds at least one tick and never ends mid-tick
  (e.g. a 3 s / 500 ms burn at +15% = 3.45 s → 3.5 s = 7 ticks).
- **School match is exact.** A fire epic affects spells whose `school === "fire"`.
  Combo schools that contain fire (e.g. flare) are not included; those get their own
  epics in the follow-up.
- **Inactive is derived, not saved.** Like dormant spells, an inactive legendary is
  computed from `abilityLoadout`. Ascension respec can make epics dormant (school
  lost); they are shown inactive the same way.
- **Live changes.** Auto-equip mid-run and town swaps apply immediately: stats are
  recomputed, and spells re-read their augments (same path as the mid-run level change).
- **Estimates include passives (maintainer-set).** Wherever estimated values show
  (ability card, scroll tooltip, Arcanum), `spellPreview` applies the resolved
  passives: stat %, school-wide bonuses (e.g. "fire damage +10%"), duration and
  effect-strength bonuses. No picker hints linking passives to abilities; players
  work that out.
- **Character screen** lists passive-adjusted totals for the new stats (CDR, DR,
  lifesteal, CC reduction, …) so stacking is visible.
- **Trade-offs only where they change play (maintainer-set).** A legendary carries a
  drawback only if it changes how the ability is used, never as a pure numeric tax.
  Marked ⚖ in the catalogue.
- **Boss resistance** (ascended-spells general rule) still applies to any CC that a
  passive adds.

## Screens

Same chrome as Abilities; no new visual language.

- **Abilities → PASSIVE row**: drop "coming soon". Unlocked slots are open; every locked one shows the padlock with its unlock level ("Lv 30") under it, the next unlock drawn darker; locked slots can't be tapped. Slots hold the
  passive icon in its tier frame. Tap → card; Change/Remove behave as for active slots
  (town only; "Change in town" in a dungeon). Picker = the ability-picker view, with a
  grid of learned passives sorted by tier and a purple **New** pill.
- **Inactive**: slot icon at 40% opacity with a small red `!`. The card shows
  "Requires Fireball equipped" / "Needs the fire school" in red.
- **Passive card**: white, 5 px border in the tier colour. Name; "Legendary passive ·
  Fire" (muted); stat lines; augment text; for a legendary, "Augments: Fireball" with
  the ability icon. Shared formatter for the card, tooltip and Arcanum.
- **Equipment → Scrolls tab**: passive scrolls are listed after ability scrolls,
  sorted by tier, **legendary → common**, then by name. Each tile is the tier's
  charter with the count badge bottom-right. A passive scroll not yet learned (and
  readable) gets a **gold sparkle pip** top-left; learned and off-school scrolls get
  no pip. The tooltip is the spell scroll's (same component and anchoring), with a
  tier-coloured border: "Kindling Scroll", "Epic passive · Fire" (school badge for
  epic and legendary only, **greyed when off-school**), stat lines, the augment text
  (a legendary's prefixed with its ability), then the hint. Learn (purple) reads the
  scroll; Sell uses the sell popup with the tier's sell value. Hint states:

| State                     | Learn     | Hint                                               |
| ------------------------- | --------- | -------------------------------------------------- |
| Readable, not learned     | **Learn** | "Learns Kindling and fills an empty passive slot." |
| Already learned           | disabled  | "Already known — sell or dispel at the Arcanum."   |
| Off-school (epic/legend.) | disabled  | "Fire school only. Sell it or dispel it."          |

### Passive scroll sprite (approved)

- **Sealed charter**: a 15 × 15 folded sheet with a dog-ear, tied with a ribbon band,
  a wax seal and two pendant tails, drawn at 3× (45 px). It reads as different from
  the two-roll spell scroll at a glance.
- **Tier = ribbon + seal colour** in the rarity palette (`#bbbbbb` / `#00dd00` /
  `#0077ff` / `#9900ff` / `#ff9900`); the sheet stays parchment (the spell scroll's
  L1 palette). Legendary adds a 1 px gold edge and a twinkle pixel.
- **No glyph**: the seal carries only a stamped ring. The tier is the only signal on
  the sprite; which passive a scroll holds is in its tooltip.
- **Ground drop**: a 16 × 16 charter per tier (`passive-drop-<tier>.png`), ribbon
  and seal tinted by tier, so a legendary drop is visible on the floor. (Spell
  scrolls show one generic sprite.)
- Generated by `npm run scrolls:build` from `src/helpers/passiveScrollSprites.ts`:
  `public/graphics/atlas/passive-scrolls.png` + `.json`, the five drops and the
  sparkle pip (`passive-pip-new.png`) in `public/graphics/images/`.

## Data model (mechanics — proposed)

- `PassiveTier = "common" | "fine" | "rare" | "epic" | "legendary"`.
- `PassiveDef` gains: `tier`, `stats: Partial<Record<PassiveStat, number>>` (% or
  points), `school?: SchoolType` (epic), `ability?: SpellType` (legendary),
  `augment?: AugmentId`, `effect` (card text), `icon` (stat/school/ability ref).
- `PassiveStat`: existing `STAT_NAMES` plus new keys `effect_duration`,
  `healing_done`, `shield_strength`, `resource_regen`, `resource_max`,
  `cost_reduction`, `cooldown_reduction`, `crit_damage`, `lifesteal`,
  `damage_reduction`, `thorns`, `cc_reduction`.
- **Save (maintainer-approved):** add `learnedPassives: PassiveType[]` and
  `passiveScrolls: Partial<Record<PassiveType, number>>`. The tier lives on the def, so
  no level key is needed. `passiveLoadout` already exists. Old saves load empty lists. Unlocked slot count is derived from player level, not saved.
- Actions: `readPassiveScroll(id)` (learn + auto-equip), `equipPassive(slot, id |
null)` (swap semantics, refused outside town), `sellPassiveScroll(id, count)`,
  `dispelPassiveScroll(id)`.
- **Resolver** `src/lib/passives.ts` (pure, Phaser-free, unit-tested):
  `resolvePassives(state) → { stats, mods, augments, inactive }`. UI and runtime both read it.
- **Seams (shared systems, each its own PR, tag-based, no spell names):**
    - stats → the player stat pipeline (`% of total`)
    - `effect_duration`, `healing_done`, `shield_strength` → spell value / boon / bane
      resolvers (`spellValues.ts`, `levelScaling.ts`)
    - cost / cooldown / resource → `Spell` cost and `effectiveCooldown`, resource regen
      (an epic's school-wide cost cut, e.g. Resonance, is a `schoolCostReductionPct`
      `SchoolBonusParams` field added to `cost_reduction` by `schoolCostMods`, in
      `Spell` and `spellPreview` alike)
    - crit damage, lifesteal, DR, thorns → the player hit/damage path
    - CC reduction → the player control-state application
    - augments → a typed `AugmentId` hook: a spell asks `hasAugment(id)` and reads its
      params. School augments use the same hook, filtered by `school`.
- Loot: add `"legendary"` to `LootRarity`, with a `RARITY_BOOST` of 3 (proposed). The
  tier roll weights each tier by `rarityBoost`. Sell values (proposed): 10 / 20 / 40 /
  80 / 200. Dispel returns components by tier, plus 1 special for epic and 3 for
  legendary.
- Every new passive defines: def, stats, augment params, drop weight, sell/dispel
  values (a test fails otherwise, as for `SPELL_RECIPES`).
- **Augment hook pattern** (set by Kindling, #909). Each epic/legendary story:
    - **Params**: its numbers live in `AUGMENT_PARAMS` (`src/lib/augments.ts`), typed
      in `src/types/augments.ts`; code reads them, never inline literals.
    - **Where the hook lives**: a school (epic) augment that reacts to a shared event
      goes in that event's one shared hook, keyed by tag (source kind, exact
      `school`), never in each spell. Spell hits: add an entry to `ON_SPELL_HIT` in
      `src/entities/Spells/spellHitAugments.ts` (called from the player's
      `PLAYER_DAMAGE_DEALT` listener; spell sources only, so DoT ticks never
      trigger). Minions: add to `ON_SUMMON` / `ON_KILL` in
      `src/entities/Minion/minionAugments.ts` (called from `Allies` on each summon
      and each `ENEMY_KILLED`; keyed by the summoning spell's exact school). Spell
      casts: add to `ON_SPELL_CAST` in `src/entities/Spells/spellCastAugments.ts`
      (called from the player's `"spell:cast"` listener, after the cast has paid
      and started its own cooldown; keyed by the cast spell's exact school; it
      sees every slotted spell, e.g. Leyline's `reduceCooldown` on the others, and
      the caster, e.g. Devotion's `grantDamageReduction`: a stack of short DR,
      one shared timer per source, added to the S4 DR in `Player.hit`). Spell
      heals: add to `ON_SPELL_HEAL` in `src/entities/Spells/spellHealAugments.ts`
      (every spell heal on the player goes through `healFromSpell`, which runs the
      hook with the overheal that `Health.adjustValue` returns; keyed by the
      healing spell's exact school, e.g. Radiance). Augments that grant the
      player a shield share one seam, `Player.topUpShield(maxHpPct, amount?)`:
      it raises the shield by `amount` (default: all the way) up to a share of
      max HP and never lowers a bigger one (Stonehide's cast refreshes to 5%;
      Radiance's overheal fills up to 10%). A
      legendary (one named ability) reads its augment inside that spell via
      `this.augmentParams(id)`, or `this.watchAugments()` for cached state.
      Extra hits of one cast (Cyclone, #933: Whirlwind's follow-up spins on a
      `scene.time` event, removed in `cleanup()`) are hits, not casts: no cost,
      cooldown or `"spell:cast"`, so cast hooks (Leyline) fire once per cast,
      while per-hit effects (spell-hit hooks, a hit-stacking pair such as
      Lacerate) apply on every spin.
    - **Zeal** (#946): Faith's DoT ticks check the player's health when they fire.
      At full health a tick hits the nearest living enemy for the
      tick's amount instead of healing (within `rangePx`, 200 px placeholder; none in range, nothing happens); it is not a heal, so it skips
      `healFromSpell` and never triggers Radiance. The cast's initial heal is
      unchanged. Below full health it heals as normal.
    - **Legendary on the card** (Split Arrows #931, Explosive #939, Twin Flame #940): `spellPreview`
      takes the active augments (last argument, from `useSpellPreview`) and adds the
      legendary's rows in its ability's `case`, through a helper shared with
      combat (e.g. `explosiveSplash`, `twinFlameDamage` in `spellValues.ts`).
    - **School bonus on a value** (set by Deep Chill, #913): an epic that scales a
      shared value (damage, slow strength / duration) declares a generic
      `SchoolBonusParams` field (`schoolSlowStrengthPct`, …), summed per exact
      school by `schoolBonuses`. Combat and `spellPreview` read it through one
      shared helper (e.g. `slowDurationPct` / `slowStrengthMultiplier` in
      `spellValues.ts`, for slows tagged `durationCC: "slow"`), never the augment id.
    - **More school bonuses** (Inner Blaze, #910), same pattern. Damage:
      `schoolDamagePct`, applied to every player spell hit in `Enemy.hit`
      (`playerSourceDamageMultiplier`). Boon duration: `schoolBoonDurationPct`,
      added to the effect-duration bonus (one extension, whole ticks) by
      `playerBoonDuration` for boons tagged `durationBoon` in `SPELL_VALUES`;
      spells re-derive it live (`watchSchoolBonuses`).
      Crit vs a slowed target (Brittle, #914): `schoolSlowedCritChance`, read at
      the roll: a spell that rolls per hit passes its target to
      `setValue(value, target)`, which adds `schoolCritBonus` to
      `Player.isCritical(bonus)`.
      Health cost and spell lifesteal (Hunger, #917): `schoolHealthCostReductionPct`
      cuts a spell's health cost through `reducedHealthCost` (e.g. Blood Furnace's
      drain), in combat and `spellPreview`: the one health-cost cut (the generic
      `cost_reduction` stays mana / rage / energy only, per Decisions).
      `schoolLifestealPct` adds to the S4 lifesteal in `Player.lifesteal` for
      the school's spell hits (`playerSourceLifesteal`; DoT ticks and minion
      hits excluded).
      Root duration and summon stats (Rootbound, #915): `schoolRootDurationPct`,
      added to the effect-duration bonus (one extension) by `playerRootDuration`
      for roots tagged `durationCC: "root"` (boss resistance still shortens them);
      `schoolSummonStatsPct`, scaling a summon's attack power and max health in
      `applySummonAugments` (by the summoning spell's exact school, snapshotted
      at summon) and the summon rows of `spellPreview`.
    - **Damage taken** (Withering, #962): a legendary spell passes
      `damageTakenPct` on the effect it applies (`EffectRequest`); `Effects`
      sums it (`damageTakenMultiplier`) and `Enemy.hit` multiplies every
      player-owned hit by it. `spellPreview` takes the active augments for the
      card row.
    - **Projectile pierce** (Glacial Spike, #951): a projectile spell overrides
      `projectilePierce()` (none by default), read at launch; `Projectile` then
      hits each live enemy whose body its path touches, once, and flies on
      through its target for `throughPx`. The aimed target takes the impact
      (and VFX); every other one runs the same `effect(target)`, so per-hit
      rules (Brittle's roll, Deep Chill's slow) apply to each. An optional
      `maxExtra` caps the other targets hit (Truestrike, #919: Piercing Bolt's
      arrow takes the nearest `extraPierce` = 2 more, then ends).
    - **Chained strikes** (Chain of Light, #949): after its hit, the spell
      jumps to the nearest unhit live enemy within `jumpRange` of the last hit,
      up to `jumps` times; each jump is the spell's own strike (own crit roll,
      its damage **and** its self-heal) at `jumpPct`, so a heal rule on the
      strike (Judgement) applies per jump. Combat and the ability card read
      `chainOfLightJumps` (Jumps / Jump damage / Jump healing rows).
    - **Smite heal rule** (Judgement, #950): `Smite.strike` multiplies its heal by
      `healMultiplier` and tops the shield up with the overheal (`healFromSpell`
      returns it) to `shieldMaxHpPct` (15%) of max health via `Player.topUpShield`;
      a chained jump is its own strike, so each jump counts. One conversion with
      Radiance: Radiance shields first (cap 10%), Judgement tops up only the
      overheal Radiance did not shield (cap 15%), so one overheal never yields
      more shield than itself. Combat and the card
      read `judgementHeal` (the Healing row is doubled).
    - **Glutton** (#966): `SiphonSoul.healParticle` (each returning drain particle's
      heal) tops the shield up with the overheal (`healFromSpell` returns it) to
      `shieldMaxHpPct` (20%) of max health via `Player.topUpShield`, 1:1, read live.
      Shield an earlier overheal hook already made from that heal counts toward it
      (one conversion). Independent of Soul Tether, so the two stack. The card adds
      a note.
    - **Second drain** (Soul Tether, #965): at cast, `SiphonSoul.startTether` links the
      nearest other live enemy within `rangePx` (150) of the target (from a copy of
      the group) and runs a second, smaller drain stream from it at `drainPct` (50%)
      of the drain's damage and healing per particle. Its particles heal through
      `healParticle`, so Glutton shields their overheal too. The link breaks (stops
      emitting; drained particles still return) when the channel ends or either
      enemy dies or despawns, and never re-links in that cast. Combat and the card
      read `soulTetherDrain` (Tether healing row + note).
    - **Steadfast** (#945): each Faith tick that heals also tops the shield up by
      `shieldPct` (30%) of the amount it rolled (crit and modifiers included,
      shielded even when it overheals), up to `shieldMaxHpPct` (10%) of max health
      via `Player.topUpShield`. What Radiance already shielded from that tick's
      overheal counts toward it, so one heal never shields twice. The cast's
      initial heal and Zeal's full-health damage ticks (not heals) add no shield.
    - **Wind-up and heal trade-off** (Swift Prayer, #947): a spell may expose an
      optional `windUpTime()` that `CastingController` reads instead of its static
      `castTime` (Heal returns 0 while the augment is active). Heal's healing is
      scaled by `swiftPrayerHealingMultiplier` (×0.8) in combat and the card.
    - **Overflow** (#948): `healFromSpell` returns the overheal; Heal pulses
      `damagePct` % of it (magic damage, no crit roll) to enemies within `radiusPx`
      of the player. Only Heal's own overheal pulses; the card adds a note.
    - **Pack of summons** (Pack Leader, #957): one Summon Beast cast raises
      `beasts` beasts side by side (the Allies cap is the pack size), each at
      `statsPct` % attack power and max health (`summonBeastPack`, through
      `summonStatsMultiplier`; Rootbound applies on top, per beast). Command
      applies to every beast through `SummonBeast.commandBeast`, the per-beast
      seam a Command augment (Primal Bond) extends. The slot stays on Command
      while any beast lives; the last death starts the summon cooldown.
    - **Taunt** (Primal Bond, #958): `commandBeast` also heals each beast
      `healPct` % of its max health (`primalBondHeal`, shared with the card;
      straight on the beast's Health, not `healFromSpell`, whose hooks are the
      player's) and puts a `taunt` effect (`cc: "taunt"`, one per beast as
      source) on the Command target and every live enemy within
      `tauntRadiusPx` of it for `tauntSec`. A taunted enemy's foe and target
      are the nearest live taunter, chased from any distance
      (`Enemy.taunter`, read in `updateFoe`); as a CC, boss resistance halves
      it. `RangerPet` removes its taunts when the beast dies, despawns, is
      released or the scene shuts down, and a taunt from a beast that is not
      alive never holds.
    - **Army of undead** (Legion, #963): one Raise Undead cast consumes its corpse
      once and raises `minionsPerCorpse` minions side by side, each at the full stat
      share, under the Allies cap `minionCap` (replace-oldest at the cap, so a full
      army swaps its 2 oldest), each lasting `durationReductionPct` % less
      (`raiseUndeadArmy`, shared with the card; Grave Pact's +25% applies on top). A
      healer corpse still heals once. Minions keep the cap and lifespan they were
      raised with; after Legion is swapped out the next raise trims the army to the
      base cap. Expiry seam: `RaiseUndead.onMinionExpired(minion)` runs for each of
      its minions whose lifespan ends (not killed or replaced); Grave Burst acts there.
    - **Expiry burst** (Grave Burst, #964): at that seam the expiring minion deals
      `damagePct` (50) % of its own max health (so its stat share, Rootbound
      included) to every enemy within `radiusPx` (80) of where it stood: magic, no
      crit roll, a Raise Undead spell hit (school damage applies; its kills leave
      corpses). Enemies snapshotted before the hits. Read live at the expiry; none
      once the player is dead. A killed or replaced minion never bursts. Each Legion
      minion bursts on its own; Grave Pact only delays it. The card reads
      `graveBurstDamage` (Expiry burst, as % of the corpse's health; Burst radius).
    - **Shatterguard** (#929): Barrier raises one _layer_ per cast at
      `shatterguardAbsorbMultiplier` (×0.6) in combat and the card. `Player.takeDamage`
      emits `"shield:absorbed"` before each drop; the layer counts absorbs up to its own
      portion, so absorb by another shield source (Radiance, Judgement, Steadfast,
      Stonehide) never counts. When the shield breaks, `blastPct` % of the layer's
      absorb hits enemies within `radiusPx` (150 px placeholder) of the player (magic,
      no crit roll). Augments are read at the cast. `ManaShield.raiseLayer(…, remaining)`
      raises further layers one by one; each breaks and blasts (`breakLayer`): Layered
      Ward passes `charges - 1`, so two shields, two blasts; the cooldown starts after
      the last.
    - **Tests** next to the hook: applies when equipped; not when unequipped or
      inactive (school lost / ability unslotted); not for other or combo schools;
      plus the augment's own rule (e.g. never over an existing burn).

## Catalogue (approved; numbers are placeholders)

`MP` magic power · `AP` attack power · `AS` attack speed · `HP` max health · `Def`
defence · `Crit` crit chance (points) · `CDR` cooldown reduction · `DR` damage
reduction · `CCR` CC reduction.

### Common (1 stat)

| Id         | Name       | Stats              |
| ---------- | ---------- | ------------------ |
| Brawn      | Brawn      | +5% AP             |
| Insight    | Insight    | +5% MP             |
| Vigor      | Vigor      | +6% HP             |
| Bulwark    | Bulwark    | +6% Def            |
| Swiftness  | Swiftness  | +4% speed          |
| Precision  | Precision  | +2 Crit            |
| Celerity   | Celerity   | +4% AS             |
| Mending    | Mending    | +10% HP regen      |
| Wellspring | Wellspring | +6% resource regen |

### Fine (1 stat + 1 minor)

| Id            | Name            | Stats                               |
| ------------- | --------------- | ----------------------------------- |
| WarriorsGrit  | Warrior's Grit  | +8% AP, +3% HP                      |
| ScholarsFocus | Scholar's Focus | +8% MP, +4% resource regen          |
| Stoneskin     | Stoneskin       | +8% Def, +5% CCR                    |
| Fleetfoot     | Fleetfoot       | +6% speed, +3% AS                   |
| KeenEye       | Keen Eye        | +3 Crit, +10% crit damage           |
| Lifeblood     | Lifeblood       | +8% HP, +15% HP regen               |
| LingeringArts | Lingering Arts  | +8% effect duration, +3% MP         |
| Thrift        | Thrift          | −5% resource cost, +3% resource max |

### Rare (2 stats, or stat + utility)

| Id           | Name          | Stats                                                     |
| ------------ | ------------- | --------------------------------------------------------- |
| BattleTrance | Battle Trance | +10% AP, +6% AS                                           |
| ArcaneFlow   | Arcane Flow   | +10% MP, 6% CDR                                           |
| IronWill     | Iron Will     | +10% Def, +15% CCR                                        |
| VampiricEdge | Vampiric Edge | +8% AP, 3% lifesteal                                      |
| AegisLore    | Aegis Lore    | +15% shield strength, +8% HP                              |
| Sanctity     | Sanctity      | +15% healing done, +10% HP regen                          |
| Patience     | Patience      | +15% effect duration (boons, DoTs, CC, Consecration zone) |
| Spite        | Spite         | 10% thorns, 5% DR                                         |
| DeepReserves | Deep Reserves | +10% resource max, +10% resource regen                    |
| Assassin     | Assassin      | +5 Crit, +20% crit damage                                 |

### Epic (rare-level stats + school augment) — 2 per base school

| School | Name        | Stats             | Augment                                                                                                                           |
| ------ | ----------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| arcane | Resonance   | +8% AP, +8% MP    | Arcane spells cost 15% less.                                                                                                      |
| arcane | Leyline     | +6% AS, +6% speed | Casting an arcane spell takes 0.5 s off other arcane cooldowns.                                                                   |
| fire   | Kindling    | +10% MP           | Fire spell hits apply a short burn (2 s). Never replaces a burn: on an already-burning target it does nothing.                    |
| fire   | Inner Blaze | +8% AP, 5% DR     | Fire boons last 25% longer (whole-tick rounding, see Rules); fire damage +10%.                                                    |
| light  | Radiance    | +15% healing done | Overhealing from light spells becomes a shield (max 10% HP).                                                                      |
| light  | Devotion    | +10% HP           | Casting a light spell grants 3% DR for 3 s (stacks ×3).                                                                           |
| frost  | Deep Chill  | +10% MP           | Frost slows are 40% stronger and last 50% longer.                                                                                 |
| frost  | Brittle     | +5 Crit           | +15 crit chance against slowed enemies with frost spells.                                                                         |
| earth  | Rootbound   | +10% Def          | Earth roots last 30% longer; earth summons have +20% stats.                                                                       |
| earth  | Stonehide   | +10% HP           | Casting an earth spell grants a shield worth 5% HP.                                                                               |
| dark   | Hunger      | 3% lifesteal      | Health costs of dark spells −25%; dark damage heals you for 10% of it.                                                            |
| dark   | Grave Pact  | +10% MP           | Dark-raised minions last 25% longer; each kill by you or your minions extends every raised minion's remaining lifespan by 0.25 s. |

Frost has one base spell (Frostbolt), so its epics are narrow until combo-school
frost spells join in the follow-up.

### Legendary (themed stat + named augment) — 2 per base-school spell

Each pair is built to stack (combo column).

| Ability                   | Legendary A                                                                                                                                                                                                                                                                        | Legendary B                                                                                                                            | Combo                                      |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Piercing Bolt (AimedShot) | **Truestrike** (+6% AP): the arrow pierces up to 2 more enemies.                                                                                                                                                                                                                   | **Hunter's Patience** (+3 Crit): wind-up −50%; +50% damage to full-HP enemies.                                                         | Fast line-clears that open on fresh packs. |
| Rupture (BattleStomp)     | **Aftershock** (+6% Def): a second stomp 1 s later at 50% damage re-stuns.                                                                                                                                                                                                         | **Fault Line** (+6% HP): radius +40%, target cap +3.                                                                                   | Wide double stun-lock.                     |
| Charge                    | **Unstoppable** (+6% AP): passes through enemies, hitting and stunning each one on the path.                                                                                                                                                                                       | **Momentum** (+4% speed): a kill within 2 s of a charge resets its cooldown.                                                           | Chain-charging through packs.              |
| Focus                     | **Tunnel Vision** (+3 Crit): crits while Focus is active extend it by 0.5 s (max +3 s).                                                                                                                                                                                            | **Afterimage** (+4% AS): when Focus ends, keep half its bonus for 6 s.                                                                 | Near-permanent Focus.                      |
| Invocation                | **Surge** (+6% MP): Invocation becomes an instant cast; its regen runs for the full duration without channelling, so you can cast during it.                                                                                                                                       | **Echo** (+4% resource regen): each spell cast takes 1 s off Invocation's cooldown.                                                    | Free-casting regen window, cycled often.   |
| Barrier (ManaShield)      | ⚖ **Shatterguard** (+6% MP): absorbs 40% less, but when it breaks it deals 100% of the absorbed damage to nearby enemies. The shield becomes a bomb you want hit.                                                                                                                  | **Layered Ward** (+6% HP): holds 2 charges.                                                                                            | Two shields, two blasts.                   |
| Volley (Multishot)        | **Split Arrows** (+6% AP): +2 targets.                                                                                                                                                                                                                                             | **Ricochet** (+4% AS): each arrow bounces once at 50%.                                                                                 | Screen-wide volley.                        |
| Whirlwind                 | **Cyclone** (+6% AP): spins 3 times over 1.5 s.                                                                                                                                                                                                                                    | **Lacerate** (+6% Def): each Whirlwind hit applies a bleed stack (enemy bleed, `group`, up to 5).                                      | 3 spins = 3 bleed stacks per cast.         |
| Consecration              | ⚖ **Hallowed Trail** (+6% HP): the area follows you, radius −25%. Pulls you into melee instead of kiting into a zone.                                                                                                                                                              | **Sanctified Ground** (+6% MP): radius +30%; enemies inside burn.                                                                      | Walking burn aura.                         |
| Fury (Enrage)             | **Bloodlust** (+6% AP): kills while active add 1 s (max +5 s).                                                                                                                                                                                                                     | ⚖ **Berserk** (+6% HP): below 40% HP its bonuses are doubled, but it no longer gives HP regen. You play low on purpose.                | Long, risky frenzy.                        |
| Fireball                  | **Explosive** (+6% MP): explodes on impact for 60% splash.                                                                                                                                                                                                                         | **Twin Flame** (+3 Crit): fires a second fireball at another enemy for 60%.                                                            | Two exploding fireballs.                   |
| Power Infusion            | ⚖ **Overcharge** (+6% MP): bonuses +50%, but it drains 3% HP/s while active. An all-in window to pair with heals or lifesteal.                                                                                                                                                     | **Shared Power** (+6% HP): your minions/pet get the same buffs.                                                                        | Short burst for the whole army.            |
| Retaliation               | **Burning Retort** (+6% Def): reflected damage applies burn.                                                                                                                                                                                                                       | **Vengeance** (+6% HP): reflected damage is stored and released as a nova when it ends.                                                | Tank that explodes.                        |
| Faith                     | **Steadfast** (+6% HP): each tick also shields for 30% of its heal.                                                                                                                                                                                                                | **Zeal** (+6% MP): ticks at full HP damage the nearest enemy instead.                                                                  | Never-wasted HoT.                          |
| Heal                      | ⚖ **Swift Prayer** (+4% speed): no wind-up, −20% healing. A reactive emergency heal instead of a pre-cast one.                                                                                                                                                                     | **Overflow** (+15% healing done): overhealing pulses as damage to nearby enemies.                                                      | Instant heal-nuke.                         |
| Radiant Strike (Smite)    | **Chain of Light** (+6% MP): jumps to 2 more enemies at 70%.                                                                                                                                                                                                                       | **Judgement** (+6% HP): heal doubled; overheal becomes a shield.                                                                       | Chained lifesteal.                         |
| Frostbolt                 | **Glacial Spike** (+6% MP): pierces.                                                                                                                                                                                                                                               | **Frozen Solid** (+3 Crit): a hit on an already-slowed enemy freezes it for 1 s and consumes the slow, so it can't be chained forever. | Pierce slows, then freezes the line.       |
| Earth Shield              | **Bedrock** (+6% Def): +4 charges; each charge used gives +1% DR for its duration.                                                                                                                                                                                                 | **Quake Shell** (+6% HP): the last charge erupts, stunning nearby enemies for 1 s.                                                     | Long shield, stun finale.                  |
| Snare Trap                | **Caltrops** (+6% AP): places 2 traps; trap damage and bleed +100% (placeholder).                                                                                                                                                                                                  | **Barbed Net** (+6% Def): the root spreads to enemies within 60 px.                                                                    | Root zones that shred.                     |
| Summon Beast              | **Pack Leader** (+6% HP): 2 beasts at 60% stats.                                                                                                                                                                                                                                   | **Primal Bond** (+6% Def): Command heals the beast 30% and makes it taunt.                                                             | Tanky pack.                                |
| Blood Furnace             | **Crimson Engine** (+6% MP): spell damage +20% while active.                                                                                                                                                                                                                       | **Reclaim** (+6% HP): 50% of the health spent heals back over 5 s after it ends.                                                       | Safe damage window.                        |
| Enfeeble                  | **Contagion** (+6% MP): when an Enfeebled enemy dies, Enfeeble jumps to the 2 nearest non-Enfeebled enemies within 200 px of the corpse at full duration; jumps have no limit. Never jumps onto an already-Enfeebled enemy, so it spreads through the pack instead of multiplying. | **Withering** (+6% Def): Enfeebled enemies take +15% damage.                                                                           | Pack-wide rolling debuff.                  |
| Raise Undead              | ⚖ **Legion** (+6% MP): each corpse raises 2 minions; minion cap 5 → 8; minion duration −30%. A bigger, shorter-lived army.                                                                                                                                                         | **Grave Burst** (+6% HP): minions explode when they expire.                                                                            | Swarm that detonates.                      |
| Siphon Soul               | **Soul Tether** (+6% MP): chains to a second enemy at 50%.                                                                                                                                                                                                                         | **Glutton** (+6% HP): overheal becomes a shield (max 20% HP).                                                                          | Double drain into a shield.                |

**Immolate (flare, ascended)**, kept for the follow-up: **Forked Flame** (the jump splits to
2 targets) + **Wildfire** (the jumped burn jumps 1 more time). It belongs to the
combo-school follow-up epic (maintainer-set).

## Proposed issue breakdown (created after approval)

Epic: **Passives**. Framework stories first, then the catalogue.

| #      | Story                                                                                    | Notes                     |
| ------ | ---------------------------------------------------------------------------------------- | ------------------------- |
| F1     | Data model, registry, save fields, actions, migration                                    | Save-format change        |
| F2     | Resolver + stat seam (% of total), caps, live recompute                                  | Pure lib + tests          |
| F3     | Passive scroll sprite (5 palettes) + ground drop + Scrolls tab tiles/tooltip/hints       | Visual evidence           |
| F4     | `passive` loot entry, tier roll, `legendary` rarity, boss epic+ floor                    |                           |
| F5     | Abilities passive row: unlock, picker, card, tier frame, inactive state                  | Visual evidence           |
| F6     | Arcanum dispel + sell values                                                             |                           |
| F7     | Augment hook (`AugmentId`, `hasAugment`, school filter) + `spellPreview` integration     | No spell names in the API |
| F8     | Passive slot unlocks at L10/20/30/40/50 (row, padlock labels, auto-equip respects locks) | Changes Abilities spec    |
| F9     | Character screen: passive-adjusted totals for new stats                                  | Visual evidence           |
| F10    | Bad-luck protection (`passivePity` save field, +0.25 per miss)                           | Save-format change        |
| F11    | Arcanum Attune (epic + specials + coins → school legendary)                              | Visual evidence           |
| S1     | Existing-stat passives (all common/fine/rare using existing stats)                       | Batched                   |
| S2     | Duration + effect-strength seam + its passives                                           | Batched                   |
| S3     | Resource + cooldown seam + its passives                                                  | Batched                   |
| S4     | Combat-extras seam (crit dmg, lifesteal, DR, thorns) + its passives                      | Batched                   |
| S5     | CC-reduction seam + its passives                                                         | Batched                   |
| E1–E12 | One story per epic passive                                                               | Needs F7                  |
| L1–L48 | One story per legendary                                                                  | Needs F7; one PR each     |

Order: F1 → F2 → (F3, F4, F5 in parallel) → F6 · F7 · F8 · F9 · F10 · F11 → S1–S5 → E → L.

## Design suggestions

Adopted: slot unlocks by level, trade-off legendaries (⚖), Character-screen totals,
legendary chase (below).
Rejected: pair resonance, picker hints, loadout presets, caps (for now).

### Legendary chase (maintainer-approved)

- **Bad-luck protection.** A saved counter (`passivePity`). Each passive drop that
  isn't legendary adds **+0.25** to the legendary roll weight (1 → 1.25 → 1.5 …); a
  legendary resets it. That averages ~23 passive drops per legendary instead of ~100.
  It is invisible, so drops still feel lucky. The bonus adds to the base legendary
  weight before the difficulty boost, applies to boss rolls too, and counts when the
  drop is rolled, not picked up (#900).
- **Attune (Arcanum).** A new Arcanum action: 1 epic passive scroll + 3 specials +
  coins (placeholder 150) → 1 random legendary from that epic's school, preferring
  ones not yet learned. It gives duplicate epics a use and lets the player aim at a
  school. Town only.
