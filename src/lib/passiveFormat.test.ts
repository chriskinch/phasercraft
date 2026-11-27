// @vitest-environment node
// Numbers are placeholders (tuned per story), so expectations read them from
// PASSIVE_DEFS; the format around them is what is under test.
import { describe, it, expect } from "vitest";
import { ABILITY_SLOTS, PASSIVE_DEFS, PASSIVE_TYPES } from "@/types/game";
import type { PassiveType } from "@/types/game";
import {
    PASSIVE_TIER_COLOR,
    formatPassive,
    passivePickerOrder,
    passiveStatLine,
    unlockedPassiveSlots,
} from "./passiveFormat";

describe("formatPassive", () => {
    it("common: one stat line, no school, no augment", () => {
        expect(formatPassive("Insight")).toEqual({
            name: "Insight",
            tier: "common",
            tierLabel: "Common passive",
            color: "#bbbbbb",
            school: null,
            statLines: [`+${PASSIVE_DEFS.Insight.stats.magic_power}% Magic Power`],
            augment: null,
            ability: null,
        });
    });

    it("fine: two stat lines; crit chance is in points", () => {
        const text = formatPassive("KeenEye");
        expect(text.tierLabel).toBe("Fine passive");
        expect(text.color).toBe("#00dd00");
        const { critical_chance, crit_damage } = PASSIVE_DEFS.KeenEye.stats;
        expect(text.statLines).toEqual([
            `+${critical_chance} Crit Chance`,
            `+${crit_damage}% Crit Damage`,
        ]);
        expect(text.augment).toBeNull();
    });

    it("rare: stat + utility lines", () => {
        const text = formatPassive("IronWill");
        expect(text.tierLabel).toBe("Rare passive");
        expect(text.color).toBe("#0077ff");
        const { defence, cc_reduction } = PASSIVE_DEFS.IronWill.stats;
        expect(text.statLines).toEqual([`+${defence}% Defence`, `+${cc_reduction}% CC Reduction`]);
    });

    it("epic: stats, its school and the school augment", () => {
        const text = formatPassive("Kindling");
        expect(text.tierLabel).toBe("Epic passive");
        expect(text.color).toBe("#9900ff");
        expect(text.school).toBe("fire");
        expect(text.statLines).toEqual([
            `+${PASSIVE_DEFS.Kindling.stats.magic_power}% Magic Power`,
        ]);
        expect(text.augment).toBe(PASSIVE_DEFS.Kindling.effect);
        expect(text.ability).toBeNull();
    });

    it("legendary: its ability's school, the named augment and the ability", () => {
        const text = formatPassive("Explosive");
        expect(text.tierLabel).toBe("Legendary passive");
        expect(text.color).toBe("#ff9900");
        expect(text.school).toBe("fire");
        expect(text.statLines).toEqual([
            `+${PASSIVE_DEFS.Explosive.stats.magic_power}% Magic Power`,
        ]);
        expect(text.ability).toBe("Fireball");
        expect(text.augment).toBe(PASSIVE_DEFS.Explosive.effect);
    });

    it("every passive has a tier colour and at least one stat or augment line", () => {
        for (const id of PASSIVE_TYPES) {
            const text = formatPassive(id);
            expect(PASSIVE_TIER_COLOR[text.tier]).toBe(text.color);
            expect(text.statLines.length + (text.augment ? 1 : 0)).toBeGreaterThan(0);
        }
    });
});

describe("passiveStatLine", () => {
    it("signs whole percents and crit points", () => {
        expect(passiveStatLine("health_max", 6)).toBe("+6% Max Health");
        expect(passiveStatLine("critical_chance", 2)).toBe("+2 Crit Chance");
        expect(passiveStatLine("speed", -5)).toBe("−5% Speed");
    });
});

describe("passivePickerOrder", () => {
    it("sorts legendary → common, then by name", () => {
        const ids: PassiveType[] = [
            "Brawn",
            "Kindling",
            "Vigor",
            "Explosive",
            "IronWill",
            "KeenEye",
            "GlacialSpike",
            "Assassin",
            "Devotion",
        ];
        expect(passivePickerOrder(ids)).toEqual([
            "Explosive",
            "GlacialSpike",
            "Devotion",
            "Kindling",
            "Assassin",
            "IronWill",
            "KeenEye",
            "Brawn",
            "Vigor",
        ]);
        // Pure: the input is untouched.
        expect(ids[0]).toBe("Brawn");
    });
});

describe("unlockedPassiveSlots", () => {
    it("opens all 5 slots until the level rule lands (F8)", () => {
        expect(unlockedPassiveSlots()).toBe(ABILITY_SLOTS);
    });
});
