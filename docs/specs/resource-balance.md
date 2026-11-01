# Ability resource balance

Agreed resource design, 2026-10-27. This policy and the tables below supersede
older resource-cost tiers in ability specs/issues. Runtime values live in
`SPELL_DEFS` / `SPELL_VALUES`; pending abilities use the pipeline table when implemented.
Related roadmap: Phase 16 / ascended-school abilities (#693).

## Resource identity

- **Mana:** 500 starting reserve; approximately 10/s regeneration. Supports one broad
  opening rotation, contained by cooldowns. Sustained play balances effective spell
  selection, regeneration and restoration abilities. Avoid spending mana on ineffective spells.
- **Energy:** 100 starting reserve; approximately 10/s regeneration. Short bursts
  should spend over half the bar after regeneration during execution. Energy costs
  generally sit above rage and below mana. Max energy limits burst; regeneration
  limits sustained output. Ordinary energy abilities have **zero cooldown**.
- **Rage:** 100 maximum, starts empty; +5 per weapon attack/incoming hit and +3 per
  minion damage event. Aggression earns spenders; defence permits staying engaged
  longer. There is no fixed mana-to-rage conversion across encounters.

## Cooldown policy

Every new `SPELL_DEFS` entry and alternate state must explicitly set `energyCooldown`.
`cooldown` is the mana/rage value. Runtime and UI use `spellCooldown` consistently.

- Slows, roots and stuns retain their full normal cooldown for energy, including
  reactive and summon-applied control. Mixed abilities follow the exception if
  any component applies this control.
- Energy restoration and energy-regeneration bonuses retain their full normal
  cooldown. This includes hybrid combat/resource buffs such as Power Infusion.
- Weaken and displacement (pull/push/knockback) alone do **not** require an energy cooldown.
- Reacting to control without applying it does not require an energy cooldown.
- **Command exception:** the Summon Beast alternate retains its **5s cooldown for every resource**. Its cost stays 10 Rage / 20 Mana / 15 Energy. This does not change the separate Kill Command proposal.
- **Snare Trap exception:** 7s for every resource: L1's 6s root plus 1s. Chaining
  at higher levels is intentional, accepted because placement is tricky.
- Cast times, channels, targeting and existing active-effect/summon state rules
  remain. Zero recovery cooldown does not remove an existing singleton active lock.
- Preserve current stacking/refresh behavior. Do not add or forbid stacking solely
  for resource balance. Defence, shields and healing are legitimate alternatives to burst.
- Preserve Sanguine Pact's current-health payment, including free refresh at 1 HP.
  It refreshes rather than stacks; risking low health is an accepted tactic.
- Costs/cooldowns never scale with spell level. Return scaling is specified below.

## Implemented abilities

Costs are **Rage/Mana/Energy**. Delayed cooldowns still begin at their existing
lifecycle point (for example Rime Aegis after its ward ends, Siphon after channel).

| Ability                          | Cost R/M/E | Mana/rage cooldown | Energy cooldown |
| -------------------------------- | ---------- | ------------------ | --------------- |
| Piercing Bolt (`AimedShot`)      | 30/70/40   | 6s                 | 0s              |
| Rupture (`BattleStomp`)          | 25/60/35   | 6s                 | 6s              |
| Blood Furnace (`BloodFurnace`)   | 0/0/0      | 15s                | 15s             |
| Charge (`Charge`)                | 15/35/20   | 8s                 | 8s              |
| Consecration (`Consecration`)    | 40/100/50  | 30s                | 0s              |
| Earth Shield (`EarthShield`)     | 30/70/40   | 10s                | 0s              |
| Fury (`Enrage`)                  | 20/60/30   | 10s                | 0s              |
| Enfeeble (`Enfeeble`)            | 25/60/35   | 5s                 | 0s              |
| Faith (`Faith`)                  | 15/35/20   | 20s                | 0s              |
| Fireball (`Fireball`)            | 20/50/30   | 1s                 | 0s              |
| Focus (`Focus`)                  | 20/60/30   | 20s                | 0s              |
| Frostbolt (`Frostbolt`)          | 20/45/25   | 1s                 | 1s              |
| Entangle (`Entangle`)            | 30/75/40   | 12s                | 12s             |
| Eruption (`Eruption`)            | 40/110/55  | 20s                | 0s              |
| Granite Sigil (`GraniteSigil`)   | 25/70/35   | 20s                | 0s              |
| Heal (`Heal`)                    | 20/45/25   | 5s                 | 0s              |
| Invocation (`Invocation`)        | 0/0/0      | 60s                | 60s             |
| Barrier (`ManaShield`)           | 30/70/40   | 10s                | 0s              |
| Miasma (`Miasma`)                | 40/100/50  | 12s                | 0s              |
| Volley (`Multishot`)             | 30/75/40   | 0s                 | 0s              |
| Petrify (`Petrify`)              | 20/50/30   | 20s                | 20s             |
| Power Infusion (`PowerInfusion`) | 40/100/50  | 30s                | 30s             |
| Raise Thrall (`RaiseThrall`)     | 40/110/55  | 15s                | 15s             |
| Sanguine Pact (`SanguinePact`)   | 0/0/0      | 20s                | 0s              |
| Shatter (`Shatter`)              | 25/60/35   | 1s                 | 0s              |
| Raise Undead (`RaiseUndead`)     | 20/50/30   | 1s                 | 0s              |
| Siphon Soul (`SiphonSoul`)       | 30/80/40   | 5s                 | 5s              |
| Radiant Strike (`Smite`)         | 25/60/35   | 3s                 | 0s              |
| Snare Trap (`SnareTrap`)         | 20/45/25   | 7s                 | 7s              |
| Summon Beast (`SummonBeast`)     | 30/75/40   | 30s                | 0s              |
| Retaliation (`Retaliation`)      | 25/70/35   | 20s                | 0s              |
| Rime Aegis (`RimeAegis`)         | 40/100/50  | 15s                | 15s             |
| Verdict (`Verdict`)              | 35/85/45   | 6s                 | 6s              |
| Whirlwind (`Whirlwind`)          | 30/75/40   | 2s                 | 0s              |
| Command (Summon Beast alternate) | 10/20/15   | 5s                 | 5s              |

Mana/rage cooldowns retain their existing values except Snare Trap. Earlier
suggestions to lengthen buffs solely to prevent energy uptime are withdrawn.
Baseline pools, passive regeneration, damage, healing, effect durations and
Sanguine Pact's health payment remain unchanged.

## Resource restoration

Additional restoration excludes ordinary regeneration and is lost to overcap.
All timers are scene-owned and stop with their owning effect/channel.

| Ability        | L1 Rage/Mana/Energy return | Duration              | Payment                                | Return level curve |
| -------------- | -------------------------- | --------------------- | -------------------------------------- | ------------------ |
| Blood Furnace  | 75/180/40                  | 5s, ten ticks         | 180 HP; stops before lethal payment    | ×1 / ×1.2 / ×1.4   |
| Invocation     | 50/200/40                  | 5s channel, ten ticks | Channel time, interruption ends return | ×1 / ×1.2 / ×1.4   |
| Power Infusion | 15/30/15                   | 15s, one tick/s       | Normal resource cost                   | ×1 / ×1.35 / ×1.8  |

Restoration directly adjusts the current resource, independent of passive tick
size/frequency, so rage receives its intended return. Invocation and Power
Infusion no longer modify passive regeneration intervals or amounts. Their
existing `resource_regen_value` scaling aspect now scales explicit restoration;
Blood Furnace retains the `manaPerTick` aspect name for its shared return curve.
Power Infusion's other combat modifiers keep their existing scaling. Fractional
returns carry between ticks; any final fractional remainder is discarded, so
per-tick upward rounding cannot inflate the budget.

## Pipeline abilities

These are implementation budgets, not new abilities added by this PR. Pending
payloads/cooldowns marked provisional must be validated in their implementation PR.
A dash means that resource is not currently eligible for the ability's school/class.

| Ability              | Cost R/M/E | Mana/rage cooldown             | Energy cooldown | Notes                                                                                               |
| -------------------- | ---------- | ------------------------------ | --------------- | --------------------------------------------------------------------------------------------------- |
| Veilstep #716        | 20/45/25   | 8s                             | 0s              | Weapon empower; future reactions re-evaluate control/generation exceptions.                         |
| Absolution #718      | 40/100/50  | 15s                            | 0s              | Cleanse/heal/AoE.                                                                                   |
| Forked Bolt #719     | 35/85/45   | 3s                             | 0s              | Reacts to slow; does not apply it.                                                                  |
| Immolate #722        | 30/75/40   | 8s                             | 0s              | Burn plus single spread.                                                                            |
| Doom #721            | —/80/—     | 8s provisional                 | —               | Refund 40 mana once per paid bane on consumption or death while active; consumption cancels damage. |
| Harmony #724         | —/—/35     | 24s provisional                | 0s              | 10s; 20%/27%/36% lifesteal at L1–L3 (maintainer, 2026-10-31).                                       |
| Rewind #725          | 30/80/40   | 30s                            | 0s              | Health/position restoration is not energy generation.                                               |
| Second Dawn #726     | —/80/—     | 60s                            | —               | Priest only.                                                                                        |
| Undertow #727        | 35/85/45   | 12s provisional                | 12s provisional | Its slow retains cooldown; displacement alone would not.                                            |
| Searing Ray #728     | 40/100/50  | 10s after channel, provisional | 0s              | DoT refresh does not itself apply control.                                                          |
| Glass Spire #729     | —/100/50   | 15s provisional                | 0s              | Existing one-spire rule remains.                                                                    |
| Kill Command #83     | —/—/30     | 6s provisional                 | 0s              | Distinct from pet-buff Command; payload still needs validation.                                     |
| Snare Trap bleed #91 | 20/45/25   | 7s                             | 7s              | Modest bleed fits existing budget.                                                                  |

## Required review for future abilities

Specify costs for each currency, energy cooldown/exception reason, level scaling,
restoration/refund budget, effect duration, existing stacking/refresh semantics,
and the cooldown start point. Check mixed control/generation components and
alternate states, not only the ability's primary label.

Validate a representative rotation with execution time and regeneration ticks:
energy ends below half; mana can fund a broad rotation but pays for waste;
rage generation rewards engagement. Test L1/L3, restoration interruption/overcap,
control chains, and minion-heavy rage income. These are playtest targets rather
than claims that every loadout or encounter has identical output.
