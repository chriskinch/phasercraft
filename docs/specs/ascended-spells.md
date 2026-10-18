# Ascended-school spells — design doc

**Draft for maintainer edit. No code until approved.** Backlog item from
`docs/specs/ascension.md` ("Ascended-school spells, one per PR"). Builds on the school
gating there and the Abilities data model in `docs/specs/abilities-ui.md` (`SPELL_DEFS`,
`SPELL_ASPECTS`, `scaling`, `SPELL_RECIPES`).

## Purpose

One new spell per combo school (21 total). Each spell's `school` is its combo school, so
only characters that have that school can learn it: ascended classes whose pairing
produces it (`getAscendedSchools`, `src/config/classes.ts`). Everything below is a
**proposal** unless marked **maintainer-set**. The maintainer edits this doc before any
code is written.

## Conventions used below

- **Names** are class-agnostic. None reuses an existing spell name or contains a school
  word (base or combo: arcane, fire, light, frost, earth, dark, divine, holy, cryo, smite,
  nature, ki, flare, water, beam, lava, blood, ice, time, stone, undead, lightning,
  fortify, shadow, obsidian, poison, death).
- **Existing spells** go by their current display names: Radiant Strike (`Smite`), Fury
  (`Enrage`), Rupture (`BattleStomp`), Barrier (`ManaShield`), Volley (`Multishot`),
  Piercing Bolt (`AimedShot`). Code names appear in backticks only when a sentence refers
  to the class.
- **Maintainer-set** marks values the maintainer has decided (review of #682,
  2026-10-18). Everything else stays _proposed_.
- **Aspects / scaling** are marked _proposed — maintainer balance call_. `P` =
  `SPELL_LEVEL_POWER` (L1 ×1, L2 ×1.35, L3 ×1.8). Cost and cooldown never scale.
