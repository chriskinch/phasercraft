// @vitest-environment node
import { describe, it, expect } from "vitest";
import { ABILITY_SLOTS, PASSIVE_DEFS } from "@/types/game";
import type { PassiveType, SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import {
    NO_EFFECT_BONUSES,
    effectBonuses,
    effectStrengthMultiplier,
    resolveEffectBonuses,
} from "./effectBonuses";
import type { EffectBonuses } from "./effectBonuses";
import type { PassiveResolverInput } from "./passives";

// Passives S2 (docs/specs/passives.md → Seams): effect_duration, healing_done
// and shield_strength resolved from the equipped passives, whole percent, no caps.

const slots = <T>(...ids: (T | null)[]): (T | null)[] => [
    ...ids,
    ...Array<null>(ABILITY_SLOTS - ids.length).fill(null),
];

const cleric = (...passives: PassiveType[]): PassiveResolverInput => ({
    character: "Cleric" as PlayerName,
    ascension: null,
    abilityLoadout: slots<SpellType>(),
    passiveLoadout: slots(...passives),
    learnedPassives: passives,
});

describe("resolveEffectBonuses", () => {
    it("is all zero with no passives, or without a passive loadout", () => {
        expect(resolveEffectBonuses(cleric())).toEqual(NO_EFFECT_BONUSES);
        expect(resolveEffectBonuses(undefined)).toEqual(NO_EFFECT_BONUSES);
        expect(resolveEffectBonuses({} as PassiveResolverInput)).toEqual(NO_EFFECT_BONUSES);
    });

    it.each<[PassiveType, Partial<EffectBonuses>]>([
        ["LingeringArts", { durationPct: 8 }],
        ["Patience", { durationPct: 15 }],
        ["Sanctity", { healingPct: 15 }],
        ["AegisLore", { shieldPct: 15 }],
    ])("reads %s's bonus from its def", (id, bonus) => {
        expect(resolveEffectBonuses(cleric(id))).toEqual({ ...NO_EFFECT_BONUSES, ...bonus });
    });

    it("keeps the four S2 passives' keys in their defs (registry)", () => {
        expect(PASSIVE_DEFS.LingeringArts).toMatchObject({
            tier: "fine",
            stats: { effect_duration: 8 },
        });
        expect(PASSIVE_DEFS.AegisLore).toMatchObject({
            tier: "rare",
            stats: { shield_strength: 15 },
        });
        expect(PASSIVE_DEFS.Sanctity).toMatchObject({ tier: "rare", stats: { healing_done: 15 } });
        expect(PASSIVE_DEFS.Patience).toMatchObject({
            tier: "rare",
            stats: { effect_duration: 15 },
        });
    });

    it("sums stacked passives with no cap", () => {
        expect(
            resolveEffectBonuses(cleric("LingeringArts", "Patience", "Sanctity", "AegisLore"))
        ).toEqual({ durationPct: 23, healingPct: 15, shieldPct: 15 });
    });

    it("ignores an equipped but unlearned passive", () => {
        const input = { ...cleric("Patience"), learnedPassives: [] };
        expect(resolveEffectBonuses(input)).toEqual(NO_EFFECT_BONUSES);
    });

    it("re-resolves when the loadout changes", () => {
        const before = cleric("Patience");
        expect(resolveEffectBonuses(before).durationPct).toBe(15);
        expect(resolveEffectBonuses(before)).toBe(resolveEffectBonuses(before));
        expect(resolveEffectBonuses(cleric("LingeringArts")).durationPct).toBe(8);
    });
});

describe("effectBonuses / effectStrengthMultiplier", () => {
    it("maps the passive keys", () => {
        expect(
            effectBonuses({ effect_duration: 10, healing_done: 20, shield_strength: 30 })
        ).toEqual({ durationPct: 10, healingPct: 20, shieldPct: 30 });
    });

    it("scales healing and shields by their own bonus, anything else not at all", () => {
        const bonuses = { durationPct: 50, healingPct: 15, shieldPct: 40 };
        expect(effectStrengthMultiplier("healing", bonuses)).toBeCloseTo(1.15);
        expect(effectStrengthMultiplier("shield", bonuses)).toBeCloseTo(1.4);
        expect(effectStrengthMultiplier(undefined, bonuses)).toBe(1);
        expect(effectStrengthMultiplier("healing", {})).toBe(1);
    });
});
