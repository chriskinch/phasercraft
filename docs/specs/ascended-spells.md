# Ascended-school spells — design doc

**Draft for maintainer edit. No code until approved.** Backlog item from
`docs/specs/ascension.md` ("Ascended-school spells, one per PR"). Builds on the school
gating there and the Abilities data model in `docs/specs/abilities-ui.md` (`SPELL_DEFS`,
`SPELL_ASPECTS`, `scaling`, `SPELL_RECIPES`).

Resource cost/cooldown policy and updated implementation budgets: [resource-balance.md](resource-balance.md).
Those tables supersede older cost tiers below.

## Purpose

One new spell per combo school (21 total). Each spell's `school` is its combo school, so
only characters that have that school can learn it: ascended classes whose pairing
produces it (`getAscendedSchools`, `src/config/classes.ts`). Everything below is a
**proposal** unless marked **maintainer-set**. The maintainer edits this doc before any
code is written.

## Design principle (maintainer-set)

- **Spells are standalone.** Each spell is one version and works the same on every target.
  There are no variants.
- **Interactions are emergent.** A spell interacts only through shared tags: banes
  (burn, poison, slow, weaken), boons, HoTs and DoTs, control states (slowed, rooted,
  stunned, frozen), shields/absorbs, minions, turrets/constructs, delayed-damage banes, "on kill",
  corpses and cooldowns.
- **No named cross-references.** No spell names another spell in its behaviour. Any
  future spell that applies or reacts to a tag joins in automatically, which lets
  unplanned interactions emerge as new spells are added.

