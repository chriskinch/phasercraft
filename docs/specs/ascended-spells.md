# Ascended-school spells — design doc

**Draft for maintainer edit. No code until approved.** Backlog item from
`docs/specs/ascension.md` ("Ascended-school spells, one per PR"). Builds on the school
gating there and the Abilities data model in `docs/specs/abilities-ui.md` (`SPELL_DEFS`,
`SPELL_ASPECTS`, `scaling`, `SPELL_RECIPES`).

## Purpose

One new spell per combo school (21 total). Each spell's `school` is its combo school, so
only characters that have that school can learn it: ascended classes whose pairing
produces it (`getAscendedSchools`, `src/config/classes.ts`). Every name, number, bane and
recipe below is a **proposal**. The maintainer edits this doc before any code is written.

## Conventions used below

- **Names** are class-agnostic. None reuses an existing spell name or contains a school
  word (base or combo: arcane, fire, light, frost, earth, dark, divine, holy, cryo, smite,
  nature, ki, flare, water, beam, lava, blood, ice, time, stone, undead, lightning,
  fortify, shadow, obsidian, poison, death). The **Smite** spell is being renamed to
  **Radiant Strike** in a parallel PR, so the `smite` school and the spell no longer clash.
  This doc uses the new name.
- **Aspects / scaling** are marked _proposed — maintainer balance call_. `P` =
  `SPELL_LEVEL_POWER` (L1 ×1, L2 ×1.35, L3 ×1.8). Cost and cooldown never scale.
- **Recipes** are _proposed_: base components + one monster part + coins + one special
  (`SPECIAL_ITEMS`). Coins sit above the base-spell range (25–30) because these are
  post-L50 spells. The Soul Prism is never used, so it stays a respec currency.
- **Cost tier** names an existing spell with a similar `SpellCost` (rage/mana/energy).
  Exact costs are set in each spell's PR.
