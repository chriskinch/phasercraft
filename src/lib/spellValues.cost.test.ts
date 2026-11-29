// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { ABILITY_SLOTS, SPELL_DEFS } from "@/types/game";
import type { PassiveType, PlayerStats, SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import { NO_SCHOOL_BONUSES, schoolBonuses } from "./augments";
import { resolvePassives, type PassiveResolverInput } from "./passives";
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

// Resonance (#907): arcane spells cost 15% less, through the S3 cost seam
// (exact school); it stacks additively with the passives' cost_reduction.
describe("spellPreview cost with Resonance", () => {
    const input = (character: string, ...passives: PassiveType[]): PassiveResolverInput => ({
        character: character as PlayerName,
        ascension: null,
        abilityLoadout: Array<null>(ABILITY_SLOTS).fill(null),
        passiveLoadout: [...passives, ...Array<null>(ABILITY_SLOTS - passives.length).fill(null)],
        learnedPassives: passives,
    });
    const costOf = (spell: SpellType, game: PassiveResolverInput, resource = "mana") => {
        const { augments, mods } = resolvePassives(game);
        return spellPreview(
            spell,
            1,
            stats,
            stats,
            resource,
            schoolBonuses(augments, SPELL_DEFS[spell].school),
            mods
        ).cost;
    };

    it("cuts an arcane spell's cost 15% in each resource, rounded down", () => {
        // Barrier (ManaShield, arcane): 70 mana / 30 rage / 40 energy.
        const mage = input("Mage", "Resonance");
        expect(costOf("ManaShield", input("Mage"))).toBe(70);
        expect(costOf("ManaShield", mage)).toBe(59); // 59.5
        expect(costOf("ManaShield", mage, "rage")).toBe(25); // 25.5
        expect(costOf("ManaShield", mage, "energy")).toBe(34);
    });

    it("stacks with Thrift's cost_reduction as one 20% cut", () => {
        expect(costOf("ManaShield", input("Mage", "Resonance", "Thrift"))).toBe(56);
    });

    it.each<SpellType>(["Fireball", "Frostbolt", "Rewind", "ForkedBolt", "SearingRay", "Verdict"])(
        "leaves non-arcane and combo-school %s unchanged",
        (spell) => {
            expect(costOf(spell, input("Mage", "Resonance"))).toBe(SPELL_DEFS[spell].cost.mana);
        }
    );

    it("is off when inactive: a Cleric has no arcane school", () => {
        expect(costOf("ManaShield", input("Cleric", "Resonance"))).toBe(70);
    });
});

// Hunger (#917): dark health costs −25% (the one health-cost cut), on the card
// as in combat; the resource restored is unchanged.
describe("spellPreview health cost with Hunger", () => {
    const input = (character: string, ...passives: PassiveType[]): PassiveResolverInput => ({
        character: character as PlayerName,
        ascension: null,
        abilityLoadout: Array<null>(ABILITY_SLOTS).fill(null),
        passiveLoadout: [...passives, ...Array<null>(ABILITY_SLOTS - passives.length).fill(null)],
        learnedPassives: passives,
    });
    const rowsOf = (game: PassiveResolverInput, level: 1 | 2 | 3 = 1) => {
        const { augments, mods } = resolvePassives(game);
        const bonuses = schoolBonuses(augments, SPELL_DEFS.BloodFurnace.school);
        const { rows } = spellPreview("BloodFurnace", level, stats, stats, "mana", bonuses, mods);
        return Object.fromEntries(rows.map((row) => [row.label, row.value]));
    };

    it("shows Blood Furnace's health spent ×0.75, mana restored unchanged", () => {
        const base = rowsOf(input("Occultist"));
        const hunger = rowsOf(input("Occultist", "Hunger"));
        expect(base["Health spent"]).toBe(18);
        expect(hunger["Health spent"]).toBe(13.5);
        expect(hunger["Resource restored"]).toBe(base["Resource restored"]);
        for (const level of [2, 3] as const) {
            expect(rowsOf(input("Occultist", "Hunger"), level)["Health spent"]).toBeCloseTo(
                rowsOf(input("Occultist"), level)["Health spent"]! * 0.75
            );
        }
    });

    it("is off when inactive: a Mage has no dark school", () => {
        expect(rowsOf(input("Mage", "Hunger"))["Health spent"]).toBe(18);
    });

    it("never cuts health costs through cost_reduction (Thrift, Resonance)", () => {
        const { augments } = resolvePassives(input("Occultist"));
        const bonuses = { ...schoolBonuses(augments, "dark"), costReductionPct: 50 };
        const { rows } = spellPreview("BloodFurnace", 1, stats, stats, "mana", bonuses, {
            cost_reduction: 50,
        });
        expect(rows.find((row) => row.label === "Health spent")?.value).toBe(18);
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