- **Synergies** are concrete interactions with existing spells, banes or other combo
  spells. Each names the state it reads (a bane, a boon, a root, a timer). Values are
  _proposed_. A synergy that needs engine work names its tech tag. All synergies are
  listed together in the [Synergy map](#synergy-map).
- **Recipes** are _proposed_: base components + one monster part + coins + one special
  (`SPECIAL_ITEMS`). Coins sit above the base-spell range (25–30) because these are
  post-L50 spells. The Soul Prism is never used, so it stays a respec currency.
- **Cost tier** names an existing spell with a similar `SpellCost` (rage/mana/energy).
  Exact costs are set in each spell's PR.
- **Tech tags** (`T0`–`T12`) refer to [New tech](#new-tech).

## Coverage

Pure paths (same class twice) only get their own class's schools paired, so `divine`,
`ki` and `death` each belong to one ascended class.

| Combo school | Base schools    | Ascended classes                                                          | Resources          | Proposed spell |
| ------------ | --------------- | ------------------------------------------------------------------------- | ------------------ | -------------- |
| divine       | light + light   | Priest                                                                    | Mana               | Second Dawn    |
| holy         | light + fire    | Paladin, Priest, Elementalist                                             | Rage, Mana         | Absolution     |
| cryo         | light + frost   | Elementalist, Monk                                                        | Mana, Energy       | Rime Aegis     |
| smite        | light + arcane  | Paladin, Elementalist, Druid                                              | Rage, Mana         | Verdict        |
| nature       | light + earth   | Elementalist, Druid                                                       | Mana               | Entangle       |
| ki           | light + dark    | Monk                                                                      | Energy             | Harmony        |
| flare        | fire + fire     | Knight, Paladin, Enchanter, Priest, Elementalist, Wizard                  | Rage, Mana         | Immolate       |
| water        | fire + frost    | Enchanter, Death Knight, Elementalist, Monk, Wizard, Warlock              | Rage, Mana, Energy | Undertow       |
| beam         | fire + arcane   | Knight, Paladin, Enchanter, Warden, Elementalist, Druid, Wizard, Conjurer | Rage, Mana, Energy | Searing Ray    |
| lava         | fire + earth    | Enchanter, Warden, Elementalist, Druid, Wizard, Conjurer                  | Mana, Energy       | Eruption       |
| blood        | fire + dark     | Death Knight, Monk, Warlock                                               | Rage, Mana, Energy | Sanguine Pact  |
| ice          | frost + frost   | Wizard, Warlock, Necromancer                                              | Mana               | Shatter        |
| time         | frost + arcane  | Enchanter, Death Knight, Wizard, Warlock, Conjurer, Assassin              | Rage, Mana, Energy | Rewind         |
| stone        | frost + earth   | Wizard, Warlock, Conjurer, Assassin                                       | Mana, Energy       | Petrify        |
| undead       | frost + dark    | Warlock, Necromancer                                                      | Mana               | Raise Thrall   |
| lightning    | arcane + arcane | Knight, Enchanter, Warden, Wizard, Conjurer, Hunter                       | Rage, Mana, Energy | Forked Bolt    |
| fortify      | arcane + earth  | Enchanter, Warden, Wizard, Conjurer, Hunter                               | Mana, Energy       | Granite Sigil  |
| shadow       | arcane + dark   | Death Knight, Warlock, Assassin                                           | Rage, Mana, Energy | Veilstep       |
| obsidian     | earth + earth   | Wizard, Conjurer, Hunter                                                  | Mana, Energy       | Glass Spire    |
| poison       | earth + dark    | Warlock, Assassin                                                         | Mana, Energy       | Miasma         |
| death        | dark + dark     | Necromancer                                                               | Mana               | Doom           |

Resources come from `ASCENDED_CLASS_DEFS`. Rage starts at 0 and builds on hits taken and
dealt (`Rage.ts`), so a Rage class can't open a fight with an expensive spell.

## Spells

### 1. Second Dawn — divine (light + light)

- **Fantasy:** The light refuses to let you fall.
- **Mechanic:** `self`. Boon for a set duration: the next hit that would kill you instead
  leaves you at 1 HP and heals you for a share of max health. Consumed on trigger. No damage.
- **Synergies:** when it triggers, Heal's cooldown resets so you can recover at once
  (T11).
- **Resource fit:** Priest only (Mana). Long cooldown (Invocation tier, 60 s), Heal-tier cost.
- **Aspects:** `duration`, `heal_pct`. Scaling: `duration: P`, `heal_pct: P` (_proposed —
  maintainer balance call_).
- **Recipe (proposed):** cloth 10, ichor 6, fairy-dust 2 · 80 coins · troll-heart.
- **Engine reuse:** `Boon` (Retaliation-style boon on `player.boons`), `Heal`'s healing path.
- **New tech:** T5 lethal-damage intercept on player `Health`.

### 2. Absolution — holy (light + fire)

- **Fantasy:** Sacred flame burns away every affliction.
- **Mechanic:** `self`, instant. Clears every player bane (poison, burn, slow, weaken),
  heals you, and deals fire damage to enemies within a short radius. No bane applied.
- **Synergies:** the heal grows by +25% for each bane it clears (reads the `PlayerBanes`
  count before clearing). It also clears Granite Sigil's self-slow while keeping the
  defence boon (see Granite Sigil).
- **Resource fit:** Paladin (Rage), Priest and Elementalist (Mana). Heal-to-Consecration
  cost tier. Medium cooldown (~15 s), so it answers banes rather than replacing Heal.
- **Aspects:** `power` (heal + damage). Scaling: `power: P` (_proposed — maintainer
  balance call_).
- **Recipe (proposed):** cloth 8, scrap 6, devil-tail 2 · 60 coins · ember-core.
- **Engine reuse:** `PlayerBanes` (#624), `Heal` healing, the Rupture radius scan with its
  pack cap.
- **New tech:** small: a `PlayerBanes.clearAll()` that releases every timer. Idempotent,
  per the lifecycle rules.

### 3. Rime Aegis — cryo (light + frost)

- **Fantasy:** A ward of holy frost that chills anyone who strikes it.
- **Mechanic:** `self`. Damage-absorbing shield. While it holds, any enemy that hits you
  gets the slow bane. Ends on depletion or after its duration.
- **Synergies:** the attackers it slows are set up for Shatter's bonus. When cast while
  Barrier is up, the remaining Barrier absorb carries into Rime Aegis instead of being
  lost (reads `player.shield`).
- **Resource fit:** Elementalist (Mana), Monk (Energy). Barrier cost tier.
- **Aspects:** `power` (absorb), `duration`, `slow`. Scaling: `power: P`,
  `slow: {1: 1, 2: 1.15, 3: 1.3}` (_proposed — maintainer balance call_).
- **Recipe (proposed):** cloth 8, ichor 5, ice-shuriken 2 · 60 coins · frost-shard.
- **Engine reuse:** Barrier (`ManaShield`: player `shield` + `shield:depleted`),
  Retaliation's enemy-attack hook for the attacker, Frostbolt's slow modifier on enemy
  `Banes`.
- **New tech:** none.

### 4. Verdict — smite (light + arcane)

- **Fantasy:** A hammer of judgement falls on one foe.
- **Mechanic:** `enemy`, ranged. Short wind-up (`castTime`), then heavy damage and a brief
  stun. No self-heal and no projectile, which separates it from Radiant Strike.
- **Synergies:** +30% damage against a weakened target (Enfeeble or a weaken bane; reads
  enemy `Banes`). Its stun sets up Shatter.
- **Resource fit:** Paladin (Rage), Elementalist and Druid (Mana). Piercing Bolt cost tier.
- **Aspects:** `power`, `duration` (stun). Scaling: `power: P` (_proposed — maintainer
  balance call_).
- **Recipe (proposed):** scrap 10, cloth 4, rune-shard 2 · 60 coins · void-pearl.
- **Engine reuse:** `CastingController` wind-up (Piercing Bolt/Heal), Charge's stun bane
  (`stun = true` on enemy `Banes`), `setValue()`.
- **New tech:** none.

### 5. Entangle — nature (light + earth)

- **Fantasy:** Roots burst from the ground and hold a pack in place, and the growth
  mends you.
- **Mechanic:** `ground`, with `aoeRadius`. Roots up to `cap` enemies in the radius for a
  duration and heals you a little per enemy rooted. Light damage.
- **Synergies:** rooted enemies can't walk out of Eruption's telegraph, and Eruption deals
  +25% to them. Requires the root to be readable state (T3).
- **Resource fit:** Elementalist, Druid (Mana). Snare Trap–Faith cost tier.
- **Aspects:** `duration`, `power` (heal per root). Scaling: `duration: P`, `power: P`
  (_proposed — maintainer balance call_).
- **Recipe (proposed):** cloth 8, bone 4, mycelium-heart 2 · 60 coins · troll-heart.
- **Engine reuse:** Snare Trap's root (zero max velocity + paused anims), the Rupture pack
  scan and cap, the target reticle's `aoeRadius`, `Heal`.
- **New tech:** T3, small: extract Snare Trap's ad-hoc root into a shared enemy-root
  helper with a queryable `rooted` state.

### 6. Harmony — ki (light + dark)

- **Fantasy:** Balance light and shadow: every blow you land restores you.
- **Mechanic:** `self`. Lifesteal boon: for a duration, a share of all damage you deal
  heals you. Unlike Siphon Soul it needs no channel and isn't tied to one target.
- **Synergies:** DoT ticks you caused also lifesteal: burn from Immolate and poison from
  Miasma (T1 + T4).
- **Resource fit:** Monk only (Energy). Focus cost tier.
- **Aspects:** `duration`, `lifesteal`. Scaling: `lifesteal: P` (_proposed — maintainer
  balance call_).
- **Recipe (proposed):** cloth 8, bone 6, bandit-sash 2 · 70 coins · void-pearl.
- **Engine reuse:** `Boon` on `player.boons`, Focus's duration pattern.
- **New tech:** T4 outgoing-damage hook. `player:attack` fires only for weapon swings, and
  spells call `health.adjustValue` on enemies directly, so the player has no "damage
  dealt" event yet.

### 7. Immolate — flare (fire + fire)

- **Fantasy:** Set one enemy ablaze and let it burn.
- **Mechanic:** `enemy`, ranged, instant. Small hit plus a strong `burn` DoT on the enemy.
  Optional (maintainer call): if the target dies while burning, the burn jumps to the
  nearest enemy once.
- **Synergies:** a Fireball that hits a burning target consumes the burn and deals its
  remaining damage at once (reads the burn bane, T1). Searing Ray refreshes the burn.
- **Resource fit:** Knight, Paladin (Rage); Enchanter, Priest, Elementalist, Wizard (Mana).
  Fireball cost tier.
- **Aspects:** `power` (initial hit), `duration`, `burnPerTick`. Scaling:
  `burnPerTick: P`, `duration: {1: 1, 2: 1.2, 3: 1.4}` (_proposed — maintainer balance
  call_).
- **Recipe (proposed):** cloth 6, ichor 6, devil-tail 2 · 60 coins · ember-core.
- **Engine reuse:** `BANE_DEFS.burn` shape (`baneDefs.ts`), Fireball's targeting,
  `setValue()`.
- **New tech:** T1 enemy DoT ticks. Enemy `Banes` has stat modifiers and stun but no tick
  timers. Port `PlayerBanes`' tick logic.

### 8. Undertow — water (fire + frost)

- **Fantasy:** A scalding tide drags enemies together.
- **Mechanic:** `ground`, with `aoeRadius`. Pulls every enemy in the radius toward the
  centre over ~0.4 s, deals light damage and applies `slow`. Pure setup for AoE spells.
- **Synergies:** it gathers a pack for Eruption, Whirlwind and Rupture. Its slow sets up
  Shatter and Forked Bolt. On burning enemies, it quenches the burn into a small steam
  burst that deals the burn's remaining damage around the target (reads the burn bane,
  T1).
- **Resource fit:** Death Knight (Rage); Enchanter, Elementalist, Wizard, Warlock (Mana);
  Monk (Energy). Volley cost tier.
- **Aspects:** `power`, `duration` (slow), `radius`. Scaling: `duration: P`,
  `radius: {1: 1, 2: 1.15, 3: 1.3}` (_proposed — maintainer balance call_).
- **Recipe (proposed):** cloth 8, ichor 6, gel-core 2 · 70 coins · frost-shard.
- **Engine reuse:** the target reticle, the Rupture radius scan, Frostbolt's slow,
  Charge's tween-driven movement (applied to enemies instead of the player).
- **New tech:** T7 enemy displacement: tween enemies without fighting their
  `accelerateToObject` AI or Arcade collisions.

### 9. Searing Ray — beam (fire + arcane)

- **Fantasy:** A channelled lance of arcane fire cuts through a line of foes.
- **Mechanic:** `enemy` (aim direction), channelled. Every tick, damages all enemies on a
  line from you toward the target, up to a max length. Moving or getting hit breaks it.
- **Synergies:** refreshes the duration of the burn on any burning enemy it touches
  (Immolate, T1). Focus or Invocation active when the channel starts: +1 s channel.
- **Resource fit:** the widest school (8 classes): Knight, Paladin (Rage); Enchanter,
  Elementalist, Druid, Wizard, Conjurer (Mana); Warden (Energy). Siphon Soul cost tier.
- **Aspects:** `power` (per tick), `duration`. Scaling: `power: P` (_proposed — maintainer
  balance call_).
- **Recipe (proposed):** cloth 8, scrap 6, rune-shard 2 · 80 coins · ember-core.
- **Engine reuse:** Siphon Soul's channel (`channelDuration`, root, break on move/hit),
  `CastingController`.
- **New tech:** T8 line hit-test plus a stretched beam visual.

### 10. Eruption — lava (fire + earth)

- **Fantasy:** The ground splits and molten rock bursts up.
- **Mechanic:** `ground`, with `aoeRadius`. Telegraphed ring for ~1 s, then one big burst
  of damage to every enemy in the radius (with a pack cap). Enemies can walk out.
- **Synergies:** +25% against rooted (Entangle, Snare Trap; T3) or stunned (Verdict,
  Rupture, Charge, Petrify) enemies. Undertow pulls enemies into the ring.
- **Resource fit:** Enchanter, Elementalist, Druid, Wizard, Conjurer (Mana); Warden
  (Energy). Consecration cost tier.
- **Aspects:** `power`. Scaling: `power: P` (_proposed — maintainer balance call_).
- **Recipe (proposed):** scrap 10, bone 6, dino-scale 2 · 70 coins · ember-core.
- **Engine reuse:** the target reticle's `aoeRadius`, a `scene.time` delayed call, the
  Rupture scan and pack cap at a point, the shared aura ring texture for the telegraph.
- **New tech:** none (T3 only for the root half of the synergy).

### 11. Sanguine Pact — blood (fire + dark)

- **Fantasy:** Pay in blood for a surge of power.
- **Mechanic:** `self`. Costs a share of _current_ health and never kills you (the Blood
  Furnace rule), plus little or no resource. Grants a boon to `attack_power` and
  `magic_power` for a duration. Blood Furnace turns health into mana; this turns health
  into damage.
- **Synergies:** while the pact holds, Siphon Soul heals twice as much (reads
  `player.boons`). Fury's health regen also counts double toward repaying the blood.
- **Resource fit:** Death Knight (Rage), Warlock (Mana), Monk (Energy). Near-zero cost
  helps Rage open a fight.
- **Aspects:** `duration`, `attack_power`, `magic_power`, `hp_cost`. Scaling:
  `attack_power: P`, `magic_power: P` (_proposed — maintainer balance call_).
- **Recipe (proposed):** bone 8, ichor 6, devil-tail 2 · 60 coins · ember-core.
- **Engine reuse:** Blood Furnace's non-lethal health payment, Power Infusion's stat boon.
- **New tech:** none.

### 12. Shatter — ice (frost + frost)

- **Fantasy:** Strike a chilled foe and it splinters.
- **Mechanic:** `enemy`, homing ice projectile. Moderate damage, multiplied when the
  target is slowed or stunned. Consumes that slow. A finisher.
- **Synergies:** pays off any slow (Frostbolt, Undertow, Rime Aegis) or stun (Verdict,
  Rupture, Charge). Against a petrified target it deals its maximum bonus and ends the
  Petrify (reads enemy `Banes.contains()` / `stunned`).
- **Resource fit:** Wizard, Warlock, Necromancer (Mana). Frostbolt–Fireball cost tier.
- **Aspects:** `power`, `shatter_bonus`. Scaling: `power: P` (_proposed — maintainer
  balance call_).
- **Recipe (proposed):** cloth 6, ichor 4, ice-shuriken 2 · 60 coins · frost-shard.
- **Engine reuse:** Frostbolt's projectile, enemy `Banes.contains()` / `stunned`,
  `setValue()`.
- **New tech:** none.

### 13. Rewind — time (frost + arcane)

- **Fantasy:** Step back a few seconds, before the wounds landed.
- **Mechanic:** `self`, instant. Sets your health (and optionally your position, a
  maintainer call) back to what it was ~3 s ago. Never lowers health.
- **Synergies:** also removes any player bane applied inside the rewind window. The
  applied time is derived from `ActiveBane.expiresAt − durationMs`.
- **Resource fit:** Death Knight (Rage); Enchanter, Wizard, Warlock, Conjurer (Mana);
  Assassin (Energy). Heal cost tier, long cooldown (~30 s).
- **Aspects:** `window` (seconds rewound). Scaling: `window: {1: 1, 2: 1.33, 3: 1.67}`
  (_proposed — maintainer balance call_).
- **Recipe (proposed):** cloth 8, ichor 6, rune-shard 2 · 80 coins · void-pearl.
- **Engine reuse:** player `Health.adjustValue` ("heal"), `PlayerBanes`.
- **New tech:** T6 player state history: a pause-aware ring buffer of health (and
  position) sampled on `scene.time`, cleaned up per the lifecycle rules.

### 14. Petrify — stone (frost + earth)

- **Fantasy:** Turn a foe to stone, frozen until struck.
- **Mechanic:** `enemy`, ranged. No damage. A long stun (~4 s) that breaks early the first
  time the target takes damage. Pure crowd control: unlike Verdict it stuns for longer,
  deals no damage and breaks on hit.
- **Synergies:** Shatter ends it for Shatter's maximum bonus. Eruption counts it as
  stunned (+25%).
- **Resource fit:** Wizard, Warlock, Conjurer (Mana); Assassin (Energy). Enfeeble cost tier.
- **Aspects:** `duration`. Scaling: `duration: P` (_proposed — maintainer balance call_).
- **Recipe (proposed):** scrap 8, bone 6, troll-hide 2 · 60 coins · frost-shard.
- **Engine reuse:** Charge's stun bane, Enfeeble's targeting, enemy tint (Frostbolt).
- **New tech:** small: break-on-damage, an enemy `Health` change listener that removes the
  bane (released in `cleanup()`).

### 15. Raise Thrall — undead (frost + dark)

- **Fantasy:** Raise a frost-bound skeleton to fight for you.
- **Mechanic:** `none` (summons at your side). One long-lived allied minion that attacks
  the nearest enemy. Built on the shared [minion system](#minion-system), the same one
  Raise Undead uses. **Maintainer-set:** 120 s duration, 1 s cooldown, cap 1.
- **Synergies:** the thrall's hits apply `slow` (frost), setting up Shatter. Corpses left
  by Doom kills can be raised by Raise Undead into the same minion pool (cap counted per
  spell).
- **Resource fit:** Warlock, Necromancer (Mana). Power Infusion cost tier.
- **Aspects:** `power` (thrall damage), `health` (thrall health). Duration is
  maintainer-set and does not scale. Scaling: `power: P`, `health: P` (_proposed —
  maintainer balance call_).
- **Recipe (proposed):** bone 12, ichor 4, grave-dust 3 · 90 coins · void-pearl.
- **Engine reuse:** the shared `Minion` entity (#81), the enemy-side `summon` ability's
  cap bookkeeping, `scene.time` lifespan.
- **New tech:** T10, the shared minion system (below).

### 16. Forked Bolt — lightning (arcane + arcane)

- **Fantasy:** A crackling bolt leaps from foe to foe.
- **Mechanic:** `enemy`, instant. Hits the target, then hops to the nearest not-yet-hit
  enemy within a hop range, up to `jumps` times. Each hop deals less damage. Volley fires
  at several enemies at once from you; this chains between them.
- **Synergies:** conducts through slowed enemies: a hop to or from a slowed enemy
  (Frostbolt, Undertow, Rime Aegis) loses no damage. Undertow's tight pack keeps every hop
  in range.
- **Resource fit:** Knight (Rage); Enchanter, Wizard, Conjurer (Mana); Warden, Hunter
  (Energy). Fireball–Volley cost tier.
- **Aspects:** `power`, `jumps`. Scaling: `power: P`, `jumps: {1: 1, 2: 1, 3: 1.5}` (e.g.
  2 → 3 hops at L3) (_proposed — maintainer balance call_).
- **Recipe (proposed):** cloth 6, scrap 6, rune-shard 2 · 70 coins · void-pearl.
- **Engine reuse:** Volley's nearest-enemy scan (`vector.range`), `setValue()`, combat
  text.
- **New tech:** small: hop targeting from each hit enemy's position, plus a short
  segment visual between hops.

### 17. Granite Sigil — fortify (arcane + earth)

Renamed from Bulwark (maintainer: the name didn't fit the classes). Alternative name:
**Runic Bedrock**.

- **Fantasy:** A glowing rune sinks into your skin and turns it to living rock.
- **Mechanic:** `self`. Defensive boon: large `defence` (and optionally `health_max`)
  increase for a duration. **No self-root.** While it lasts you carry a minor self-slow
  (proposed −15% move speed), the price of stone skin. The defensive counterpart to Power
  Infusion. Unlike Retaliation it reflects nothing.
- **Synergies:** while the sigil holds, Earth Shield gets +2 charges (reads
  `player.boons`). The self-slow is modelled as a removable slow, so a slow-removing
  ability (Absolution today, any future cleanse) lifts it and keeps the defence.
- **Resource fit:** Enchanter, Wizard, Conjurer (Mana); Warden, Hunter (Energy). Focus
  cost tier.
- **Aspects:** `duration`, `defence`, `health_max`, `self_slow` (not scaled). Scaling:
  `defence: P`, `duration: {1: 1, 2: 1.25, 3: 1.5}` (_proposed — maintainer balance
  call_).
- **Recipe (proposed):** scrap 10, bone 6, troll-hide 2 · 60 coins · troll-heart.
- **Engine reuse:** `Boon`, the Power Infusion/Focus stat-boon pattern
  (`STAT_NAMES.DEFENCE`), the `slow` entry in `BANE_DEFS` for the self-slow (on
  `PlayerBanes`, so a cleanse removes it).
- **New tech:** none.

### 18. Veilstep — shadow (arcane + dark)

- **Fantasy:** Vanish and reappear behind your foe, blade ready.
- **Mechanic:** `enemy`, `castRange`. Instant teleport to a point behind the target (no
  dash, so it can't be interrupted). The next damaging hit within ~3 s is empowered.
  **Maintainer-set:** the empowered strike is a guaranteed crit **and** deals +15% damage.
  Charge is a visible rush with a stun; this is a blink with an empowered strike.
- **Synergies:** an empowered strike on a Doomed target cuts Doom's remaining delay to
  1 s (reads the Doom bane's timer).
- **Resource fit:** Death Knight (Rage), Warlock (Mana), Assassin (Energy). Charge cost
  tier.
- **Aspects:** `duration` (empower window), `castRange` (not scaled). The +15% and the
  crit are maintainer-set and do not scale. Scaling: `duration: P` (_proposed —
  maintainer balance call_).
- **Recipe (proposed):** cloth 8, bone 4, bandit-sash 2 · 60 coins · void-pearl.
- **Engine reuse:** Charge's enemy targeting and min-range gate, `player.setPosition`, a
  short boon (Focus/Fury pattern) carrying the crit and damage modifiers.
- **New tech:** none for weapon hits: consuming the empower on the first hit can reuse
  `player:attack`. Covering spell hits needs T4 (otherwise the empower stays a timed
  window).

### 19. Glass Spire — obsidian (earth + earth)

- **Fantasy:** Raise a spire of volcanic glass that fires shards at nearby enemies.
- **Mechanic:** `ground`. Places a stationary turret for a lifespan. Every ~1 s it fires a
  homing shard at the nearest enemy in range. One spire at a time.
- **Synergies:** casting Volley while a spire stands also fires a volley from the spire
  (T12). Shards deal +20% to rooted enemies (Snare Trap, Entangle; T3).
- **Resource fit:** Wizard, Conjurer (Mana); Hunter (Energy). Earth Shield cost tier.
- **Aspects:** `power` (per shard), `lifespan`. Scaling: `power: P`,
  `lifespan: {1: 1, 2: 1.25, 3: 1.5}` (_proposed — maintainer balance call_).
- **Recipe (proposed):** scrap 10, bone 6, dino-scale 3 · 80 coins · troll-heart.
- **Engine reuse:** Snare Trap's ground placement and `Trap` lifespan object, `Projectile`
  (homing), Volley's nearest-enemy scan.
- **New tech:** T9 player-owned turret: an entity with its own repeating `scene.time`
  timer, targeting, and `cleanup()` on destroy and `SHUTDOWN`.

### 20. Miasma — poison (earth + dark)

- **Fantasy:** A lingering cloud of rot that sickens all who pass through.
- **Mechanic:** `ground`, with `aoeRadius`. A cloud that lasts ~6 s. Enemies inside get the
  `poison` bane, refreshed while they stay. No direct hit. Eruption is one burst; this is
  area denial over time.
- **Synergies:** Siphon Soul drains +30% from a poisoned target. Enfeeble on a poisoned
  target also extends the poison by its own duration (reads the poison bane, T1).
- **Resource fit:** Warlock (Mana), Assassin (Energy). Consecration cost tier.
- **Aspects:** `lifespan`, `poisonPerTick`, `duration` (bane). Scaling:
  `poisonPerTick: P`, `lifespan: {1: 1, 2: 1.2, 3: 1.4}` (_proposed — maintainer balance
  call_).
- **Recipe (proposed):** bone 8, ichor 6, bog-eye 2 · 70 coins · void-pearl.
- **Engine reuse:** `AreaEffect` (overlap + throttle + lifespan), `BANE_DEFS.poison` shape.
- **New tech:** T1 enemy DoT ticks. T2 placeable `AreaEffect`: it hard-codes the
  `consecration` texture and always overlaps the player too.

### 21. Doom — death (dark + dark)

- **Fantasy:** Mark a foe for death. When the mark comes due, it pays.
- **Mechanic:** `enemy`, ranged. A visible mark (bane) that expires after **6 s**.
    - **Non-boss targets (proposed):** one heavy hit on expiry. If the target dies before
      then, you get back half the cost (maintainer call: or the cooldown resets).
    - **Bosses (maintainer-set):** on expiry, a flat damage hit that scales with
      `magic_power` and can crit. The crit roll uses the character's **base** crit chance
      only (`base_stats.critical_chance`), ignoring gear and boon bonuses.
- **Synergies:** a Doomed enemy that dies leaves a corpse Raise Undead can raise (#82
  corpse window). Veilstep's empowered strike cuts the remaining delay to 1 s.
- **Resource fit:** Necromancer only (Mana). Siphon Soul cost tier.
- **Aspects:** `power`. The 6 s delay is maintainer-set and does not scale. Scaling:
  `power: P` (_proposed — maintainer balance call_).
- **Recipe (proposed):** bone 10, ichor 6, grave-dust 3 · 80 coins · void-pearl.
- **Engine reuse:** an enemy `Banes` entry with a timed expiry (Enfeeble), BaneIndicator
  for the mark, `setValue()`.
- **New tech:** small: an on-target-death check (refund via the player resource),
  released in `cleanup()`. Also small: a boss check (`Miniboss` and boss scenes) and a
  crit roll against `base_stats` instead of `stats` (`Player.isCritical()` reads live
  stats).

## Synergy map

Values are _proposed_ unless the spell section marks them maintainer-set.

| Spell         | Interacts with                                            | Effect                                                 | State read                   | Tech   |
| ------------- | --------------------------------------------------------- | ------------------------------------------------------ | ---------------------------- | ------ |
| Second Dawn   | Heal                                                      | Trigger resets Heal's cooldown                         | Second Dawn trigger          | T11    |
| Absolution    | poison / burn / slow / weaken                             | +25% heal per bane cleared                             | `PlayerBanes` count          | —      |
| Absolution    | Granite Sigil                                             | Clears the sigil's self-slow, keeps the defence        | player slow bane             | —      |
| Rime Aegis    | Shatter                                                   | Slowed attackers take Shatter's bonus                  | enemy slow bane              | —      |
| Rime Aegis    | Barrier                                                   | Remaining Barrier absorb carries over                  | `player.shield`              | —      |
| Verdict       | Enfeeble / weaken                                         | +30% damage to a weakened target                       | enemy `Banes`                | —      |
| Verdict       | Shatter                                                   | Stun sets up Shatter's bonus                           | `Banes.stunned`              | —      |
| Entangle      | Eruption                                                  | Rooted enemies can't escape; +25% Eruption damage      | enemy root state             | T3     |
| Harmony       | Immolate, Miasma                                          | DoT ticks also lifesteal                               | DoT tick source              | T1, T4 |
| Immolate      | Fireball                                                  | Fireball consumes burn and deals the remainder at once | enemy burn bane              | T1     |
| Immolate      | Searing Ray                                               | Ray refreshes burn duration                            | enemy burn bane              | T1     |
| Undertow      | Eruption, Whirlwind, Rupture                              | Gathers the pack into the AoE                          | enemy positions              | T7     |
| Undertow      | Shatter, Forked Bolt                                      | Its slow feeds both                                    | enemy slow bane              | —      |
| Undertow      | burn (Immolate)                                           | Quenches burn into a steam burst                       | enemy burn bane              | T1     |
| Searing Ray   | Focus, Invocation                                         | +1 s channel when either is active                     | `player.boons`               | —      |
| Eruption      | Entangle, Snare Trap, Verdict, Rupture, Charge, Petrify   | +25% to rooted or stunned enemies                      | root state / `Banes.stunned` | T3     |
| Sanguine Pact | Siphon Soul                                               | Double Siphon Soul healing while active                | `player.boons`               | —      |
| Sanguine Pact | Fury                                                      | Fury's health regen counts double                      | `player.boons`               | —      |
| Shatter       | Frostbolt, Undertow, Rime Aegis, Verdict, Rupture, Charge | Bonus vs slowed or stunned; consumes the slow          | enemy slow bane / `stunned`  | —      |
| Shatter       | Petrify                                                   | Max bonus; ends the Petrify                            | Petrify bane                 | —      |
| Rewind        | any player bane                                           | Removes banes applied inside the window                | `ActiveBane` times           | T6     |
| Raise Thrall  | Shatter                                                   | Thrall hits apply slow                                 | enemy slow bane              | T10    |
| Forked Bolt   | slowed enemies                                            | No damage falloff on hops through slowed enemies       | enemy slow bane              | —      |
| Granite Sigil | Earth Shield                                              | +2 Earth Shield charges while active                   | `player.boons`               | —      |
| Granite Sigil | slow-removing abilities (Absolution, future cleanses)     | Self-slow can be removed, defence stays                | player slow bane             | —      |
| Veilstep      | Doom                                                      | Empowered strike cuts Doom's delay to 1 s              | Doom bane timer              | —      |
| Glass Spire   | Volley                                                    | Spire fires its own volley when you cast Volley        | player cast event            | T12    |
| Glass Spire   | Snare Trap, Entangle                                      | +20% shard damage to rooted enemies                    | enemy root state             | T3     |
| Miasma        | Siphon Soul                                               | +30% drain from poisoned targets                       | enemy poison bane            | T1     |
| Miasma        | Enfeeble                                                  | Enfeeble extends the poison                            | enemy poison bane            | T1     |
| Doom          | Raise Undead                                              | Doom kills leave a raisable corpse                     | `enemy:dead` + corpse window | T10    |

## Minion system

Raise Thrall and **Raise Undead** share one minion system. Raise Undead is planned as
issue **#82 "Ability: Raise Corpse"** (open; the Occultist's corpse summon). #82 is
blocked by **#81 "Ranger pet"**, which defines the shared `Minion` entity that #82, #83
(Kill Command) and #138 (Command Beast) all build on. Raise Thrall becomes one more
consumer of #81.

**Summon parameters (per spell):**

| Spell        | Duration | Cooldown | Cap | Source                                           | Set by     |
| ------------ | -------- | -------- | --- | ------------------------------------------------ | ---------- |
| Raise Undead | 20 s     | 1 s      | 5   | a fresh corpse (#82's 10 s `decompose()` window) | maintainer |
| Raise Thrall | 120 s    | 1 s      | 1   | none: spawns at your side                        | maintainer |

**Shared behaviour:**

- **Summon:** the spell spawns a `Minion` (#81) allied to the player, with the spell's
  duration as its lifespan. Each spell keeps its own cap, counted against its own live
  minions. Dead or expired minions free their slot, as in the enemy `summon` ability
  (`src/entities/Enemy/abilities/summon.ts`).
- **Cooldown:** the normal `Spell` cooldown (1 s for both). With a short cooldown, the cap
  and the corpse requirement do the gating.
- **Despawn on expiry:** a lifespan `scene.time` timer kills the minion (crumble
  animation) when its duration ends. The minion also despawns on its own death, at the
  end of the run, and on scene `SHUTDOWN`.
- **AI (from #81):** follow and leash to the player. Attack the player's selected enemy
  if there is one, else the nearest in `active_enemies` (reusing `targetVector`). The
  attack loop mirrors `Enemy`'s. Minions have their own health and can be attacked by
  enemies (#81 recommends yes, pending maintainer confirmation).
- **Tie to existing code:**
    - **Enemy side:** `BiomeScene.spawnMinion` / `minionHost` and the `summon`/`split`
      abilities already spawn hostile `Enemy` minions with cap bookkeeping. The player
      side reuses that bookkeeping pattern but spawns `Minion`, not `Enemy`, into a new
      allied group parallel to `enemies` / `active_enemies`. Enemy AI and player AoE use
      that group to tell friend from foe.
    - **Raise Undead:** builds the minion from the corpse's species (stats scaled down) and
      consumes the corpse, per #82.
    - **Raise Thrall:** uses one fixed skeleton config with frost-tinted hits that apply
      `slow`.
- **Lifecycle:** each `Minion` has an idempotent `cleanup()` (lifespan timer, colliders,
  listeners) wired to `DESTROY` and propagated from `Player.cleanup()` / the scene's
  `shutdown()`. Each spell keeps only a `Set` of its live minions, cleared in its own
  `cleanup()`.

## Identity check

| Role               | Existing spells                                                       | New (distinct by)                                                                                                    |
| ------------------ | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Single-target nuke | Fireball, Frostbolt, Piercing Bolt, Radiant Strike                    | Verdict (wind-up + stun), Shatter (bonus vs slowed/stunned), Doom (delayed, refund on kill)                          |
| DoT / bane         | Frostbolt (slow), Enfeeble (weaken)                                   | Immolate (burn), Miasma (poison zone)                                                                                |
| AoE                | Whirlwind, Rupture, Volley, Consecration                              | Eruption (delayed ground burst), Forked Bolt (chain), Searing Ray (line channel), Undertow (pull)                    |
| Control            | Charge (stun), Rupture (stun), Snare Trap (root)                      | Entangle (ground multi-root + heal), Petrify (long stun, breaks on hit)                                              |
| Defence            | Barrier, Earth Shield, Retaliation                                    | Rime Aegis (shield + chill attackers), Granite Sigil (defence boon), Second Dawn (cheat death), Rewind (undo damage) |
| Self buff          | Fury, Focus, Power Infusion, Invocation                               | Sanguine Pact (health → power), Harmony (lifesteal)                                                                  |
| Heal / sustain     | Heal, Faith, Siphon Soul, Consecration, Blood Furnace, Radiant Strike | Absolution (cleanse)                                                                                                 |
| Mobility           | Charge                                                                | Veilstep (blink + empowered strike)                                                                                  |
| Pets / turrets     | — (Raise Undead planned, #82)                                         | Glass Spire (turret), Raise Thrall (long-lived minion)                                                               |

## New tech

| Tag | What                                                                                                                                                                                       | Needed by                                             | Size   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------- | ------ |
| T0  | Widen `SpellDef.school` from `SchoolType` to `AnySchool`. `canLearn` (`src/lib/classKits.ts`) already checks `playerSchools`. Decide the combo-scroll drop policy (`SCROLL_DROP_WEIGHTS`). | all 21                                                | small  |
| T1  | Enemy DoT ticks: port `PlayerBanes`' tick timers to enemy `Banes`                                                                                                                          | Immolate, Miasma; burn/poison synergies               | medium |
| T2  | Placeable `AreaEffect`: texture option, enemy-only overlap                                                                                                                                 | Miasma                                                | small  |
| T3  | Shared enemy-root helper with queryable `rooted` state (extracted from Snare Trap)                                                                                                         | Entangle; Eruption and Glass Spire root synergies     | small  |
| T4  | Player outgoing-damage hook (spells + weapon + DoT ticks)                                                                                                                                  | Harmony (Veilstep optional)                           | medium |
| T5  | Lethal-damage intercept on player `Health`                                                                                                                                                 | Second Dawn                                           | medium |
| T6  | Player state history (health/position ring buffer)                                                                                                                                         | Rewind                                                | medium |
| T7  | Enemy displacement (pull/knockback tween vs AI + physics)                                                                                                                                  | Undertow                                              | medium |
| T8  | Line hit-test + beam visual                                                                                                                                                                | Searing Ray                                           | large  |
| T9  | Player-owned turret entity                                                                                                                                                                 | Glass Spire                                           | large  |
| T10 | Shared minion system: the `Minion` entity (#81), allied group, per-spell cap, lifespan despawn ([Minion system](#minion-system))                                                           | Raise Thrall, Raise Undead (#82); Doom corpse synergy | large  |
| T11 | Cooldown reset on a named spell (cancel `setCooldown()`'s tween and re-enable)                                                                                                             | Second Dawn synergy; Doom option                      | small  |
| T12 | Player cast event (`CastingController` emits which spell was cast)                                                                                                                         | Glass Spire × Volley synergy                          | small  |

Also small and per-spell: `PlayerBanes.clearAll()` (Absolution), chain hops (Forked
Bolt), break-on-damage (Petrify), refund on target death and a base-crit roll (Doom).

Every spell PR also adds: a `SpellType` literal, `SPELL_DEFS` (with `scaling`),
`SPELL_ASPECTS`, `SPELL_RECIPES`, `SPELL_VALUES`, an `AssignSpell` entry, an icon frame,
the scroll glyph, and the `cleanup()` lifecycle tests the AGENTS.md conventions require.
A synergy whose partner spell isn't built yet lands in the later spell's PR.

## Build order

One PR per spell, after a **T0** PR (the combo-school plumbing, with no spell).
Cheapest first.

1. **Verdict**: wind-up + Charge's stun. No new tech.
2. **Shatter**: Frostbolt projectile + a bane check. No new tech.
3. **Granite Sigil**: a stat boon + self-slow. No new tech.
4. **Sanguine Pact**: Blood Furnace health cost + Power Infusion boon.
5. **Eruption**: delayed ground burst.
6. **Rime Aegis**: Barrier + Retaliation hook + slow.
7. **Veilstep**: Charge targeting + teleport + empower boon.
8. **Entangle**: T3 (small).
9. **Absolution**: `clearAll()` (small).
10. **Forked Bolt**: hop targeting (small).
11. **Petrify**: break-on-damage (small).
12. **Doom**: on-death refund, boss check, base-crit roll (small).
13. **Immolate**: **T1** (lands T1 for Miasma and the burn synergies).
14. **Miasma**: T1 + **T2**.
15. **Harmony**: **T4**.
16. **Rewind**: **T6**.
17. **Second Dawn**: **T5** + T11.
18. **Undertow**: **T7**.
19. **Searing Ray**: **T8** (large).
20. **Glass Spire**: **T9** + T12 (large).
21. **Raise Thrall**: **T10**. Lands after #81 (`Minion`) and alongside or after #82
    (Raise Undead), on the same system.

The first three cover 10 of 15 ascended classes (all but Knight, Death Knight, Priest,
Monk, Assassin). Sanguine Pact (4) adds Death Knight and Monk, Veilstep (7) adds
Assassin, Absolution (9) adds Priest, and Forked Bolt (10) adds Knight. Move Forked Bolt
up if Knight should not wait that long.

## Open questions

1. **Combo-scroll drops:** should combo scrolls drop for everyone (unreadable before
   ascending, so sell or recipe fodder), only for ascended characters, or only from
   minibosses and bosses?
2. **Arcanum access:** can a non-ascended character Trade or Craft combo-spell recipes, or
   are they hidden until the character has the school?
3. **Power tier:** should combo spells hit harder than base spells at the same level
   (post-L50 content), or match base spells and differ only in mechanics?
4. **Recipes:** are monster parts and 60–90 coins the right shape? Which special should
   each spell use?
5. **Single-class schools** (divine, ki, death): can Second Dawn, Harmony and Doom be
   signature-strong, since only Priest, Monk and Necromancer get them?
6. **Big-tech spells:** keep Glass Spire and Searing Ray (T8, T9), or swap in cheaper
   designs for obsidian and beam? (Raise Thrall is confirmed on the shared minion system.)
7. **Rage costs:** should spells for Rage classes (which start at 0 rage) be cheaper in
   rage, as with Fury and Retaliation?
8. **Enemy DoT numbers:** should Immolate and Miasma reuse the `BANE_DEFS` burn and poison
   values (tuned for the player) or define their own?
9. **Control vs bosses:** are bosses and minibosses immune to, or resistant to, Petrify,
   Entangle and Undertow? For Doom, does "boss" include minibosses, and what is the flat
   hit's base value?
10. **Options left in the spell sections:** does Immolate spread on kill? Does Rewind
    restore position? Does Doom (non-boss) refund half the cost or reset its cooldown?
11. **Minions:** does recasting Raise Thrall at cap 1 replace the thrall (fresh 120 s) or
    refuse? Which school does Raise Undead belong to (dark, per the Occultist kit)? Can
    enemies attack minions (#81)?
12. **Granite Sigil:** is −15% the right "minor" self-slow? Is Granite Sigil the right
    name, or Runic Bedrock?
13. **Synergy values:** the +25% / +30% / +20% bonuses and the +2 charges are
    placeholders. Should a synergy partner that isn't built yet ship in the later
    spell's PR (as proposed)?
14. **Icons:** reuse existing `atlas-icons` frames (several are already shared or
    mismatched) or commission new art for the 21?
15. **Names:** any to change before code? (All are placeholders, chosen to be
    class-agnostic and clash-free.)
