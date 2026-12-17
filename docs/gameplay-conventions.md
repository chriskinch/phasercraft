# Creature and ability conventions

Read the applicable rules before adding or changing creatures or abilities.
Ask the maintainer about balance choices.

- **New creature = size by sprite only.** A creature looks bigger by drawing its
  sprite larger (`sprite_scale`, grown up from its feet), never by `scale`, which
  grows its body, hitbox, health bar and level label too — those stay the same for
  every creature. Bestiary art defaults to `BESTIARY_SPRITE_SCALE` (2×,
  `src/config/creatureSize.ts`); set `sprite_scale` in the species file under `src/config/enemies/` only to
  override it, and say so in the issue. `creatureSize.test.ts` enforces this; check
  it on the mobile-landscape screenshot.
- **Ability resource balance:** follow [resource balance spec](specs/resource-balance.md).
  Every new ability/alternate defines `energyCooldown`: zero except slows, roots,
  stuns and energy generation; weaken/displacement alone are exempt. Preserve
  existing stacking/refresh and health payments. Snare Trap uses 7s universally;
  Summon Beast's Command retains 5s for every resource.
- **New ability = define its level scaling.** Part of the spec for adding any ability:
  list its scalable aspects in `SPELL_ASPECTS` (wire non-`power` ones in the spell's
  `applyLevel()`) and give it a `scaling` entry in `SPELL_DEFS` (`src/types/game.ts`) —
  which aspects scale with level (L1–L3) and by what curve. `scaling` is required and a
  test fails if it is empty. The curve per aspect is a balance call: ask the maintainer.
- **New ability = define its Arcanum recipe.** Also give it a `SPELL_RECIPES` entry
  (`src/types/game.ts`): components, coins and its one mandatory special item. A test
  fails if any spell lacks one. Values are a balance call: ask the maintainer.
- **Spell PRs build on existing systems.** Don't add a shared system inside a
  spell PR; if one is missing, stop and flag it. Shared-system APIs stay small,
  typed and tag-based (no spell names).
