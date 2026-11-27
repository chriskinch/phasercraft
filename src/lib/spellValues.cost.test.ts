// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { SPELL_DEFS } from "@/types/game";
import type { PlayerStats } from "@/types/game";
import { NO_SCHOOL_BONUSES } from "./augments";
import { formatSeconds, spellPreview } from "./spellValues";

// Passives S3 (#904): spellPreview carries the cast cost and cooldown with the
// passives' cost / cooldown reductions, for the ability card and scroll tooltip.

const stats: PlayerStats = { magic_power: 100, attack_power: 100 };
const preview = (resource: string, mods = {}) =>
    spellPreview("Rewind", 1, stats, stats, resource, NO_SCHOOL_BONUSES, mods);

describe("spellPreview cost / cooldown", () => {
    afterEach(() => {
        delete SPELL_DEFS.Fireball.alternate;
    });

    it("shows the def's cost and cooldown in the resource with no passives", () => {
        const def = SPELL_DEFS.Rewind;
        expect(preview("mana")).toMatchObject({ cost: def.cost.mana, cooldown: def.cooldown });
        expect(preview("rage")).toMatchObject({ cost: def.cost.rage, cooldown: def.cooldown });
        expect(preview("energy")).toMatchObject({
            cost: def.cost.energy,
            cooldown: def.energyCooldown,
        });
        expect(spellPreview("Rewind", 1, stats)).toMatchObject({
            cost: def.cost.mana,
            cooldown: def.cooldown,
        });
    });

    it("reflects the passives' cost and cooldown reductions", () => {
        const mods = { cost_reduction: 5, cooldown_reduction: 6 };
        // Rewind: 80 mana / 30 rage, 30 s.
        expect(preview("mana", mods)).toMatchObject({ cost: 76 });
        expect(preview("rage", mods)).toMatchObject({ cost: 28 }); // 28.5
        expect(preview("mana", mods).cooldown).toBeCloseTo(28.2);
        expect(preview("mana", { cooldown_reduction: 200 }).cooldown).toBe(0);
    });

    it("covers a two-state slot's alternate state", () => {
        SPELL_DEFS.Fireball.alternate = {
            name: "Test Command",
            icon_name: "icon_0000_test",
            cost: { rage: 5, mana: 20, energy: 10 },
            cooldown: 5,
            energyCooldown: 0,
            targetKind: "enemy",
        };
        const mods = { cost_reduction: 10, cooldown_reduction: 10 };
        const result = spellPreview("Fireball", 1, stats, stats, "mana", NO_SCHOOL_BONUSES, mods);
        expect(result.alternate).toEqual({ cost: 18, cooldown: 4.5 });
        expect(spellPreview("Rewind", 1, stats).alternate).toBeUndefined();
    });
});

describe("formatSeconds", () => {
    it("keeps whole seconds and shows a reduced one to two decimals", () => {
        expect(formatSeconds(30)).toBe("30");
        expect(formatSeconds(28.2)).toBe("28.2");
        expect(formatSeconds(1.88)).toBe("1.88");
        expect(formatSeconds(2 * 0.94 * 0.94)).toBe("1.77");
    });
});
