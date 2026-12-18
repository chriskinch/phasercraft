import type { SpellValues } from "./shared";

// Pays `hpCost` of current health on cast (rounded up, never lethal), then
// boosts attack and magic power by `power` of the base stat for `duration` s.
// lifesteal: share of all damage dealt (weapon, spell, DoT) healed back while active.
const SanguinePact = {
    duration: 10,
    durationKind: "effect",
    durationBoon: true,
    healingReceivedMultiplier: 1.5,
    hpCost: 0.2,
    lifesteal: 0.2,
    modifiers: {
        attack_power: (bs: number) => bs * 0.4,
        magic_power: (bs: number) => bs * 0.4,
    },
} satisfies SpellValues;

export default SanguinePact;
