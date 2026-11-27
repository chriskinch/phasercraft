import { describe, it, expect } from "vitest";
import { PASSIVE_TYPES } from "@/types/game";
import type { PassiveType } from "@/types/game";
import {
    comparePassivesByTier,
    passiveArcanumHint,
    passiveAugmentText,
    passiveDispelYieldText,
    passiveKindLabel,
    passiveStatLine,
    passiveStatLines,
    passiveTotalLabel,
    passiveTotalValue,
    PASSIVE_STAT_LABELS,
} from "./passiveText";

describe("passiveStatLines", () => {
    it("formats percent stats, crit chance in points and cost as a reduction", () => {
        expect(passiveStatLines("Brawn")).toEqual(["+5% Attack power"]);
        expect(passiveStatLines("KeenEye")).toEqual(["+3 Crit chance", "+10% Crit damage"]);
        expect(passiveStatLines("Thrift")).toEqual(["−5% Resource cost", "+3% Max resource"]);
        expect(passiveStatLine("cc_reduction", 15)).toBe("+15% CC reduction");
    });

    it("has a label for every stat any passive raises", () => {
        for (const id of PASSIVE_TYPES) {
            expect(passiveStatLines(id).length).toBeGreaterThan(0);
            for (const line of passiveStatLines(id)) expect(line).not.toMatch(/undefined|_/);
        }
        expect(Object.values(PASSIVE_STAT_LABELS).every(Boolean)).toBe(true);
    });
});

describe("passiveTotalLabel / passiveTotalValue (Character screen)", () => {
    it("labels like the stat rows, with CC in capitals", () => {
        expect(passiveTotalLabel("cooldown_reduction")).toBe("cooldown reduction");
        expect(passiveTotalLabel("cc_reduction")).toBe("CC reduction");
    });

    it("signs the gains, not the reductions or amounts", () => {
        expect(passiveTotalValue("cooldown_reduction", 6)).toBe("6%");
        expect(passiveTotalValue("lifesteal", 3)).toBe("3%");
        expect(passiveTotalValue("cost_reduction", 5)).toBe("5%");
        expect(passiveTotalValue("crit_damage", 30)).toBe("+30%");
        expect(passiveTotalValue("effect_duration", 15)).toBe("+15%");
        expect(passiveTotalValue("resource_max", 12.345)).toBe("+12.35%");
        expect(passiveTotalValue("crit_damage", -10)).toBe("-10%");
    });
});

describe("passiveKindLabel / passiveAugmentText", () => {
    it("names the tier", () => {
        expect(passiveKindLabel("Vigor")).toBe("Common passive");
        expect(passiveKindLabel("Kindling")).toBe("Epic passive");
        expect(passiveKindLabel("Explosive")).toBe("Legendary passive");
    });

    it("has no augment for stat passives, the effect for epics, ability + effect for legendaries", () => {
        expect(passiveAugmentText("KeenEye")).toBeNull();
        expect(passiveAugmentText("Kindling")).toEqual({
            ability: null,
            text: expect.stringMatching(/^Fire spell hits/),
        });
        expect(passiveAugmentText("Explosive")).toEqual({
            ability: "Fireball",
            text: "Explodes on impact for 60% splash.",
        });
    });
});

describe("comparePassivesByTier", () => {
    it("sorts legendary → common, then by name", () => {
        const ids: PassiveType[] = [
            "Vigor",
            "Kindling",
            "Brawn",
            "KeenEye",
            "Explosive",
            "Radiance",
        ];
        expect([...ids].sort(comparePassivesByTier)).toEqual([
            "Explosive",
            "Kindling",
            "Radiance",
            "KeenEye",
            "Brawn",
            "Vigor",
        ]);
    });
});

describe("passiveDispelYieldText / passiveArcanumHint", () => {
    it("lists the tier's components, then its random specials", () => {
        expect(passiveDispelYieldText("Brawn")).toBe("2 Cloth");
        expect(passiveDispelYieldText("Thrift")).toBe("3 Cloth, 2 Bone");
        expect(passiveDispelYieldText("Spite")).toBe("4 Cloth, 2 Ichor");
        expect(passiveDispelYieldText("Kindling")).toBe("4 Ichor, 1 random special");
        expect(passiveDispelYieldText("Explosive")).toBe("6 Ichor, 3 random specials");
    });

    it("names the specials actually rolled, grouping repeats", () => {
        expect(passiveDispelYieldText("Kindling", ["ember-core"])).toBe("4 Ichor, 1 Ember Core");
        expect(
            passiveDispelYieldText("Explosive", ["frost-shard", "ember-core", "frost-shard"])
        ).toBe("6 Ichor, 2 Frost Shard, 1 Ember Core");
        expect(passiveDispelYieldText("Brawn", [])).toBe("2 Cloth");
    });

    it("says passives don't merge and what a dispel gives", () => {
        expect(passiveArcanumHint("Brawn")).toBe("Passives don't merge. Dispel it for parts.");
        expect(passiveArcanumHint("Radiance")).toBe(
            "Passives don't merge. Dispel it for parts and a special."
        );
        expect(passiveArcanumHint("Explosive")).toBe(
            "Passives don't merge. Dispel it for parts and 3 specials."
        );
    });
});