The [Interaction tags](#interaction-tags) table lists which spells apply each tag and
which react to it. (The "Engine reuse" lines name existing classes only as code to
build on, not as gameplay interactions.)

## Conventions used below

- **Names** are class-agnostic. None reuses an existing spell name or contains a school
  word (base or combo: arcane, fire, light, frost, earth, dark, divine, holy, cryo, smite,
  nature, ki, flare, water, beam, lava, blood, ice, time, stone, undead, lightning,
  fortify, shadow, obsidian, poison, death).
- **Existing spells** go by their current display names: Radiant Strike (`Smite`), Fury
  (`Enrage`), Rupture (`BattleStomp`), Barrier (`ManaShield`), Volley (`Multishot`),
  Piercing Bolt (`AimedShot`).
- **Maintainer-set** marks values the maintainer has decided (reviews of #682,
  2026-10-18). Everything else stays _proposed_.
- **Aspects / scaling** are marked _proposed — maintainer balance call_. `P` =
  `SPELL_LEVEL_POWER` (L1 ×1, L2 ×1.35, L3 ×1.8). Cost and cooldown never scale.
- **Interactions** name only tags and the state each one reads. Values are _proposed_.
- **Recipes** are _proposed_: base components + one monster part + coins + one special
  (`SPECIAL_ITEMS`). Coins sit above the base-spell range (25–30) because these are
  post-L50 spells. The Soul Prism is never used, so it stays a respec currency.
- **Cost tier** names an existing spell with a similar `SpellCost` (rage/mana/energy).
  Exact costs are set in each spell's PR.
- **Tech tags** (`T0`–`T10`) refer to [New tech](#new-tech).

## General rules

- **Boss resistance (maintainer-set):** bosses have a natural **50% resistance to
  slows, roots and stuns** (frozen counts as a stun). It halves the **duration only**;
  the strength is unchanged (a slow keeps its full %). This applies to every source,
  existing spells included, so no spell carries its own boss or immunity rule.
- **One version per spell:** a spell behaves the same against bosses, minibosses and mobs.
  Only the general resistance above changes the result.
- **Drops (maintainer-set):** scrolls of combo-school spells, including doubled schools
  such as flare (fire × fire), drop only for ascended characters who have that school.
- **Arcanum (maintainer-set):** a character can't trade or craft these recipes until it
  is ascended.
- **Single-class spells (maintainer-set):** Second Dawn (Priest), Harmony (Monk) and
  Doom (Necromancer) stay single-class.
- **Power (maintainer-set balance guideline):** combo spells should generally feel more
  powerful than the simpler base spells. Each spell's PR sets this case by case.
- **Enemy banes (maintainer-set):** enemy burn and poison reuse the player `BANE_DEFS`
  values where that is efficient.
- **Icons (maintainer-set):** new art for all 21 spells, in the same style as the existing
  spell icons.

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

Implemented in [PR #848](https://github.com/chriskinch/phasercraft/pull/848).
This section records the merged payload and supersedes the earlier no-damage,
maximum-health-only healing and 60-second cooldown proposal.

- **Fantasy:** The light refuses to let you fall.
- **Mechanic:** `self`, Priest only. Arms a boon for 10 / 13.5 / 18 seconds at
  L1–L3. The next lethal hit after shields leaves you at 1 HP and detonates it;
  natural expiry also detonates it. Detonation consumes the protection first,
  refreshes every remaining active boon and HoT, heals you and damages nearby
  live enemies. Death and cleanup cancel it without detonating.
- **Healing:** `(0.30 × maximum health + 0.5 × magic power) × P`, routed through
  the normal healing-received path. Healing never critically strikes.
- **Damage:** `magic(20) × P` to each live enemy within 60 px of the player,
  using the normal spell damage/critical path. In expanded form before critical
  damage and mitigation: `(20 + 0.3 × magic power) × P`.
- **Resource/cooldown:** 80 Mana. The 30-second cooldown starts on detonation,
  including natural expiry; another paid cast cannot occur while protection is
  armed. Cost and cooldown do not scale.
- **Aspects/scaling:** `duration`, `heal_pct`, `power`, each with
  `P = 1 / 1.35 / 1.8`. The healing factor scales the entire healing expression;
  radius stays fixed.
- **Recipe:** cloth 10, ichor 6, fairy-dust 2 · 80 coins · troll-heart.
- **Shared systems:** lethal-damage interception (#706); source-owned boon/HoT
  duration refresh (#846). The protection is removed before refresh so it cannot
  refresh itself.
- **Implementation references:** `SecondDawn.ts`, `SPELL_DEFS.SecondDawn` and
  `SPELL_VALUES.SecondDawn` / `secondDawnHealing` are the executable values.

### 2. Absolution — holy (light + fire)

- **Fantasy:** Sacred flame burns away every affliction.
- **Mechanic:** `self`, instant. Clears every **bane** on you (poison, burn, slow, weaken,
  whatever its source), heals you, and deals fire damage to enemies within a short radius.
- **Interactions:** the heal grows by +25% for each bane it clears (reads the
  `PlayerBanes` count before clearing). Self-inflicted slows count too.
- **Resource fit:** Paladin (Rage), Priest and Elementalist (Mana). Heal-to-Consecration
  cost tier. Medium cooldown (~15 s).
- **Aspects:** `power` (heal + damage). Scaling: `power: P` (_proposed — maintainer
  balance call_).
- **Recipe (proposed):** cloth 8, scrap 6, devil-tail 2 · 60 coins · ember-core.
- **Engine reuse:** `PlayerBanes` (#624), `Heal` healing, the `BattleStomp` radius scan
  with its pack cap.
- **New tech:** small: a `PlayerBanes.clearAll()` that releases every timer. Idempotent,
  per the lifecycle rules.

### 3. Rime Aegis — cryo (light + frost)

- **Fantasy:** A ward of holy frost that chills anyone who strikes it.
- **Mechanic:** `self`. Damage-absorbing **shield**. While it holds, any enemy that hits
  you gets the **slow** bane. Ends on depletion or after its duration.
- **Interactions:** applies **slow** to attackers. If any **shield/absorb** is already on
  you when cast, its remaining amount carries into Rime Aegis instead of being lost (reads
  `player.shield`).
- **Resource fit:** Elementalist (Mana), Monk (Energy). Barrier cost tier.
- **Aspects:** `power` (absorb), `duration`, `slow`. Scaling: `power: P`,
  `slow: {1: 1, 2: 1.15, 3: 1.3}` (_proposed — maintainer balance call_).
- **Recipe (proposed):** cloth 8, ichor 5, ice-shuriken 2 · 60 coins · frost-shard.
- **Engine reuse:** `ManaShield` (player `shield` + `shield:depleted`), `Retaliation`'s
  enemy-attack hook for the attacker, `Frostbolt`'s slow modifier on enemy `Banes`.
- **New tech:** none.

### 4. Verdict — smite (light + arcane)

- **Fantasy:** A hammer of judgement falls on one foe.
- **Mechanic:** `enemy`, ranged. Short wind-up (`castTime`), then heavy damage and a
  brief **stun**. No self-heal, no projectile.
- **Interactions:** applies **stun**. +30% damage against a **weakened** target (reads
  the weaken bane on enemy `Banes`).
- **Resource fit:** Paladin (Rage), Elementalist and Druid (Mana). Piercing Bolt cost tier.
- **Aspects:** `power`, `duration` (stun). Scaling: `power: P` (_proposed — maintainer
  balance call_).
- **Recipe (proposed):** scrap 10, cloth 4, rune-shard 2 · 60 coins · void-pearl.
- **Engine reuse:** `CastingController` wind-up, `Charge`'s stun bane (`stun = true` on
  enemy `Banes`), `setValue()`.
- **New tech:** none.

### 5. Entangle — nature (light + earth)

- **Fantasy:** Roots burst from the ground and hold a pack in place, and the growth
  mends you.
- **Mechanic:** `ground`, with `aoeRadius`. **Roots** up to `cap` enemies in the radius
  for a duration. Light damage. Gives you a short **HoT** per enemy rooted.
- **Interactions:** applies **root** and a **HoT**. Rooted is readable state (T3), so
  anything that reacts to control states picks it up.
- **Resource fit:** Elementalist, Druid (Mana). Snare Trap–Faith cost tier.
- **Aspects:** `duration`, `power` (HoT per root). Scaling: `duration: P`, `power: P`
  (_proposed — maintainer balance call_).
- **Recipe (proposed):** cloth 8, bone 4, mycelium-heart 2 · 60 coins · troll-heart.
- **Engine reuse:** `SnareTrap`'s root (zero max velocity + paused anims), the
  `BattleStomp` pack scan and cap, the target reticle's `aoeRadius`, `Faith`'s HoT.
- **New tech:** T3: extract the ad-hoc root into a shared enemy-root helper with a
  queryable `rooted` state.

### 6. Harmony — ki (light + dark)

- **Fantasy:** Balance light and shadow: every blow you land restores you.
- **Mechanic:** `self`. Lifesteal **boon**: for a duration, a share of all damage you deal
  heals you.
- **Interactions:** your **DoT** ticks count as damage dealt, so every DoT you own
  lifesteals too (T1 + T4).
- **Resource fit:** Monk only (Energy); 35 Energy.
- **Values (maintainer, 2026-10-31):** 10 s duration; 20% / 27% / 36% lifesteal at
  L1–L3. Cost: 35 Energy; energy cooldown: 0 s; metadata cooldown: 24 s. Recasts
  refresh rather than stack. Lifesteal uses actual health removed, including owned
  DoT ticks and minion damage.
- **Aspects:** `duration`, `lifesteal`. Scaling: `lifesteal: P`; duration stays fixed.
- **Recipe (maintainer, 2026-10-31):** cloth 8, bone 6, bandit-sash 2 · 70 coins · void-pearl.
- **Engine reuse:** `Boon` on `player.boons`, `Focus`'s duration pattern.
- **Shared systems:** T4 (`#704`) is implemented: `PLAYER_DAMAGE_DEALT` reports actual
  health removed for weapon, spell, owned DoT and minion hits. Harmony listens while
  its boon is present and routes healing through the normal health/sustain path.

### 7. Immolate — flare (fire + fire)

- **Fantasy:** Set one enemy ablaze and let it burn.
- **Mechanic:** `enemy`, ranged, instant. Small hit plus a strong **burn** DoT. **On
  kill:** if the target dies while burning, the burn jumps once to the nearest enemy
  (**maintainer-set**).
- **Interactions:** applies **burn (DoT)**. Reacts to **on kill** to spread it.
- **Resource fit:** Knight, Paladin (Rage); Enchanter, Priest, Elementalist, Wizard (Mana).
  Fireball cost tier.
- **Aspects:** `power` (initial hit), `duration`, `burnPerTick`. Scaling:
  `burnPerTick: P`, `duration: {1: 1, 2: 1.2, 3: 1.4}` (_proposed — maintainer balance
  call_).
- **Recipe (proposed):** cloth 6, ichor 6, devil-tail 2 · 60 coins · ember-core.
- **Engine reuse:** `BANE_DEFS.burn` shape (`baneDefs.ts`), `Fireball`'s targeting,
  `setValue()`.
- **New tech:** T1 enemy DoT ticks. Enemy `Banes` has stat modifiers and stun but no tick
  timers. Port `PlayerBanes`' tick logic.

### 8. Undertow — water (fire + frost)

- **Fantasy:** A scalding tide drags enemies together.
- **Mechanic:** `ground`, with `aoeRadius`. Pulls every enemy in the radius toward the
  centre over ~0.4 s, deals light damage and applies **slow**.
- **Interactions:** applies **slow** and groups enemies for any AoE. On **burning**
  enemies it quenches the burn into a small steam burst that deals the burn's remaining
  damage around the target (reads the burn bane, T1).
- **Resource fit:** Death Knight (Rage); Enchanter, Elementalist, Wizard, Warlock (Mana);
  Monk (Energy). Volley cost tier.
- **Aspects:** `power`, `duration` (slow), `radius`. Scaling: `duration: P`,
  `radius: {1: 1, 2: 1.15, 3: 1.3}` (_proposed — maintainer balance call_).
- **Recipe (proposed):** cloth 8, ichor 6, gel-core 2 · 70 coins · frost-shard.
- **Engine reuse:** the target reticle, the `BattleStomp` radius scan, `Frostbolt`'s
  slow, `Charge`'s tween-driven movement (applied to enemies).
- **New tech:** T7 enemy displacement: tween enemies without fighting their
  `accelerateToObject` AI or Arcade collisions.

### 9. Searing Ray — beam (fire + arcane)

Targeting: cast immediately at a live selected enemy. With no selection, prime
for an explicit enemy click/tap; never auto-select a target.

Channel interruption: enemy stuns, explicit interrupts, and player movement stop
it. Ordinary hits (including melee), roots, slows and initial-target death do not.
Target death leaves the beam aimed at its last live aim point. Deliberate player
cancellation and caster death still end the cast. The scene notifications
`player:stun` and `player:interrupt` use the controller cancellation path; the
current player bane roster has no stun effect yet.

Implementation values confirmed 2026-11-03 for #728: 20 base magic damage per
0.5 s tick, 3 s base channel, 230 px beam. Power scales with `SPELL_LEVEL_POWER`;
base duration and length stay fixed. Resource costs: 40 Rage / 100 Mana / 50 Energy;
10 s mana/rage cooldown after channel end, 0 s energy cooldown. The channel interruption policy above applies.

- **Fantasy:** A channelled lance of arcane fire cuts through a line of foes.
- **Mechanic:** `enemy` (aim direction), channelled. Every tick, damages all enemies on a
  line from you toward the target, up to a max length. Movement, stuns or explicit interrupts break it.
- **Interactions:** refreshes the duration of every **DoT** on enemies it touches. +0.5 s
  channel per active **boon** on you when it starts (max +1 s; reads `player.boons`).
- **Resource fit:** the widest school (8 classes): Knight, Paladin (Rage); Enchanter,
  Elementalist, Druid, Wizard, Conjurer (Mana); Warden (Energy). Siphon Soul cost tier.
- **Aspects:** `power` (per tick), `duration`. Scaling: `power: P` (_proposed — maintainer
  balance call_).
- **Recipe (proposed):** cloth 8, scrap 6, rune-shard 2 · 80 coins · ember-core.
- **Engine reuse:** `SiphonSoul`'s channel (`channelDuration`, root, break on move/hit),
  `CastingController`.
- **New tech:** T8 line hit-test plus a stretched beam visual. DoT refresh needs T1.

### 10. Eruption — lava (fire + earth)

- **Fantasy:** The ground splits and molten rock bursts up.
- **Mechanic:** `ground`, with `aoeRadius`. Telegraphed ring for ~1 s, then one big burst
  of damage to every enemy in the radius (with a pack cap). Enemies can walk out.
- **Interactions:** +25% against **rooted**, **stunned** or **frozen** enemies (reads
  root state, T3, and `Banes.stunned`).
- **Resource fit:** Enchanter, Elementalist, Druid, Wizard, Conjurer (Mana); Warden
  (Energy). Consecration cost tier.
- **Aspects:** `power`. Scaling: `power: P` (_proposed — maintainer balance call_).
- **Recipe (proposed):** scrap 10, bone 6, dino-scale 2 · 70 coins · ember-core.
- **Engine reuse:** the target reticle's `aoeRadius`, a `scene.time` delayed call, the
  `BattleStomp` scan and pack cap at a point, the shared aura ring texture for the
  telegraph.
- **New tech:** none beyond T3 for the root read.

### 11. Sanguine Pact — blood (fire + dark)

- **Fantasy:** Pay in blood for a surge of power.
- **Mechanic:** `self`. Costs a share of _current_ health and never kills you, plus
  no resource. Grants a **boon** to `attack_power` and `magic_power` for a
  duration.
- **Interactions:** while the pact holds, you heal 20% of the damage you or your minions
  deal (weapon, spell, minion attacks and DoT hits all count; listens to
  `PLAYER_DAMAGE_DEALT`, #704).
- **Resource fit:** Death Knight (Rage), Warlock (Mana), Monk (Energy).
- **Values (maintainer-approved 2026-10-22):** cost 20% of current HP, rounded up, capped
  at current HP − 1, bypasses shields; 0 resource; 20 s cooldown; 10 s duration; +40% base
  attack and magic power (×P: +40/54/72%). Life steal: fixed 20% of damage dealt (maintainer, 2026-10-26); the original +50% healing-received idea is dropped.
- **Aspects:** `attack_power`, `magic_power`. Scaling: `attack_power: P`, `magic_power: P`.
- **Recipe:** bone 8, ichor 6, devil-tail 2 · 60 coins · ember-core.
- **Engine reuse:** `BloodFurnace`'s non-lethal health payment, `PowerInfusion`'s stat
  boon.
- **New tech:** none (reuses the #704 damage hook).

### 12. Shatter — ice (frost + frost)

- **Fantasy:** Strike a chilled foe and it splinters.
- **Mechanic:** `enemy`, homing ice projectile. Moderate damage, multiplied against a
  **slowed, rooted or stunned** target, and **consumes the slow**. Against a **frozen**
  target it deals its maximum bonus and ends the freeze.
- **Interactions:** reacts to **slowed / rooted / stunned / frozen**. Consumes **slow**
  and **frozen** (reads enemy `Banes.contains()` / `stunned`, root state via T3).
- **Resource fit:** Wizard, Warlock, Necromancer (Mana). Frostbolt–Fireball cost tier.
- **Aspects:** `power`, `shatter_bonus`. Scaling: `power: P` (_proposed — maintainer
  balance call_).
- **Recipe (proposed):** cloth 6, ichor 4, ice-shuriken 2 · 60 coins · frost-shard.
- **Engine reuse:** `Frostbolt`'s projectile, enemy `Banes`, `setValue()`.
- **New tech:** none (T3 for the root read).

### 13. Rewind — time (frost + arcane)

- **Fantasy:** Step back a few seconds, before the wounds landed.
- **Mechanic:** `self`, instant. Restores health and position from 4/5/6 seconds
  ago at L1/L2/L3. L2 adds 25% of current max health; L3 adds 50%. Never lowers
  current health or exceeds current max health. Position is a short blink, clamped
  to a walkable spot.
- **Interactions:** removes every debuff on the player, regardless of application time.
- **Resource fit:** Death Knight (Rage); Enchanter, Wizard, Warlock, Conjurer (Mana);
  Assassin (Energy). Heal cost tier, long cooldown (~30 s).
- **Aspects:** `window` (4/5/6 seconds), `maxHealthBonus` (0%/25%/50% of max HP).
  Maintainer-set; health and position use the same snapshot.
- **Damage buff:** for six seconds, adds 5%/7.5%/10% of combined **base** attack
  power and magic power to both powers. Recasting refreshes rather than stacks.
  The duration is fixed; `damageBuff` scales with level.
- **Recipe (proposed):** cloth 8, ichor 6, rune-shard 2 · 80 coins · void-pearl.
- **Engine reuse:** player `Health.setValue` (exact restoration), `PlayerBanes.clearAll`,
  `player.setPosition`.
- **New tech:** T6 player state history: a pause-aware ring buffer of health and position
  sampled on `scene.time`, cleaned up per the lifecycle rules. Restoring position also
  clears the player's current destination/path and checks the point is still walkable.

### 14. Petrify — stone (frost + earth)

- **Fantasy:** Turn a foe to stone, frozen until struck.
- **Mechanic:** `enemy`, ranged. No damage. Applies **frozen**: a long stun (~4 s) that
  breaks early the first time the target takes damage.
- **Interactions:** applies **frozen** (a stun state that breaks on damage). Anything that
  reacts to stunned or frozen picks it up.
- **Resource fit:** Wizard, Warlock, Conjurer (Mana); Assassin (Energy). Enfeeble cost tier.
- **Aspects:** `duration`. Scaling: `duration: P` (_proposed — maintainer balance call_).
- **Recipe (proposed):** scrap 8, bone 6, troll-hide 2 · 60 coins · frost-shard.
- **Engine reuse:** `Charge`'s stun bane, `Enfeeble`'s targeting, enemy tint.
- **New tech:** small: break-on-damage (an enemy `Health` change listener that removes the
  bane, released in `cleanup()`) and a `frozen` flag on the bane.

### 15. Raise Thrall — undead (frost + dark)

- **Fantasy:** Raise a frost-bound skeleton to fight for you.
- **Mechanic:** `none` (summons at your side). One long-lived allied **minion** that
  fights for you. Built on the shared [minion system](#minion-system). **Maintainer-set:**
  120 s duration, 15 s cooldown, cap 1. Recasting at the cap **replaces** the old thrall
  with a fresh one.
- **Interactions:** is a **minion**. Its hits apply **slow**.
- **Resource fit:** Warlock, Necromancer (Mana). Power Infusion cost tier.
- **Aspects:** `power` (thrall damage), `health` (thrall health). Duration is
  maintainer-set and does not scale. Scaling: `power: P`, `health: P` (_proposed —
  maintainer balance call_).
- **Recipe (proposed):** bone 12, ichor 4, grave-dust 3 · 90 coins · void-pearl.
- **Engine reuse:** the shared `Minion` entity (#81), `scene.time` lifespan.
- **New tech:** T10, the shared minion system.

### 16. Forked Bolt — lightning (arcane + arcane)

- **Fantasy:** A crackling bolt leaps from foe to foe.
- **Mechanic:** `enemy`, instant. Hits the target, then hops to the nearest not-yet-hit
  enemy within a hop range, up to `jumps` times. Each hop deals less damage.
- **Interactions:** a hop to or from a **slowed** enemy loses no damage. Your **minions
  and turrets/constructs** act as relays: the bolt can pass through them (no damage to
  them, no hop used) to reach an enemy beyond hop range.
- **Resource fit:** Knight (Rage); Enchanter, Wizard, Conjurer (Mana); Warden, Hunter
  (Energy). Fireball–Volley cost tier.
- **Aspects:** `power`, `jumps`. Scaling: `power: P`, `jumps: {1: 1, 2: 1, 3: 1.5}` (e.g.
  2 → 3 hops at L3) (_proposed — maintainer balance call_).
- **Recipe (proposed):** cloth 6, scrap 6, rune-shard 2 · 70 coins · void-pearl.
- **Engine reuse:** `Multishot`'s nearest-enemy scan (`vector.range`), `setValue()`,
  combat text.
- **New tech:** small: hop targeting from each hit position and a segment visual. Relays
  need the allied group from T10.

### 17. Granite Sigil — fortify (arcane + earth)

**Maintainer-set:** name confirmed. Self-slow 15%.

- **Fantasy:** A glowing rune sinks into your skin and turns it to living rock.
- **Mechanic:** `self`. Defensive **boon**: a large `defence` increase for a duration.
  **No self-root.** While it lasts you carry a **15% self-slow** (maintainer-set).
- **Interactions:** the self-slow is a real **slow** bane on `PlayerBanes`, so anything
  that removes slows or banes lifts it and the defence stays. While the sigil holds, any
  **shield/absorb** you gain is +20% (reads `player.boons`).
- **Resource fit:** Enchanter, Wizard, Conjurer (Mana); Warden, Hunter (Energy). Focus
  cost tier.
- **Aspects:** `duration`, `defence`. Self-slow is maintainer-set and does not scale.
  Scaling: `defence: P`, `duration: {1: 1, 2: 1.25, 3: 1.5}` (_proposed — maintainer
  balance call_).
- **Recipe (proposed):** scrap 10, bone 6, troll-hide 2 · 60 coins · troll-heart.
- **Engine reuse:** `Boon`, the `PowerInfusion`/`Focus` stat-boon pattern
  (`STAT_NAMES.DEFENCE`), `BANE_DEFS.slow` on `PlayerBanes`.
- **New tech:** small: a shield-gain modifier on player `shield`.

### 18. Veilstep — shadow (arcane + dark)

- **Fantasy:** Vanish and reappear behind your foe, blade ready.
- **Mechanic:** `enemy`, `castRange`. Instant teleport behind the target. The next
  weapon hit within the empower window deals **1.5× attack power** before bane
  and critical bonuses (maintainer, 2026-10-30), and consumes the target's active banes on a
  landed hit, whether critical or not. Each distinct bane adds **10 percentage
  points** to critical chance (capped at 100%) and multiplies damage by **1.5**.
  These replace the guaranteed critical hit and fixed damage bonus (maintainer,
  2026-10-30). With 10% base crit and three banes: 40% crit and ×5.0625 attack-power damage
  before the usual critical-damage multiplier.
- **Interactions:** consumes harmful stat/control effects, roots and DoTs. Stacks
  and multiple sources of the same bane type count once; enemy boons are preserved.
  Projectile hits count and consume banes on impact, not launch. A target that dies
  before impact loses no banes to the missed strike. Doom counts as one distinct bane
  for these bonuses. Consuming it cancels its pending damage and refunds half its paid
  cost; it never triggers that damage early (maintainer, 2026-10-30).
- **Resource fit:** Death Knight (Rage), Warlock (Mana), Assassin (Energy). Existing
  costs and cooldowns are unchanged.
- **Aspects:** `duration` (empower window), `castRange` (not scaled). Per-bane bonuses
  do not scale. Scaling: `duration: P`.
- **Recipe (proposed):** cloth 8, bone 4, bandit-sash 2 · 60 coins · void-pearl.
- **Engine reuse:** `Charge`'s enemy targeting and min-range gate, `player.setPosition`, a
  short boon carrying the crit and damage modifiers.
- **New tech:** none for weapon hits (consume on `player:attack`). Covering spell hits
  needs T4.

### 19. Glass Spire — obsidian (earth + earth)

- **Fantasy:** Raise a spire of volcanic glass that fires shards at nearby enemies.
- **Mechanic:** `ground`. Places a stationary **turret/construct** for a lifespan. Every
  ~1 s it fires a homing shard at the nearest enemy in range. One spire at a time.
- **Interactions:** is a **construct**. Shards deal +20% to **rooted** enemies (T3).
- **Resource fit:** Wizard, Conjurer (Mana); Hunter (Energy). Earth Shield cost tier.
- **Aspects:** `power` (per shard), `lifespan`. Scaling: `power: P`,
  `lifespan: {1: 1, 2: 1.25, 3: 1.5}` (_proposed — maintainer balance call_).
- **Recipe (proposed):** scrap 10, bone 6, dino-scale 3 · 80 coins · troll-heart.
- **Engine reuse:** `SnareTrap`'s ground placement and `Trap` lifespan object,
  `Projectile` (homing), `Multishot`'s nearest-enemy scan.
- **New tech:** T9 player-owned turret: an entity with its own repeating `scene.time`
  timer, targeting, and `cleanup()` on destroy and `SHUTDOWN`.

### 20. Miasma — poison (earth + dark)

- **Fantasy:** A lingering cloud of rot that sickens all who pass through.
- **Mechanic:** `ground`, with `aoeRadius`. A cloud that lasts ~6 s. Enemies inside get the
  **poison** bane, refreshed while they stay. No direct hit.
- **Interactions:** applies **poison (DoT)**. Enemies inside the cloud take +20% from
  every **DoT** (reads enemy `Banes`, T1).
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
- **Targeting (maintainer, 2026-10-31):** button press always primes; it never
  selects a nearby enemy or casts at the current selection automatically. An enemy
  tap commits the cast, approaching first if out of range. With no live attack
  selection, the tapped enemy becomes the auto-attack target after the cast. With
  an existing attack selection, casting at another enemy preserves that selection;
  a secondary approach takes priority until the cast finishes, then the original
  auto-attack resumes.
- **Mechanic:** `enemy`, ranged. Applies a visible **delayed-damage bane** that expires after **6 s**. On
  expiry it deals a flat damage hit that scales with `magic_power` and can crit, rolled on
  the character's **base** crit chance only (`base_stats.critical_chance`, no gear or
  boon bonus). **Maintainer-set**, and the same against every target. **On kill:** if
  the target dies while the bane is active, you get back half the paid cost.
  **On consumption:** cancel the pending damage and refund the same half cost
  (**maintainer-set**, 2026-10-30). At the current 80 Mana cost, the refund is 40 Mana,
  at most once per paid application across consumption and death. Natural expiry
  against a surviving target gives no refund; a lethal expiry hit still qualifies.
  Consumption never triggers the delayed hit, including when consumed by Veilstep.
- **Interactions:** applies a **bane**; reacts to generic **bane consumption** and
  **on kill** for refunds. A kill leaves a **corpse** for anything that raises corpses.
  No separate marks tracker or early-resolution API is needed (#700 superseded).
- **Resource fit:** Necromancer only (Mana). Cost 80 Mana; cooldown 8 s.
- **Damage (maintainer, 2026-10-30):** base 180 with the normal magic-power formula
  (370 damage at 100 magic power before crit); power scaling ×1/×1.35/×1.8.
- **Aspects:** `power`. The 6 s delay is maintainer-set and does not scale. Scaling:
  `power: P` (maintainer, 2026-10-30).
- **Recipe (maintainer, 2026-10-30):** bone 10, ichor 6, grave-dust 3 · 80 coins · void-pearl.
- **Engine reuse:** an enemy `Banes` entry with a timed expiry (`Enfeeble`),
  BaneIndicator for the bane, generic `onConsumed` cleanup, death context and `setValue()`.
- **New tech:** small: source-owned delayed-hit and once-only refund bookkeeping
  within Doom (#721), plus an on-target-death check (refund via the player resource), released
  in `cleanup()`, and a crit roll against `base_stats` instead of `stats`
  (`Player.isCritical()` reads live stats).

## Interaction tags

Veilstep consumes any distinct enemy bane (including DoTs and control effects) on
its next weapon hit. Doom participates as a bane: it counts once, its pending hit
is cancelled on consumption, and its owner receives the half-cost refund. There is
no shared marks system and no early damage resolution.

Each spell lists only tags. A tag works with any spell, existing or future, that applies
or reacts to it. Existing spells already apply several tags (e.g. slow, weaken, stun,
root, shields, boons, HoTs); they are not listed here.

| Tag                     | Applied by (new spells)                                         | Reacted to by (new spells)                                               |
| ----------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------ |
| slow                    | Rime Aegis, Undertow, Raise Thrall (hits), Granite Sigil (self) | Shatter (bonus, consumes), Forked Bolt (no falloff), Absolution (clears) |
| rooted                  | Entangle                                                        | Eruption (+25%), Shatter (bonus), Glass Spire (+20%)                     |
| stunned                 | Verdict                                                         | Eruption (+25%), Shatter (bonus)                                         |
| frozen                  | Petrify                                                         | Shatter (max bonus, ends it), Eruption (+25%, as stunned)                |
| weaken                  | —                                                               | Verdict (+30%)                                                           |
| burn (DoT)              | Immolate                                                        | Undertow (quench → steam burst)                                          |
| poison (DoT)            | Miasma                                                          | —                                                                        |
| DoTs (any)              | Immolate, Miasma                                                | Harmony (lifesteal), Searing Ray (refresh), Miasma (+20% inside)         |
| banes on you (any)      | Granite Sigil (self-slow)                                       | Absolution (clears, +25% heal each), Rewind (removes recent)             |
| boons                   | Second Dawn, Harmony, Sanguine Pact, Granite Sigil, Veilstep    | Second Dawn (refresh on trigger), Searing Ray (+0.5 s channel each)      |
| HoTs / healing          | Entangle, Absolution, Harmony (lifesteal), Second Dawn          | Second Dawn (refresh HoTs)                                               |
| shields / absorbs       | Rime Aegis                                                      | Rime Aegis (carries over), Granite Sigil (+20%)                          |
| minions                 | Raise Thrall                                                    | Forked Bolt (relay)                                                      |
| turrets / constructs    | Glass Spire                                                     | Forked Bolt (relay)                                                      |
| delayed-damage bane     | Doom                                                            | Veilstep (counts and consumes; cancels damage, half-cost refund)         |
| on kill                 | —                                                               | Immolate (burn spreads), Doom (refund)                                   |
| corpses                 | Doom (kill while bane is active)                                | any corpse-raising spell (e.g. #82)                                      |
| displacement / grouping | Undertow                                                        | any AoE                                                                  |

## Minion system

Raise Thrall shares one minion system with the planned corpse summon (**Raise Undead**,
issue **#82 "Ability: Raise Corpse"**). Both build on the shared `Minion` entity from
issue **#81**. The full system is scoped in those issues. This section records only what
the maintainer has set.

**Maintainer-set:**

| Spell        | Duration | Cooldown | Cap | Recast at cap        |
| ------------ | -------- | -------- | --- | -------------------- |
| Raise Undead | 30 s     | 1 s      | 5   | replaces the oldest  |
| Raise Thrall | 120 s    | 15 s     | 1   | replaces the old one |

- Minions despawn when their duration expires.
- Raise Undead costs 20 Rage, 40 Mana or 25 Energy per cast at every spell level.
- Minions follow the player and trail behind them.
- Minions inherit the player's base movement speed on summon; the Ranger's beast gets
  a 10% movement speed bonus. Raised corpses do not retain their former movement speed.
- Minions collide with the player, each other and enemies.
- Enemies can attack minions if they see them before the player.

## Identity check

| Role               | Existing spells                                                       | New (distinct by)                                                                                                               |
| ------------------ | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Single-target nuke | Fireball, Frostbolt, Piercing Bolt, Radiant Strike                    | Verdict (wind-up + stun), Shatter (bonus vs control states), Doom (delayed bane)                                                |
| DoT / bane         | Frostbolt (slow), Enfeeble (weaken)                                   | Immolate (burn), Miasma (poison zone)                                                                                           |
| AoE                | Whirlwind, Rupture, Volley, Consecration                              | Eruption (delayed ground burst), Forked Bolt (chain), Searing Ray (line channel), Undertow (pull)                               |
| Control            | Charge (stun), Rupture (stun), Snare Trap (root)                      | Entangle (ground multi-root + HoT), Petrify (frozen, breaks on hit)                                                             |
| Defence            | Barrier, Earth Shield, Retaliation                                    | Rime Aegis (shield + chill attackers), Granite Sigil (defence boon), Second Dawn (cheat death), Rewind (undo damage + position) |
| Self buff          | Fury, Focus, Power Infusion, Invocation                               | Sanguine Pact (health → power), Harmony (lifesteal)                                                                             |
| Heal / sustain     | Heal, Faith, Siphon Soul, Consecration, Blood Furnace, Radiant Strike | Absolution (cleanse)                                                                                                            |
| Mobility           | Charge                                                                | Veilstep (blink + empowered strike)                                                                                             |
| Pets / turrets     | — (Raise Undead planned, #82)                                         | Glass Spire (turret), Raise Thrall (long-lived minion)                                                                          |

## New tech

| Tag | What                                                                                                                                                                                                                                                                 | Needed by                            | Size   |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ------ |
| T0  | Widen `SpellDef.school` from `SchoolType` to `AnySchool`. `canLearn` (`src/lib/classKits.ts`) already checks `playerSchools`. Combo-scroll drops limited to ascended characters with the school (`SCROLL_DROP_WEIGHTS`), and Arcanum trade/craft gated on ascension. | all 21                               | small  |
| T1  | Enemy DoT ticks: port `PlayerBanes`' tick timers to enemy `Banes`, tagged with their source                                                                                                                                                                          | Immolate, Miasma; every DoT reaction | medium |
| T2  | Placeable `AreaEffect`: texture option, enemy-only overlap                                                                                                                                                                                                           | Miasma                               | small  |
| T3  | Shared enemy-root helper with queryable `rooted` state                                                                                                                                                                                                               | Entangle; every rooted reaction      | small  |
| T4  | Player outgoing-damage hook (spells + weapon + DoT ticks)                                                                                                                                                                                                            | Harmony (Veilstep optional)          | medium |
| T5  | Lethal-damage intercept on player `Health`                                                                                                                                                                                                                           | Second Dawn                          | medium |
| T6  | Player state history: health + position ring buffer                                                                                                                                                                                                                  | Rewind                               | medium |
| T7  | Enemy displacement (pull tween vs AI + physics)                                                                                                                                                                                                                      | Undertow                             | medium |
| T8  | Line hit-test + beam visual                                                                                                                                                                                                                                          | Searing Ray                          | large  |
| T9  | Player-owned turret entity                                                                                                                                                                                                                                           | Glass Spire                          | large  |
| T10 | Shared minion system and allied group (#81, #82)                                                                                                                                                                                                                     | Raise Thrall; Forked Bolt relays     | large  |
| —   | **Boss resistance:** 50% vs slows, roots, stuns (maintainer-set). Applied centrally where those states are set.                                                                                                                                                      | every slow/root/stun source          | small  |

Also small and per-spell: `PlayerBanes.clearAll()` (Absolution), healing-received
modifier (Sanguine Pact), shield-gain modifier (Granite Sigil), chain hops (Forked
Bolt), break-on-damage + `frozen` flag (Petrify), on-death refund + base-crit roll
(Doom).

Every spell PR also adds: a `SpellType` literal, `SPELL_DEFS` (with `scaling`),
`SPELL_ASPECTS`, `SPELL_RECIPES`, `SPELL_VALUES`, an `AssignSpell` entry, an icon frame,
the scroll glyph (both from the new icon art), and the `cleanup()` lifecycle tests `docs/phaser-lifecycle.md` requires.
A tag reaction whose tech doesn't exist yet lands when that tech does.

## Build order

One PR per spell, after a **T0** PR (the combo-school plumbing, with no spell). Boss
resistance is a general rule and can land as its own PR at any point. Cheapest first.

1. **Verdict**: wind-up + stun. No new tech.
2. **Shatter**: projectile + bane checks. No new tech.
3. **Granite Sigil**: stat boon + self-slow.
4. **Sanguine Pact**: health cost + stat boon.
5. **Eruption**: delayed ground burst.
6. **Rime Aegis**: shield + attacker hook + slow.
7. **Veilstep**: teleport + empower boon.
8. **Entangle**: T3 (small).
9. **Absolution**: `clearAll()` (small).
10. **Forked Bolt**: hop targeting (small; relays wait for T10).
11. **Petrify**: break-on-damage (small).
12. **Doom**: on-death refund + base-crit roll (small).
13. **Immolate**: **T1** (lands T1 for every DoT reaction).
14. **Miasma**: T1 + **T2**.
15. **Harmony**: **T4**.
16. **Rewind**: **T6**.
17. **Second Dawn**: **T5**.
18. **Undertow**: **T7**.
19. **Searing Ray**: **T8** (large).
20. **Glass Spire**: **T9** (large).
21. **Raise Thrall**: **T10**. Lands after #81 (`Minion`) and with or after #82
    (Raise Undead), on the same system.

The first three cover 10 of 15 ascended classes (all but Knight, Death Knight, Priest,
Monk, Assassin). Sanguine Pact (4) adds Death Knight and Monk, Veilstep (7) adds
Assassin, Absolution (9) adds Priest, and Forked Bolt (10) adds Knight. Move Forked Bolt
up if Knight should not wait that long.

## Open questions

None. All questions are answered (maintainer, 2026-10-18).