- **Tech tags** (`T0`–`T10`) refer to [New tech](#new-tech).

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
| fortify      | arcane + earth  | Enchanter, Warden, Wizard, Conjurer, Hunter                               | Mana, Energy       | Bulwark        |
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
- **Resource fit:** Paladin (Rage), Priest and Elementalist (Mana). Heal-to-Consecration
  cost tier. Medium cooldown (~15 s), so it answers banes rather than replacing Heal.
- **Aspects:** `power` (heal + damage). Scaling: `power: P` (_proposed — maintainer
  balance call_).
- **Recipe (proposed):** cloth 8, scrap 6, devil-tail 2 · 60 coins · ember-core.
- **Engine reuse:** `PlayerBanes` (#624), `Heal` healing, the BattleStomp radius scan with
  its pack cap.
- **New tech:** small: a `PlayerBanes.clearAll()` that releases every timer. Idempotent,
  per the lifecycle rules.

### 3. Rime Aegis — cryo (light + frost)

- **Fantasy:** A ward of holy frost that chills anyone who strikes it.
- **Mechanic:** `self`. Damage-absorbing shield. While it holds, any enemy that hits you
  gets the slow bane. Ends on depletion or after its duration.
- **Resource fit:** Elementalist (Mana), Monk (Energy). ManaShield cost tier.
- **Aspects:** `power` (absorb), `duration`, `slow`. Scaling: `power: P`,
  `slow: {1: 1, 2: 1.15, 3: 1.3}` (_proposed — maintainer balance call_).
- **Recipe (proposed):** cloth 8, ichor 5, ice-shuriken 2 · 60 coins · frost-shard.
- **Engine reuse:** `ManaShield` (player `shield` + `shield:depleted`), Retaliation's
  enemy-attack hook for the attacker, Frostbolt's slow modifier on enemy `Banes`.
- **New tech:** none.

### 4. Verdict — smite (light + arcane)

- **Fantasy:** A hammer of judgement falls on one foe.
- **Mechanic:** `enemy`, ranged. Short wind-up (`castTime`), then heavy damage and a brief
  stun. No self-heal and no projectile, which separates it from Radiant Strike.
- **Resource fit:** Paladin (Rage), Elementalist and Druid (Mana). AimedShot cost tier.
- **Aspects:** `power`, `duration` (stun). Scaling: `power: P` (_proposed — maintainer
  balance call_).
- **Recipe (proposed):** scrap 10, cloth 4, rune-shard 2 · 60 coins · void-pearl.
- **Engine reuse:** `CastingController` wind-up (AimedShot/Heal), Charge's stun bane
  (`stun = true` on enemy `Banes`), `setValue()`.
- **New tech:** none.

### 5. Entangle — nature (light + earth)

- **Fantasy:** Roots burst from the ground and hold a pack in place, and the growth
  mends you.
- **Mechanic:** `ground`, with `aoeRadius`. Roots up to `cap` enemies in the radius for a
  duration and heals you a little per enemy rooted. Light damage.
- **Resource fit:** Elementalist, Druid (Mana). SnareTrap–Faith cost tier.
- **Aspects:** `duration`, `power` (heal per root). Scaling: `duration: P`, `power: P`
  (_proposed — maintainer balance call_).
- **Recipe (proposed):** cloth 8, bone 4, mycelium-heart 2 · 60 coins · troll-heart.
- **Engine reuse:** SnareTrap's root (zero max velocity + paused anims), the BattleStomp
  pack scan and cap, the target reticle's `aoeRadius`, `Heal`.
- **New tech:** T3, small: extract SnareTrap's ad-hoc root into a shared enemy-root helper
  so the two spells don't duplicate it.

### 6. Harmony — ki (light + dark)

- **Fantasy:** Balance light and shadow: every blow you land restores you.
- **Mechanic:** `self`. Lifesteal boon: for a duration, a share of all damage you deal
  heals you. Unlike Siphon Soul it needs no channel and isn't tied to one target.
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
- **Resource fit:** Death Knight (Rage); Enchanter, Elementalist, Wizard, Warlock (Mana);
  Monk (Energy). Multishot cost tier.
- **Aspects:** `power`, `duration` (slow), `radius`. Scaling: `duration: P`,
  `radius: {1: 1, 2: 1.15, 3: 1.3}` (_proposed — maintainer balance call_).
- **Recipe (proposed):** cloth 8, ichor 6, gel-core 2 · 70 coins · frost-shard.
- **Engine reuse:** the target reticle, the BattleStomp radius scan, Frostbolt's slow,
  Charge's tween-driven movement (applied to enemies instead of the player).
- **New tech:** T7 enemy displacement: tween enemies without fighting their
  `accelerateToObject` AI or Arcade collisions.

### 9. Searing Ray — beam (fire + arcane)

- **Fantasy:** A channelled lance of arcane fire cuts through a line of foes.
- **Mechanic:** `enemy` (aim direction), channelled. Every tick, damages all enemies on a
  line from you toward the target, up to a max length. Moving or getting hit breaks it.
- **Resource fit:** the widest school (8 classes): Knight, Paladin (Rage); Enchanter,
  Elementalist, Druid, Wizard, Conjurer (Mana); Warden (Energy). SiphonSoul cost tier.
- **Aspects:** `power` (per tick), `duration`. Scaling: `power: P` (_proposed — maintainer
  balance call_).
- **Recipe (proposed):** cloth 8, scrap 6, rune-shard 2 · 80 coins · ember-core.
- **Engine reuse:** SiphonSoul's channel (`channelDuration`, root, break on move/hit),
  `CastingController`.
- **New tech:** T8 line hit-test plus a stretched beam visual.

### 10. Eruption — lava (fire + earth)

- **Fantasy:** The ground splits and molten rock bursts up.
- **Mechanic:** `ground`, with `aoeRadius`. Telegraphed ring for ~1 s, then one big burst
  of damage to every enemy in the radius (with a pack cap). Enemies can walk out, which
  makes it a strong combo with Undertow and Entangle.
- **Resource fit:** Enchanter, Elementalist, Druid, Wizard, Conjurer (Mana); Warden
  (Energy). Consecration cost tier.
- **Aspects:** `power`. Scaling: `power: P` (_proposed — maintainer balance call_).
- **Recipe (proposed):** scrap 10, bone 6, dino-scale 2 · 70 coins · ember-core.
- **Engine reuse:** the target reticle's `aoeRadius`, a `scene.time` delayed call, the
  BattleStomp scan and pack cap at a point, the shared aura ring texture for the
  telegraph.
- **New tech:** none.

### 11. Sanguine Pact — blood (fire + dark)

- **Fantasy:** Pay in blood for a surge of power.
- **Mechanic:** `self`. Costs a share of _current_ health and never kills you (the
  BloodFurnace rule), plus little or no resource. Grants a boon to `attack_power` and
  `magic_power` for a duration. BloodFurnace turns health into mana; this turns health
  into damage.
- **Resource fit:** Death Knight (Rage), Warlock (Mana), Monk (Energy). Near-zero cost
  helps Rage open a fight.
- **Aspects:** `duration`, `attack_power`, `magic_power`, `hp_cost`. Scaling:
  `attack_power: P`, `magic_power: P` (_proposed — maintainer balance call_).
- **Recipe (proposed):** bone 8, ichor 6, devil-tail 2 · 60 coins · ember-core.
- **Engine reuse:** BloodFurnace's non-lethal health payment, PowerInfusion's stat boon.
- **New tech:** none.

### 12. Shatter — ice (frost + frost)

- **Fantasy:** Strike a chilled foe and it splinters.
- **Mechanic:** `enemy`, homing ice projectile. Moderate damage, multiplied when the
  target is slowed or stunned. Consumes that slow. A finisher that pays off Frostbolt,
  Undertow and Rime Aegis.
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
- **Resource fit:** Death Knight (Rage); Enchanter, Wizard, Warlock, Conjurer (Mana);
  Assassin (Energy). Heal cost tier, long cooldown (~30 s).
- **Aspects:** `window` (seconds rewound). Scaling: `window: {1: 1, 2: 1.33, 3: 1.67}`
  (_proposed — maintainer balance call_).
- **Recipe (proposed):** cloth 8, ichor 6, rune-shard 2 · 80 coins · void-pearl.
- **Engine reuse:** player `Health.adjustValue` ("heal").
- **New tech:** T6 player state history: a pause-aware ring buffer of health (and
  position) sampled on `scene.time`, cleaned up per the lifecycle rules.

### 14. Petrify — stone (frost + earth)

- **Fantasy:** Turn a foe to stone, frozen until struck.
- **Mechanic:** `enemy`, ranged. No damage. A long stun (~4 s) that breaks early the first
  time the target takes damage. Pure crowd control: unlike Verdict it stuns for longer,
  deals no damage and breaks on hit.
- **Resource fit:** Wizard, Warlock, Conjurer (Mana); Assassin (Energy). Enfeeble cost tier.
- **Aspects:** `duration`. Scaling: `duration: P` (_proposed — maintainer balance call_).
- **Recipe (proposed):** scrap 8, bone 6, troll-hide 2 · 60 coins · frost-shard.
- **Engine reuse:** Charge's stun bane, Enfeeble's targeting, enemy tint (Frostbolt).
- **New tech:** small: break-on-damage, an enemy `Health` change listener that removes the
  bane (released in `cleanup()`).

### 15. Raise Thrall — undead (frost + dark)

- **Fantasy:** Raise a frost-bound skeleton to fight for you.
- **Mechanic:** `none` (summons at your side). An allied minion that attacks the nearest
  enemy for a lifespan. Enemies may target it. One active at a time.
- **Resource fit:** Warlock, Necromancer (Mana). PowerInfusion cost tier, long cooldown.
- **Aspects:** `power` (thrall damage), `lifespan`. Scaling: `power: P`, `lifespan: P`
  (_proposed — maintainer balance call_).
- **Recipe (proposed):** bone 12, ichor 4, grave-dust 3 · 90 coins · void-pearl.
- **Engine reuse:** the enemy-side `summon` ability (spawning, `MinionOptions`), the `Enemy`
  melee AI as a template, `scene.time` lifespan.
- **New tech:** T10 player-allied minion: a friendly faction, retargeting, enemy aggro
  onto it, cleanup on wave end and `SHUTDOWN`. The largest item in this doc.

### 16. Forked Bolt — lightning (arcane + arcane)

- **Fantasy:** A crackling bolt leaps from foe to foe.
- **Mechanic:** `enemy`, instant. Hits the target, then hops to the nearest not-yet-hit
  enemy within a hop range, up to `jumps` times. Each hop deals less damage. Multishot
  fires at several enemies at once from you; this chains between them.
- **Resource fit:** Knight (Rage); Enchanter, Wizard, Conjurer (Mana); Warden, Hunter
  (Energy). Fireball–Multishot cost tier.
- **Aspects:** `power`, `jumps`. Scaling: `power: P`, `jumps: {1: 1, 2: 1, 3: 1.5}` (e.g.
  2 → 3 hops at L3) (_proposed — maintainer balance call_).
- **Recipe (proposed):** cloth 6, scrap 6, rune-shard 2 · 70 coins · void-pearl.
- **Engine reuse:** Multishot's nearest-enemy scan (`vector.range`), `setValue()`, combat
  text.
- **New tech:** small: hop targeting from each hit enemy's position, plus a short
  segment visual between hops.

### 17. Bulwark — fortify (arcane + earth)

- **Fantasy:** Plant your feet and become a wall.
- **Mechanic:** `self`. Defensive boon: large `defence` (and optionally `health_max`)
  increase for a duration. The defensive counterpart to PowerInfusion. Unlike Retaliation
  it reflects nothing.
- **Resource fit:** Enchanter, Wizard, Conjurer (Mana); Warden, Hunter (Energy). Focus
  cost tier.
- **Aspects:** `duration`, `defence`, `health_max`. Scaling: `defence: P`,
  `duration: {1: 1, 2: 1.25, 3: 1.5}` (_proposed — maintainer balance call_).
- **Recipe (proposed):** scrap 10, bone 6, troll-hide 2 · 60 coins · troll-heart.
- **Engine reuse:** `Boon`, the PowerInfusion/Focus stat-boon pattern (`STAT_NAMES.DEFENCE`).
- **New tech:** none.

### 18. Veilstep — shadow (arcane + dark)

- **Fantasy:** Vanish and reappear behind your foe, blade ready.
- **Mechanic:** `enemy`, `castRange`. Instant teleport to a point behind the target (no
  dash, so it can't be interrupted). The next damaging hit within ~3 s is a guaranteed
  crit. Charge is a visible rush with a stun; this is a blink with a crit.
- **Resource fit:** Death Knight (Rage), Warlock (Mana), Assassin (Energy). Charge cost
  tier.
- **Aspects:** `duration` (crit window), `castRange` (not scaled). Scaling:
  `duration: P` (_proposed — maintainer balance call_).
- **Recipe (proposed):** cloth 8, bone 4, bandit-sash 2 · 60 coins · void-pearl.
- **Engine reuse:** Charge's enemy targeting and min-range gate, `player.setPosition`, a
  short `critical_chance` boon (Focus/Enrage).
- **New tech:** none. Removing the boon on the first hit can reuse `player:attack`;
  covering spell hits needs T4 (or the crit stays a timed window).

### 19. Glass Spire — obsidian (earth + earth)

- **Fantasy:** Raise a spire of volcanic glass that fires shards at nearby enemies.
- **Mechanic:** `ground`. Places a stationary turret for a lifespan. Every ~1 s it fires a
  homing shard at the nearest enemy in range. One spire at a time.
- **Resource fit:** Wizard, Conjurer (Mana); Hunter (Energy). EarthShield cost tier.
- **Aspects:** `power` (per shard), `lifespan`. Scaling: `power: P`,
  `lifespan: {1: 1, 2: 1.25, 3: 1.5}` (_proposed — maintainer balance call_).
- **Recipe (proposed):** scrap 10, bone 6, dino-scale 3 · 80 coins · troll-heart.
- **Engine reuse:** SnareTrap's ground placement and `Trap` lifespan object, `Projectile`
  (homing), Multishot's nearest-enemy scan.
- **New tech:** T9 player-owned turret: an entity with its own repeating `scene.time`
  timer, targeting, and `cleanup()` on destroy and `SHUTDOWN`.

### 20. Miasma — poison (earth + dark)

- **Fantasy:** A lingering cloud of rot that sickens all who pass through.
- **Mechanic:** `ground`, with `aoeRadius`. A cloud that lasts ~6 s. Enemies inside get the
  `poison` bane, refreshed while they stay. No direct hit. Eruption is one burst; this is
  area denial over time.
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
- **Mechanic:** `enemy`, ranged. A visible mark (bane). After ~6 s it deals one heavy hit.
  If the target dies before then, you get back half the cost (maintainer call: or the
  cooldown resets).
- **Resource fit:** Necromancer only (Mana). SiphonSoul cost tier.
- **Aspects:** `power`, `delay` (not scaled). Scaling: `power: P` (_proposed — maintainer
  balance call_).
- **Recipe (proposed):** bone 10, ichor 6, grave-dust 3 · 80 coins · void-pearl.
- **Engine reuse:** an enemy `Banes` entry with a timed expiry (Enfeeble), BaneIndicator
  for the mark, `setValue()`.
- **New tech:** small: an on-target-death check (refund via the player resource),
  released in `cleanup()`.

## Identity check

| Role               | Existing spells                                                     | New (distinct by)                                                                                              |
| ------------------ | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Single-target nuke | Fireball, Frostbolt, AimedShot, Radiant Strike                      | Verdict (wind-up + stun), Shatter (bonus vs slowed/stunned), Doom (delayed, refund on kill)                    |
| DoT / bane         | Frostbolt (slow), Enfeeble (weaken)                                 | Immolate (burn), Miasma (poison zone)                                                                          |
| AoE                | Whirlwind, BattleStomp, Multishot, Consecration                     | Eruption (delayed ground burst), Forked Bolt (chain), Searing Ray (line channel), Undertow (pull)              |
| Control            | Charge (stun), BattleStomp (stun), SnareTrap (root)                 | Entangle (ground multi-root + heal), Petrify (long stun, breaks on hit)                                        |
| Defence            | ManaShield, EarthShield, Retaliation                                | Rime Aegis (shield + chill attackers), Bulwark (defence boon), Second Dawn (cheat death), Rewind (undo damage) |
| Self buff          | Enrage, Focus, PowerInfusion, Invocation                            | Sanguine Pact (health → power), Harmony (lifesteal)                                                            |
| Heal / sustain     | Heal, Faith, SiphonSoul, Consecration, BloodFurnace, Radiant Strike | Absolution (cleanse)                                                                                           |
| Mobility           | Charge                                                              | Veilstep (blink + crit)                                                                                        |
| Pets / turrets     | —                                                                   | Glass Spire (turret), Raise Thrall (minion)                                                                    |

## New tech

| Tag | What                                                                                                                                                                                       | Needed by                   | Size   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------- | ------ |
| T0  | Widen `SpellDef.school` from `SchoolType` to `AnySchool`. `canLearn` (`src/lib/classKits.ts`) already checks `playerSchools`. Decide the combo-scroll drop policy (`SCROLL_DROP_WEIGHTS`). | all 21                      | small  |
| T1  | Enemy DoT ticks: port `PlayerBanes`' tick timers to enemy `Banes`                                                                                                                          | Immolate, Miasma            | medium |
| T2  | Placeable `AreaEffect`: texture option, enemy-only overlap                                                                                                                                 | Miasma                      | small  |
| T3  | Shared enemy-root helper (extracted from SnareTrap)                                                                                                                                        | Entangle                    | small  |
| T4  | Player outgoing-damage hook (spells + weapon)                                                                                                                                              | Harmony (Veilstep optional) | medium |
| T5  | Lethal-damage intercept on player `Health`                                                                                                                                                 | Second Dawn                 | medium |
| T6  | Player state history (health/position ring buffer)                                                                                                                                         | Rewind                      | medium |
| T7  | Enemy displacement (pull/knockback tween vs AI + physics)                                                                                                                                  | Undertow                    | medium |
| T8  | Line hit-test + beam visual                                                                                                                                                                | Searing Ray                 | large  |
| T9  | Player-owned turret entity                                                                                                                                                                 | Glass Spire                 | large  |
| T10 | Player-allied minion (faction, AI, aggro)                                                                                                                                                  | Raise Thrall                | large  |

Also small and per-spell: `PlayerBanes.clearAll()` (Absolution), chain hops (Forked
Bolt), break-on-damage (Petrify), refund on target death (Doom).

Every spell PR also adds: a `SpellType` literal, `SPELL_DEFS` (with `scaling`),
`SPELL_ASPECTS`, `SPELL_RECIPES`, `SPELL_VALUES`, an `AssignSpell` entry, an icon frame,
the scroll glyph, and the `cleanup()` lifecycle tests the AGENTS.md conventions require.

## Build order

One PR per spell, after a **T0** PR (the combo-school plumbing, with no spell).
Cheapest first.

1. **Verdict**: wind-up + Charge's stun. No new tech.
2. **Shatter**: Frostbolt projectile + a bane check. No new tech.
3. **Bulwark**: a stat boon. No new tech.
4. **Sanguine Pact**: BloodFurnace health cost + PowerInfusion boon.
5. **Eruption**: delayed ground burst.
6. **Rime Aegis**: ManaShield + Retaliation hook + slow.
7. **Veilstep**: Charge targeting + teleport + crit boon.
8. **Entangle**: T3 (small).
9. **Absolution**: `clearAll()` (small).
10. **Forked Bolt**: hop targeting (small).
11. **Petrify**: break-on-damage (small).
12. **Doom**: on-death refund (small).
13. **Immolate**: **T1** (lands T1 for Miasma).
14. **Miasma**: T1 + **T2**.
15. **Harmony**: **T4**.
16. **Rewind**: **T6**.
17. **Second Dawn**: **T5**.
18. **Undertow**: **T7**.
19. **Searing Ray**: **T8** (large).
20. **Glass Spire**: **T9** (large).
21. **Raise Thrall**: **T10** (largest).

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
6. **Big-tech spells:** keep Raise Thrall, Glass Spire and Searing Ray (T8–T10), or swap
   in cheaper designs for undead, obsidian and beam?
7. **Rage costs:** should spells for Rage classes (which start at 0 rage) be cheaper in
   rage, as with Enrage and Retaliation?
8. **Enemy DoT numbers:** should Immolate and Miasma reuse the `BANE_DEFS` burn and poison
   values (tuned for the player) or define their own?
9. **Bosses and minibosses:** are they immune to, or resistant to, Petrify, Entangle and
   Undertow? Is Doom's refund on kill fine against minions?
10. **Options left in the spell sections:** does Immolate spread on kill? Does Rewind
    restore position? Does Doom refund half the cost or reset its cooldown?
11. **Icons:** reuse existing `atlas-icons` frames (several are already shared or
    mismatched) or commission new art for the 21?
12. **Names:** any to change before code? (All are placeholders, chosen to be
    class-agnostic and clash-free.)
