// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { ABILITY_SLOTS, SPELL_DEFS, SPELL_TYPES, SPELL_LEVELS } from "@/types/game";
import type { PassiveType, PlayerStats, SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import { AUGMENT_PARAMS, NO_SCHOOL_BONUSES, schoolBonuses } from "./augments";
import type { AugmentId } from "@/types/augments";
import { resolvePassives, withPassiveStats, type PassiveResolverInput } from "./passives";
import {
    SPELL_VALUES,
    entangleHotTicks,
    explosiveSplash,
    formatPreviewRow,
    nextPreviewRows,
    scaledSpellValue,
    twinFlameDamage,
    spellPreview,
    type SpellPreview,
} from "./spellValues";
import { resolveEffectBonuses } from "./effectBonuses";

const ABILITY_SLOT_FILL: null[] = Array<null>(ABILITY_SLOTS - 1).fill(null);

const stats: PlayerStats = {
    attack_power: 100,
    magic_power: 100,
    attack_speed: 2,
    speed: 100,
    health_regen_value: 10,
    resource_regen_value: 10,
    health_max: 1000,
};
// Independent expected values at 100 power. Each row lists the actual amount
// at L1/L2/L3, rather than deriving expected results from the production curve.
const expected: Record<SpellType, Record<string, readonly [number, number, number]>> = {
    Rewind: {
        "Rewind window": [4, 5, 6],
        Duration: [6, 6, 6],
        "Bonus attack power": [10, 15, 20],
        "Bonus magic power": [10, 15, 20],
        "Bonus health": [0, 25, 50],
    },
    Absolution: { Damage: [130, 175.5, 234], Healing: [370, 499.5, 666] },
    AimedShot: { Damage: [210, 283.5, 378] },
    BattleStomp: { Damage: [48, 64.8, 86.4], Stun: [1.5, 1.5, 1.5] },
    BloodFurnace: {
        Duration: [5, 5, 5],
        "Health spent": [18, 18, 18],
        "Resource restored": [18, 21.6, 25.2],
        "Tick interval": [0.5, 0.5, 0.5],
    },
    Charge: { Damage: [50, 67.5, 90], Stun: [1, 1, 1] },
    Consecration: {
        Damage: [8, 10.8, 14.4],
        Healing: [20, 27, 36],
        Lasts: [15, 15, 15],
        "Tick interval": [1, 1, 1],
    },
    Doom: { Damage: [370, 499.5, 666], Duration: [6, 6, 6], "Mana refund": [40, 40, 40] },
    GlassSpire: {
        Damage: [50, 67.5, 90],
        Lasts: [8, 10, 12],
        Range: [250, 250, 250],
        "Fire interval": [1, 1, 1],
    },
    EarthShield: { Damage: [30, 40.5, 54], Lasts: [20, 20, 20], Charges: [8, 8, 8] },
    Enrage: {
        Duration: [5, 5, 5],
        "Crit chance": [10, 13.5, 18],
        "Attack power": [20, 27, 36],
        "Health regen": [10, 13.5, 18],
        "Health regen interval": [-0.25, -0.25, -0.25],
    },
    Enfeeble: { Duration: [10, 13.5, 18], "Target damage": [-90, -90, -90] },
    Miasma: {
        Duration: [4, 4, 4],
        Lasts: [6, 7.2, 8.4],
        Poison: [12, 16.2, 21.6],
    },
    Faith: { Healing: [50, 67.5, 90], Duration: [10, 10, 10], "Tick interval": [2, 2, 2] },
    Fireball: { Damage: [100, 135, 180] },
    Focus: {
        Duration: [6, 8.1, 10.8],
        "Crit chance": [15, 20.25, 27],
        "Attack interval": [-0.5, -0.5, -0.5],
    },
    Frostbolt: { Damage: [80, 108, 144], Duration: [7, 7, 7], "Target speed": [-50, -50, -50] },
    Undertow: {
        Damage: [50, 67.5, 90],
        Duration: [3, 4.05, 5.4],
        Radius: [120, 138, 156],
        Slow: [40, 40, 40],
    },
    Eruption: { Damage: [130, 175.5, 234], Burn: [5, 6.75, 9], "Burn duration": [2, 2, 2] },
    ForkedBolt: { Damage: [130, 175.5, 234], Jumps: [2, 2, 3] },
    Entangle: { Damage: [30, 30, 30], Root: [3, 4.05, 5.4], Healing: [16, 21.6, 28.8] },
    GraniteSigil: {
        "Shield gain": [20, 20, 20],
        Duration: [8, 10, 12],
        Defence: [500, 675, 900],
        "Self speed": [-15, -15, -15],
    },
    SecondDawn: {
        Duration: [10, 13.5, 18],
        Healing: [350, 472.5, 630],
        Damage: [50, 67.5, 90],
        Radius: [60, 60, 60],
    },
    SearingRay: {
        Damage: [50, 67.5, 90],
        Duration: [3, 3, 3],
        "Tick interval": [0.5, 0.5, 0.5],
        "Beam length": [230, 230, 230],
    },
    Harmony: { Duration: [10, 10, 10], "Life steal": [20, 27, 36] },
    Heal: { Healing: [310, 418.5, 558] },
    Immolate: {
        Damage: [50, 67.5, 90],
        Duration: [5, 6, 7],
        Burn: [20, 27, 36],
        "Total burn": [200, 324, 504],
    },
    Invocation: {
        Duration: [5, 5, 5],
        "Resource restored": [40, 48, 56],
    },
    ManaShield: { Shield: [270, 364.5, 486] },
    Multishot: { Damage: [70, 94.5, 126] },
    PowerInfusion: {
        Duration: [15, 15, 15],
        "Crit chance": [10, 13.5, 18],
        "Attack power": [20, 27, 36],
        "Magic power": [20, 27, 36],
        "Move speed": [10, 13.5, 18],
        "Resource restored": [2, 2.7, 3.6],
    },
    Petrify: { Stun: [4, 5.4, 7.2] },
    RaiseUndead: { Duration: [30, 30, 30], "Minion stats": [50, 60, 70] },
    RimeAegis: {
        Shield: [330, 445.5, 594],
        Duration: [10, 10, 10],
        "Attacker slow": [-30, -34.5, -39],
        "Attacker attack speed": [-50, -50, -50],
        "Slow lasts": [4, 4, 4],
    },
    Retaliation: { Duration: [5, 6.25, 7.5], "Reflect / reduce": [50, 65, 80] },
    SanguinePact: {
        "Healing received": [50, 50, 50],
        Duration: [10, 10, 10],
        "Health cost": [20, 20, 20],
        "Life steal": [20, 20, 20],
        "Attack power": [40, 54, 72],
        "Magic power": [40, 54, 72],
    },
    Shatter: { Damage: [90, 121.5, 162], "Control bonus": [50, 60, 70] },
    SiphonSoul: {
        Damage: [5, 6.75, 9],
        Healing: [5, 6.75, 9],
        Duration: [5, 5, 5],
        "Particle interval": [0.15, 0.15, 0.15],
    },
    Smite: { Damage: [70, 94.5, 126], Healing: [40, 54, 72] },
    SnareTrap: {
        Damage: [20, 27, 36],
        Bleed: [50, 67.5, 90],
        "Bleed duration": [5, 5, 5],
        "Tick interval": [1, 1, 1],
        Root: [6, 8.1, 10.8],
        Lasts: [20, 20, 20],
    },
    SummonBeast: {
        "Command duration": [3, 3.75, 4.5],
        "Pet attack power": [40, 50, 60],
        "Pet max health": [200, 200, 200],
        "Command attack power": [15, 19.5, 24],
        "Command attack interval": [-15, -19.5, -24],
    },
    RaiseThrall: {
        Lasts: [120, 120, 120],
        "Thrall attack power": [60, 81, 108],
        "Thrall max health": [2000, 2700, 3600],
        "Aura slow": [-15, -15, -15],
        "Aura weaken": [-10, -10, -10],
    },
    Veilstep: {
        "Base damage": [150, 150, 150],
        Duration: [3, 4.05, 5.4],
        "Damage per bane": [50, 50, 50],
        "Crit chance per bane": [10, 10, 10],
    },
    Verdict: { Damage: [250, 337.5, 450], Stun: [1, 1.25, 1.5] },
    Whirlwind: { Damage: [74, 99.9, 133.2] },
};

describe("spell previews", () => {
    it.each(SPELL_TYPES)("calculates every effect of %s at all three levels", (spell) => {
        for (const level of SPELL_LEVELS) {
            const { rows } = spellPreview(spell, level, stats);
            expect(rows.map((row) => row.label).sort()).toEqual(
                Object.keys(expected[spell]).sort()
            );
            for (const row of rows)
                expect(row.value).toBeCloseTo(expected[spell][row.label]![level - 1]!);
        }
    });
    it("uses the correct scaling stat and keeps flat trap damage independent", () => {
        const physical = { attack_power: 100, magic_power: 0 };
        expect(spellPreview("AimedShot", 1, physical).rows[0]!.value).toBe(210);
        expect(spellPreview("Fireball", 1, physical).rows[0]!.value).toBe(45);
        expect(
            spellPreview("SnareTrap", 3, { magic_power: 99999, attack_power: 99999 }).rows[0]!.value
        ).toBe(36);
    });
    it("resolves buffs against base stats rather than already buffed stats", () => {
        const preview = spellPreview(
            "Enrage",
            2,
            { attack_power: 1000 },
            { attack_power: 100, health_regen_value: 10 }
        );
        expect(preview.rows.find((r) => r.label === "Attack power")?.value).toBe(27);
    });
    it("previews without RNG or state mutation, including missing stats", () => {
        const random = vi.spyOn(Math, "random").mockImplementation(() => {
            throw new Error("preview used RNG");
        });
        try {
            for (const spell of SPELL_TYPES)
                for (const level of SPELL_LEVELS) {
                    const preview = spellPreview(
                        spell,
                        level,
                        Object.freeze({}),
                        Object.freeze({})
                    );
                    expect(preview.rows.every((r) => Number.isFinite(r.value))).toBe(true);
                }
            expect(random).not.toHaveBeenCalled();
        } finally {
            random.mockRestore();
        }
    });
    it("labels periodic and target-dependent effects without promising totals", () => {
        expect(spellPreview("Verdict", 1, stats).notes).toContain(
            "Deals 30% more damage against weakened targets."
        );
        expect(spellPreview("Consecration", 1, stats).rows[0]!.unit).toBe("per target / tick");
        expect(
            spellPreview("ForkedBolt", 1, stats).rows.find((r) => r.label === "Jumps")?.unit
        ).toBe("jumps");
        expect(
            spellPreview("SiphonSoul", 1, stats).rows.find((r) => r.label === "Healing")?.unit
        ).toBe("HP per returning particle");
        expect(spellPreview("Whirlwind", 1, stats).notes).toContain(
            "Per-target damage falls above 5 targets."
        );
        // Lacerate's bleed is on the card only while the augment is active.
        expect(
            spellPreview("Whirlwind", 1, stats, stats, "mana", undefined, undefined, ["lacerate"])
                .notes
        ).toContain("Each hit applies a bleed stack (up to 5).");
        expect(spellPreview("Whirlwind", 1, stats).notes.join(" ")).not.toContain("bleed");
        // Cyclone: +1 s on Whirlwind's cooldown, before the passives' % cut.
        expect(spellPreview("Whirlwind", 1, stats).cooldown).toBe(2);
        const cyclone = (mods = {}) =>
            spellPreview("Whirlwind", 1, stats, stats, "mana", undefined, mods, ["cyclone"]);
        expect(cyclone().cooldown).toBe(3);
        expect(cyclone({ cooldown_reduction: 10 }).cooldown).toBeCloseTo(2.7);
        expect(
            spellPreview("Fireball", 1, stats, stats, "mana", undefined, undefined, ["cyclone"])
                .cooldown
        ).toBe(spellPreview("Fireball", 1, stats).cooldown);
        expect(spellPreview("EarthShield", 1, stats).rows.some((r) => r.label === "Shield")).toBe(
            false
        );
    });
    it("only shows changed next-level values", () => {
        const changes = nextPreviewRows(
            spellPreview("SnareTrap", 2, stats),
            spellPreview("SnareTrap", 3, stats)
        );
        expect(changes.map(formatPreviewRow)).toEqual([
            "Damage: 36 per hit",
            "Bleed: 90 over full duration",
            "Root: 10.8 s",
        ]);
        expect(
            nextPreviewRows(spellPreview("Enrage", 1, {}), spellPreview("Enrage", 2, {})).map(
                (r) => r.label
            )
        ).toEqual(["Crit chance"]);
        const current = spellPreview("Fireball", 1, stats);
        expect(nextPreviewRows(current, current)).toEqual([]);
    });
});

it("shows Second Dawn's complete heal, damage, radius and both detonation triggers", () => {
    const preview = spellPreview("SecondDawn", 1, stats);
    expect(preview.rows).toContainEqual({
        label: "Healing",
        value: 350,
        unit: "HP",
        signed: false,
    });
    expect(preview.rows).toContainEqual({
        label: "Damage",
        value: 50,
        unit: "per target",
        signed: false,
    });
    expect(preview.rows).toContainEqual({ label: "Radius", value: 60, unit: "px", signed: false });
    expect(preview.notes.join(" ")).toMatch(/lethal hit or on expiry/);
});

// Passives F7 (docs/specs/passives.md → Rules): estimates include the resolved
// passives. Stat % arrives through the stats (game.stats); school-wide bonuses
// through `schoolBonuses` for the spell's exact school.
describe("spell previews with passives", () => {
    const mage = (passives: PassiveType[]): PassiveResolverInput => ({
        character: "Mage" as PlayerName,
        ascension: null,
        abilityLoadout: [...ABILITY_SLOT_FILL, "Fireball"],
        passiveLoadout: passives,
        learnedPassives: passives,
    });
    // Inner Blaze declares its fire damage on the shared hook (#910).
    const params = AUGMENT_PARAMS;
    const row = (preview: SpellPreview, label: string) =>
        preview.rows.find((entry) => entry.label === label)?.value;

    it("matches the plain preview with no passives", () => {
        const input = mage([]);
        const augments = resolvePassives(input).augments;
        expect(
            spellPreview(
                "Fireball",
                1,
                withPassiveStats(stats, input),
                stats,
                "mana",
                schoolBonuses(augments, "fire", params)
            )
        ).toEqual(spellPreview("Fireball", 1, stats));
        expect(row(spellPreview("Fireball", 1, stats), "Damage")).toBe(100);
    });

    it("applies passive stat % through the stats", () => {
        // Insight: +5% magic power → 105 MP.
        const boosted = withPassiveStats(stats, mage(["Insight"]));
        expect(row(spellPreview("Fireball", 1, boosted, stats), "Damage")).toBeCloseTo(102.75);
    });

    it("applies a school-wide damage bonus with the stat %", () => {
        const input = mage(["Insight", "InnerBlaze"]);
        const augments = resolvePassives(input).augments;
        const preview = spellPreview(
            "Fireball",
            1,
            withPassiveStats(stats, input),
            stats,
            "mana",
            schoolBonuses(augments, SPELL_DEFS.Fireball.school, params)
        );
        expect(row(preview, "Damage")).toBeCloseTo(102.75 * 1.1);
    });

    it("leaves combo schools out: a fire bonus doesn't reach a flare spell", () => {
        const augments = resolvePassives(mage(["InnerBlaze"])).augments;
        const bonuses = schoolBonuses(augments, SPELL_DEFS.Immolate.school, params);
        expect(spellPreview("Immolate", 1, stats, stats, "mana", bonuses)).toEqual(
            spellPreview("Immolate", 1, stats)
        );
    });

    it("scales every damage row and nothing else", () => {
        const bonuses = { damagePct: 10 };
        const plain = spellPreview("Immolate", 2, stats);
        const boosted = spellPreview("Immolate", 2, stats, stats, "mana", bonuses);
        for (const label of ["Damage", "Burn", "Total burn"]) {
            expect(row(boosted, label), label).toBeCloseTo(row(plain, label)! * 1.1);
        }
        expect(row(boosted, "Duration")).toBe(row(plain, "Duration"));
        const trap = spellPreview("SnareTrap", 1, stats, stats, "mana", bonuses);
        const trapPlain = spellPreview("SnareTrap", 1, stats);
        expect(row(trap, "Bleed")).toBeCloseTo(row(trapPlain, "Bleed")! * 1.1);
        expect(row(trap, "Bleed duration")).toBe(row(trapPlain, "Bleed duration"));
        expect(row(spellPreview("Heal", 1, stats, stats, "mana", bonuses), "Healing")).toBe(
            row(spellPreview("Heal", 1, stats), "Healing")
        );
    });
});

// Deep Chill (#913): frost slows 40% stronger and 50% longer, through the
// shared slow seam; the slow-duration bonus adds to the effect-duration one.
describe("spell previews with Deep Chill", () => {
    const mage = (...passives: PassiveType[]): PassiveResolverInput => ({
        character: "Mage" as PlayerName,
        ascension: null,
        abilityLoadout: [...ABILITY_SLOT_FILL, "Frostbolt"],
        passiveLoadout: passives,
        learnedPassives: passives,
    });
    const row = (preview: SpellPreview, label: string) =>
        preview.rows.find((entry) => entry.label === label)?.value;
    const preview = (spell: SpellType, input: PassiveResolverInput, level: 1 | 2 | 3 = 1) =>
        spellPreview(spell, level, stats, stats, "mana", {
            ...schoolBonuses(resolvePassives(input).augments, SPELL_DEFS[spell].school),
            ...resolveEffectBonuses(input),
        });

    it("shows Frostbolt's slow 40% stronger and 50% longer", () => {
        for (const level of SPELL_LEVELS) {
            const chilled = preview("Frostbolt", mage("DeepChill"), level);
            expect(row(chilled, "Target speed"), `L${level}`).toBeCloseTo(-70);
            expect(row(chilled, "Duration"), `L${level}`).toBeCloseTo(10.5);
        }
        // Damage is untouched (Deep Chill's +10% MP arrives through the stats).
        expect(row(preview("Frostbolt", mage("DeepChill")), "Damage")).toBe(
            row(spellPreview("Frostbolt", 1, stats), "Damage")
        );
    });

    it("adds the slow-duration bonus to effect duration (Patience: 7 s × 1.65)", () => {
        expect(row(preview("Frostbolt", mage("DeepChill", "Patience")), "Duration")).toBeCloseTo(
            11.55
        );
    });

    it("is off when inactive: a Ranger has no frost school", () => {
        const ranger = { ...mage("DeepChill"), character: "Ranger" as PlayerName };
        expect(preview("Frostbolt", ranger)).toEqual(spellPreview("Frostbolt", 1, stats));
    });

    it.each<SpellType>(["RimeAegis", "Undertow", "Shatter", "Fireball"])(
        "leaves combo-school and non-frost %s unchanged",
        (spell) => {
            expect(preview(spell, mage("DeepChill"))).toEqual(spellPreview(spell, 1, stats));
        }
    );
});

// Rootbound (#915): earth roots last 30% longer (the shared root seam, added to
// the effect-duration bonus) and earth summons have +20% attack power and max
// health (the summon stats bonus), as in combat.
describe("spell previews with Rootbound", () => {
    const caster = (character: PlayerName, ...passives: PassiveType[]): PassiveResolverInput => ({
        character,
        ascension: null,
        abilityLoadout: [...ABILITY_SLOT_FILL, "SnareTrap"],
        passiveLoadout: passives,
        learnedPassives: passives,
    });
    const ranger = (...passives: PassiveType[]) => caster("Ranger" as PlayerName, ...passives);
    const row = (preview: SpellPreview, label: string) =>
        preview.rows.find((entry) => entry.label === label)?.value;
    const preview = (spell: SpellType, input: PassiveResolverInput, level: 1 | 2 | 3 = 1) =>
        spellPreview(spell, level, stats, stats, "mana", {
            ...schoolBonuses(resolvePassives(input).augments, SPELL_DEFS[spell].school),
            ...resolveEffectBonuses(input),
        });

    it("shows Snare Trap's root 30% longer, leaving its bleed and damage alone", () => {
        for (const level of SPELL_LEVELS) {
            const base = spellPreview("SnareTrap", level, stats);
            const rooted = preview("SnareTrap", ranger("Rootbound"), level);
            expect(row(rooted, "Root"), `L${level}`).toBeCloseTo(row(base, "Root")! * 1.3);
            for (const label of ["Damage", "Bleed", "Bleed duration", "Lasts"]) {
                expect(row(rooted, label), `${label} L${level}`).toBe(row(base, label));
            }
        }
    });

    it("adds the root bonus to effect duration (Patience: 6 s × 1.45)", () => {
        expect(row(preview("SnareTrap", ranger("Rootbound", "Patience")), "Root")).toBeCloseTo(8.7);
    });

    it("shows Summon Beast's pet with 20% more attack power and max health", () => {
        const base = spellPreview("SummonBeast", 1, stats);
        const rooted = preview("SummonBeast", ranger("Rootbound"));
        expect(row(rooted, "Pet attack power")).toBeCloseTo(row(base, "Pet attack power")! * 1.2);
        expect(row(rooted, "Pet max health")).toBeCloseTo(240);
        expect(row(rooted, "Command attack power")).toBe(row(base, "Command attack power"));
    });

    it("is off when inactive: a Warrior has no earth school", () => {
        const warrior = caster("Warrior" as PlayerName, "Rootbound");
        for (const spell of ["SnareTrap", "SummonBeast"] as const) {
            expect(preview(spell, warrior)).toEqual(spellPreview(spell, 1, stats));
        }
    });

    it.each<SpellType>(["Entangle", "Petrify", "RaiseThrall", "RaiseUndead", "EarthShield"])(
        "leaves combo-school, non-earth and non-root/summon %s unchanged",
        (spell) => {
            expect(preview(spell, ranger("Rootbound"))).toEqual(spellPreview(spell, 1, stats));
        }
    );
});

// Inner Blaze (#910): fire boons last 25% longer (whole ticks for a ticking
// boon, adding to the effect-duration bonus) and fire damage is +10%, through
// the shared boon seam (`durationBoon`) and the school damage bonus.
describe("spell previews with Inner Blaze", () => {
    const fireSpells: SpellType[] = ["Fireball", "Consecration", "Enrage", "PowerInfusion"];
    const caster = (
        passives: PassiveType[],
        character: PlayerName = "Mage"
    ): PassiveResolverInput => ({
        character,
        ascension: null,
        abilityLoadout: [...ABILITY_SLOT_FILL, null],
        passiveLoadout: passives,
        learnedPassives: passives,
    });
    const row = (preview: SpellPreview, label: string) =>
        preview.rows.find((entry) => entry.label === label)?.value;
    const preview = (spell: SpellType, input: PassiveResolverInput, level: 1 | 2 | 3 = 1) =>
        spellPreview(spell, level, stats, stats, "mana", {
            ...schoolBonuses(resolvePassives(input).augments, SPELL_DEFS[spell].school),
            ...resolveEffectBonuses(input),
        });
    const blaze = caster(["InnerBlaze"]);

    it("tags every boon spell for the boon seam, and only those", () => {
        const boons = SPELL_TYPES.filter((spell) => "durationBoon" in SPELL_VALUES[spell]);
        expect(boons.sort()).toEqual(
            [
                "Enrage",
                "Focus",
                "GraniteSigil",
                "Harmony",
                "Invocation",
                "PowerInfusion",
                "Retaliation",
                "Rewind",
                "SanguinePact",
                "SecondDawn",
                "Veilstep",
            ].sort()
        );
    });

    it("shows fire boons 25% longer: exact when non-ticking", () => {
        expect(row(preview("Enrage", blaze), "Duration")).toBeCloseTo(6.25);
        expect(row(preview("Retaliation", blaze), "Duration")).toBeCloseTo(6.25);
        // Retaliation's duration scales by level (×1.5 at L3): 7.5 s → 9.375 s.
        expect(row(preview("Retaliation", blaze, 3), "Duration")).toBeCloseTo(9.375);
    });

    it("rounds a ticking fire boon up to whole ticks: Power Infusion 15 s / 1 s → 19 s", () => {
        // 15 × 1.25 = 18.75 s → 19 ticks.
        expect(row(preview("PowerInfusion", blaze), "Duration")).toBe(19);
    });

    it("adds to the effect-duration bonus (Patience +15%): one extension", () => {
        const both = caster(["InnerBlaze", "Patience"]);
        expect(row(preview("Enrage", both), "Duration")).toBeCloseTo(7);
        // 15 × 1.40 = 21 s, already whole ticks.
        expect(row(preview("PowerInfusion", both), "Duration")).toBe(21);
    });

    it("shows fire damage +10% and leaves healing alone", () => {
        for (const spell of ["Fireball", "Consecration"] as const) {
            expect(row(preview(spell, blaze), "Damage"), spell).toBeCloseTo(
                row(spellPreview(spell, 1, stats), "Damage")! * 1.1
            );
        }
        expect(row(preview("Consecration", blaze), "Healing")).toBe(
            row(spellPreview("Consecration", 1, stats), "Healing")
        );
    });

    it.each<SpellType>(["SanguinePact", "Immolate", "Focus", "Rewind", "Smite", "Frostbolt"])(
        "leaves combo-school and non-fire %s unchanged",
        (spell) => {
            expect(preview(spell, blaze)).toEqual(spellPreview(spell, 1, stats));
        }
    );

    it("is off when inactive: a Ranger has no fire school", () => {
        const ranger = caster(["InnerBlaze"], "Ranger" as PlayerName);
        for (const spell of fireSpells) {
            expect(preview(spell, ranger), spell).toEqual(spellPreview(spell, 1, stats));
        }
    });
});

// Passives S2 (docs/specs/passives.md → Rules): estimates include the effect
// bonuses: healing done and shield strength on healing / shield rows, effect
// duration on applied boons, DoTs/HoTs and CC, rounded to whole ticks as combat is.
describe("spell previews with effect bonuses", () => {
    const cleric = (...passives: PassiveType[]): PassiveResolverInput => ({
        character: "Cleric" as PlayerName,
        ascension: null,
        abilityLoadout: [...ABILITY_SLOT_FILL, null],
        passiveLoadout: passives,
        learnedPassives: passives,
    });
    const row = (preview: SpellPreview, label: string) =>
        preview.rows.find((entry) => entry.label === label)?.value;
    const preview = (spell: SpellType, ...passives: PassiveType[]) =>
        spellPreview(spell, 1, stats, stats, "mana", resolveEffectBonuses(cleric(...passives)));

    it("matches the plain preview with none of the bonuses", () => {
        for (const spell of SPELL_TYPES) {
            expect(preview(spell), spell).toEqual(spellPreview(spell, 1, stats));
        }
    });

    it("scales heals with healing done (Sanctity) and nothing else", () => {
        for (const [spell, label] of [
            ["Heal", "Healing"],
            ["Smite", "Healing"],
            ["Faith", "Healing"],
            ["Absolution", "Healing"],
            ["Consecration", "Healing"],
            ["SecondDawn", "Healing"],
            ["SiphonSoul", "Healing"],
        ] as const) {
            const plain = row(spellPreview(spell, 1, stats), label)!;
            expect(row(preview(spell, "Sanctity"), label), spell).toBeCloseTo(plain * 1.15);
        }
        expect(row(preview("Smite", "Sanctity"), "Damage")).toBe(
            row(spellPreview("Smite", 1, stats), "Damage")
        );
        expect(row(preview("ManaShield", "Sanctity"), "Shield")).toBe(
            row(spellPreview("ManaShield", 1, stats), "Shield")
        );
    });

    it("scales shields with shield strength (Aegis Lore)", () => {
        for (const spell of ["ManaShield", "RimeAegis"] as const) {
            const plain = row(spellPreview(spell, 1, stats), "Shield")!;
            expect(row(preview(spell, "AegisLore"), "Shield"), spell).toBeCloseTo(plain * 1.15);
        }
        expect(row(preview("Heal", "AegisLore"), "Healing")).toBe(
            row(spellPreview("Heal", 1, stats), "Healing")
        );
    });

    it("extends non-ticking boons and CC exactly (Patience)", () => {
        expect(row(preview("Enrage", "Patience"), "Duration")).toBeCloseTo(5.75);
        expect(row(preview("Frostbolt", "Patience"), "Duration")).toBeCloseTo(8.05);
        expect(row(preview("Petrify", "Patience"), "Stun")).toBeCloseTo(4.6);
        expect(row(preview("RimeAegis", "Patience"), "Slow lasts")).toBeCloseTo(4.6);
        expect(row(preview("Enrage", "LingeringArts"), "Duration")).toBeCloseTo(5.4);
    });

    it("rounds ticking effects up to whole ticks, as combat does", () => {
        // Immolate: 5 s / 0.5 s at +15% = 5.75 → 6 s, 12 ticks of burn.
        const immolate = preview("Immolate", "Patience");
        expect(row(immolate, "Duration")).toBe(6);
        expect(row(immolate, "Total burn")).toBeCloseTo(row(immolate, "Burn")! * 12);
        // Faith HoT: 10 s / 2 s at +8% = 10.8 → 12 s.
        expect(row(preview("Faith", "LingeringArts"), "Duration")).toBe(12);
        // Per-second boon: Power Infusion 15 s / 1 s at +8% = 16.2 → 17 s.
        expect(row(preview("PowerInfusion", "LingeringArts"), "Duration")).toBe(17);
        // Eruption's burn: 2 s / 0.5 s at +8% = 2.16 → 2.5 s.
        expect(row(preview("Eruption", "LingeringArts"), "Burn duration")).toBe(2.5);
        // Snare Trap's bleed: 5 s / 1 s at +15% = 5.75 → 6 s; per-tick damage kept.
        const trap = preview("SnareTrap", "Patience");
        expect(row(trap, "Bleed duration")).toBe(6);
        expect(row(trap, "Bleed")).toBeCloseTo(
            row(spellPreview("SnareTrap", 1, stats), "Bleed")! * 1.2
        );
        // Consecration's zone: 15 s / 1 s at +15% = 17.25 → 18 s.
        expect(row(preview("Consecration", "Patience"), "Lasts")).toBe(18);
        // Entangle's HoT: 4 × 1 s at +15% = 4.6 → 5 ticks.
        expect(preview("Entangle", "Patience").notes[0]).toContain("for 5 seconds");
        expect(entangleHotTicks(1, 15)).toBe(5);
    });

    it("tags every spell duration with its kind, and a ticking one with its tick", () => {
        for (const [spell, values] of Object.entries(SPELL_VALUES) as [
            SpellType,
            Record<string, unknown>,
        ][]) {
            if (values.duration === undefined) {
                expect(values.durationKind, spell).toBeUndefined();
                continue;
            }
            expect(["effect", "channel", "delayed", "lifetime"], spell).toContain(
                values.durationKind
            );
            if (values.durationTick !== undefined) {
                expect(values.durationKind, spell).toBe("effect");
                expect(values.durationTick, spell).toBeGreaterThan(0);
            }
        }
    });

    it("leaves channels, delayed hits and minion lifetimes alone", () => {
        for (const spell of ["SearingRay", "SiphonSoul", "Doom", "RaiseUndead"] as const) {
            expect(row(preview(spell, "Patience"), "Duration"), spell).toBe(
                row(spellPreview(spell, 1, stats), "Duration")
            );
        }
    });
});

describe("scaledSpellValue effect strength", () => {
    const bonuses = { durationPct: 0, healingPct: 15, shieldPct: 40 };
    it("scales tagged healing and shield values only", () => {
        const heal = scaledSpellValue(SPELL_VALUES.Heal.healing, stats, "Heal", 1);
        expect(scaledSpellValue(SPELL_VALUES.Heal.healing, stats, "Heal", 1, bonuses)).toBeCloseTo(
            heal * 1.15
        );
        const shield = scaledSpellValue(SPELL_VALUES.ManaShield.shield, stats, "ManaShield", 1);
        expect(
            scaledSpellValue(SPELL_VALUES.ManaShield.shield, stats, "ManaShield", 1, bonuses)
        ).toBeCloseTo(shield * 1.4);
        const damage = scaledSpellValue(SPELL_VALUES.Fireball.damage, stats, "Fireball", 1);
        expect(scaledSpellValue(SPELL_VALUES.Fireball.damage, stats, "Fireball", 1, bonuses)).toBe(
            damage
        );
    });
});

describe("Consecration preview with Sanctified Ground", () => {
    it("shows the wider radius and the burn note only when active", () => {
        const off = spellPreview("Consecration", 1, stats);
        const on = spellPreview("Consecration", 1, stats, stats, "mana", undefined, {}, [
            "sanctifiedGround",
        ]);
        expect(off.rows.some((r) => r.label === "Radius")).toBe(false);
        expect(on.rows.find((r) => r.label === "Radius")?.value).toBeCloseTo(104);
        expect(off.notes.join()).not.toContain("burn");
        expect(on.notes.join()).toContain("Enemies inside burn");
    });
});

describe("Consecration preview with Hallowed Trail", () => {
    it("shows the smaller radius and the follow note only when active", () => {
        const off = spellPreview("Consecration", 1, stats);
        const on = spellPreview("Consecration", 1, stats, stats, "mana", undefined, {}, [
            "hallowedTrail",
        ]);
        expect(off.rows.some((r) => r.label === "Radius")).toBe(false);
        expect(on.rows.find((r) => r.label === "Radius")?.value).toBeCloseTo(60);
        expect(off.notes.join()).not.toContain("follows you");
        expect(on.notes).toContain("The zone follows you.");
    });

    it("stacks with Sanctified Ground: 80 x 1.3 x 0.75 = 78 px", () => {
        const both = spellPreview("Consecration", 1, stats, stats, "mana", undefined, {}, [
            "sanctifiedGround",
            "hallowedTrail",
        ]);
        expect(both.rows.find((r) => r.label === "Radius")?.value).toBeCloseTo(78);
        expect(both.notes).toContain("The zone follows you.");
        expect(both.notes.join()).toContain("Enemies inside burn");
    });
});

describe("BattleStomp preview with Fault Line", () => {
    it("shows the wider radius and higher pack cap", () => {
        const off = spellPreview("BattleStomp", 1, stats);
        const on = spellPreview("BattleStomp", 1, stats, stats, "rage", undefined, {}, [
            "faultLine",
        ]);
        expect(off.rows.some((r) => r.label === "Radius")).toBe(false);
        expect(on.rows.find((r) => r.label === "Radius")?.value).toBeCloseTo(140);
        expect(off.notes.join()).toContain("above 5 targets");
        expect(on.notes.join()).toContain("above 8 targets");
    });

    it("notes Surge's instant Invocation only when active", () => {
        const off = spellPreview("Invocation", 1, stats);
        const on = spellPreview("Invocation", 1, stats, stats, "mana", undefined, {}, ["surge"]);
        expect(off.notes.join()).toContain("stops when the channel ends");
        expect(on.notes.join()).toContain("instant cast");
        expect(on.notes.join()).not.toContain("stops when the channel ends");
    });

    it("notes Aftershock's second stomp only when active", () => {
        const off = spellPreview("BattleStomp", 1, stats);
        const on = spellPreview("BattleStomp", 1, stats, stats, "rage", undefined, {}, [
            "aftershock",
        ]);
        expect(off.notes.join()).not.toContain("second stomp");
        expect(on.notes.join()).toContain("A second stomp 1 s later deals 50% damage");
    });
});

describe("spell previews with Unstoppable", () => {
    it("notes the pass-through only when active", () => {
        const off = spellPreview("Charge", 1, stats);
        const on = spellPreview("Charge", 1, stats, stats, "rage", undefined, {}, ["unstoppable"]);
        expect(off.notes.join()).not.toContain("Passes through");
        expect(on.notes.join()).toContain("Passes through enemies");
    });
});

// Shatterguard (#929): Barrier's card shows the reduced absorb and the blast,
// through the helpers combat uses.
describe("spell previews with Shatterguard", () => {
    const { absorbReductionPct, blastPct, radiusPx } = AUGMENT_PARAMS.shatterguard;
    const row = (value: SpellPreview, label: string) =>
        value.rows.find((r) => r.label === label)?.value;
    const on = (spell: SpellType) =>
        spellPreview(spell, 1, stats, stats, "mana", undefined, {}, ["shatterguard"]);

    it("shows Barrier's absorb ×0.6, the max blast and its radius only when active", () => {
        const off = spellPreview("ManaShield", 1, stats);
        const shield = row(off, "Shield")!;
        const reduced = shield * (1 - absorbReductionPct / 100);
        expect(row(on("ManaShield"), "Shield")).toBeCloseTo(reduced);
        expect(row(on("ManaShield"), "Break blast")).toBeCloseTo((reduced * blastPct) / 100);
        expect(row(on("ManaShield"), "Blast radius")).toBe(radiusPx);
        expect(on("ManaShield").notes.join()).toContain("When the shield breaks");
        expect(row(off, "Break blast")).toBeUndefined();
        expect(off.notes.join()).not.toContain("When the shield breaks");
    });

    it("leaves other shields alone", () => {
        expect(row(on("RimeAegis"), "Shield")).toBe(
            row(spellPreview("RimeAegis", 1, stats), "Shield")
        );
        expect(row(on("RimeAegis"), "Break blast")).toBeUndefined();
    });
});

// Explosive (#939): with Fireball slotted, the card shows the splash each
// other nearby enemy takes, through the same helper combat uses.
describe("spell previews with Explosive", () => {
    const caster = (passives: PassiveType[], fireball = true): PassiveResolverInput => ({
        character: "Mage" as PlayerName,
        ascension: null,
        abilityLoadout: [...ABILITY_SLOT_FILL, fireball ? "Fireball" : null],
        passiveLoadout: passives,
        learnedPassives: passives,
    });
    const preview = (input: PassiveResolverInput, level: 1 | 2 | 3 = 1) => {
        const augments = resolvePassives(input).augments;
        return spellPreview(
            "Fireball",
            level,
            stats,
            stats,
            "mana",
            {
                ...schoolBonuses(augments, "fire"),
                ...resolveEffectBonuses(input),
            },
            {},
            augments
        );
    };
    const row = (value: SpellPreview, label: string) =>
        value.rows.find((entry) => entry.label === label)?.value;

    it("adds the 60% splash and its radius", () => {
        const card = preview(caster(["Explosive"]));
        // 100 damage at 100 MP, L1.
        expect(row(card, "Damage")).toBe(100);
        expect(row(card, "Splash")).toBeCloseTo(60);
        expect(row(card, "Splash radius")).toBe(70);
        expect(explosiveSplash(100, AUGMENT_PARAMS.explosive)).toBeCloseTo(60);
        expect(card.notes.join(" ")).toContain("60%");
    });

    it("scales the splash with the level curve, as the hit does", () => {
        const card = preview(caster(["Explosive"]), 3);
        expect(row(card, "Splash")).toBeCloseTo(row(card, "Damage")! * 0.6);
    });

    it("takes the fire damage bonus on the splash too (Inner Blaze)", () => {
        const card = preview(caster(["Explosive", "InnerBlaze"]));
        expect(row(card, "Damage")).toBeCloseTo(110);
        expect(row(card, "Splash")).toBeCloseTo(66);
    });

    it("shows no splash when Explosive is unequipped or inactive", () => {
        const plain = spellPreview("Fireball", 1, stats);
        expect(preview(caster([]))).toEqual(plain);
        // Inactive: Fireball not in the loadout.
        expect(preview(caster(["Explosive"], false))).toEqual(plain);
        expect(row(plain, "Splash")).toBeUndefined();
    });

    it("Twin Flame adds the second fireball at 60% (card == combat helper)", () => {
        const card = preview(caster(["TwinFlame"]));
        expect(row(card, "Second fireball")).toBeCloseTo(60);
        expect(twinFlameDamage(100, AUGMENT_PARAMS.twinFlame)).toBeCloseTo(60);
        expect(row(card, "Splash")).toBeUndefined();
        expect(preview(caster(["TwinFlame"], false))).toEqual(spellPreview("Fireball", 1, stats));
    });

    it("leaves other spells' cards alone", () => {
        const augments = resolvePassives(caster(["Explosive"])).augments;
        expect(spellPreview("Frostbolt", 1, stats, stats, "mana", undefined, {}, augments)).toEqual(
            spellPreview("Frostbolt", 1, stats)
        );
    });
});

describe("Withering on the Enfeeble card", () => {
    const rows = (augments: Parameters<typeof spellPreview>[7]) =>
        spellPreview("Enfeeble", 1, stats, stats, "mana", NO_SCHOOL_BONUSES, {}, augments).rows;
    it("shows the damage taken row only with Withering active", () => {
        expect(rows([]).map((r) => r.label)).not.toContain("Damage taken");
        expect(rows(["withering"])).toContainEqual(
            expect.objectContaining({
                label: "Damage taken",
                value: AUGMENT_PARAMS.withering.damageTakenPct,
            })
        );
    });
});

describe("Contagion on the Enfeeble card", () => {
    const rows = (augments: Parameters<typeof spellPreview>[7]) =>
        spellPreview("Enfeeble", 1, stats, stats, "mana", NO_SCHOOL_BONUSES, {}, augments).rows;
    it("shows the jump rows only with Contagion active, alongside Withering", () => {
        expect(rows(["withering"]).map((r) => r.label)).not.toContain("Jumps on death");
        const both = rows(["contagion", "withering"]);
        expect(both).toContainEqual(
            expect.objectContaining({
                label: "Jumps on death",
                value: AUGMENT_PARAMS.contagion.jumpTargets,
            })
        );
        expect(both).toContainEqual(
            expect.objectContaining({
                label: "Jump range",
                value: AUGMENT_PARAMS.contagion.rangePx,
            })
        );
        expect(both.map((r) => r.label)).toContain("Damage taken");
    });
});

describe("Frozen Solid on the Frostbolt card", () => {
    const rows = (augments: Parameters<typeof spellPreview>[7]) =>
        spellPreview("Frostbolt", 1, stats, stats, "mana", NO_SCHOOL_BONUSES, {}, augments).rows;
    it("shows the freeze row only with Frozen Solid active", () => {
        expect(rows([]).map((r) => r.label)).not.toContain("Freeze on slowed");
        expect(rows(["frozenSolid"])).toContainEqual(
            expect.objectContaining({
                label: "Freeze on slowed",
                value: AUGMENT_PARAMS.frozenSolid.freezeSec,
            })
        );
    });
});

describe("Multishot preview with Split Arrows", () => {
    const notes = (augments: Parameters<typeof spellPreview>[7]) =>
        spellPreview(
            "Multishot",
            1,
            {} as PlayerStats,
            undefined,
            "energy",
            undefined,
            {},
            augments
        ).notes;

    it("shows base + extra targets only while the augment is active", () => {
        expect(notes([])).toContain("Hits up to 3 targets.");
        expect(notes(["splitArrows"])).toContain(
            `Hits up to ${3 + AUGMENT_PARAMS.splitArrows.extraTargets} targets.`
        );
        expect(notes(["ricochet"])).toContain("Hits up to 3 targets.");
    });

    it("shows the bounce row at the bounce share only while Ricochet is active", () => {
        const preview = (augments: Parameters<typeof spellPreview>[7]) =>
            spellPreview(
                "Multishot",
                1,
                {} as PlayerStats,
                undefined,
                "energy",
                undefined,
                {},
                augments
            );
        const row = (p: ReturnType<typeof preview>, label: string) =>
            p.rows.find((r) => r.label === label)?.value;
        const base = preview([]);
        const bouncing = preview(["ricochet"]);
        expect(row(base, "Bounce")).toBeUndefined();
        expect(row(preview(["splitArrows"]), "Bounce")).toBeUndefined();
        expect(row(bouncing, "Bounce")).toBeCloseTo(
            row(base, "Damage")! * (AUGMENT_PARAMS.ricochet.bounceDamagePct / 100)
        );
        expect(bouncing.notes.join(" ")).toContain("bounces once");
    });
});

describe("Smite preview with Chain of Light", () => {
    const preview = (augments: Parameters<typeof spellPreview>[7]) =>
        spellPreview("Smite", 1, {} as PlayerStats, undefined, "mana", undefined, {}, augments);
    const value = (p: ReturnType<typeof preview>, label: string) =>
        p.rows.find((r) => r.label === label)?.value;

    it("shows the jump rows at the chain scale only while the augment is active", () => {
        const scale = AUGMENT_PARAMS.chainOfLight.jumpPct / 100;
        const base = preview([]);
        const chained = preview(["chainOfLight"]);

        expect(value(base, "Jump damage")).toBeUndefined();
        expect(value(preview(["judgement"]), "Jump damage")).toBeUndefined();
        expect(value(chained, "Jumps")).toBe(AUGMENT_PARAMS.chainOfLight.jumps);
        expect(value(chained, "Jump damage")).toBeCloseTo(value(base, "Damage")! * scale);
        expect(value(chained, "Jump healing")).toBeCloseTo(value(base, "Healing")! * scale);
        expect(chained.notes.join(" ")).toContain(
            `within ${AUGMENT_PARAMS.chainOfLight.jumpRange} px`
        );
    });
});

describe("Focus preview with Tunnel Vision", () => {
    const notes = (augments: Parameters<typeof spellPreview>[7]) =>
        spellPreview("Focus", 1, {} as PlayerStats, undefined, "energy", undefined, {}, augments)
            .notes;
    const { extendSec, maxExtendSec } = AUGMENT_PARAMS.tunnelVision;

    it("notes the crit extension only while the augment is active", () => {
        const note = `Crits extend it by ${extendSec} s (max +${maxExtendSec} s).`;
        expect(notes([])).not.toContain(note);
        expect(notes(["tunnelVision"])).toContain(note);
        expect(notes(["afterimage"])).not.toContain(note);
    });
});

describe("Enrage preview with Bloodlust", () => {
    const notes = (augments: Parameters<typeof spellPreview>[7]) =>
        spellPreview("Enrage", 1, {} as PlayerStats, undefined, "rage", undefined, {}, augments)
            .notes;
    const { extendSec, maxExtendSec } = AUGMENT_PARAMS.bloodlust;

    it("notes the kill extension only while the augment is active", () => {
        const note = `Kills extend it by ${extendSec} s (max +${maxExtendSec} s).`;
        expect(notes([])).not.toContain(note);
        expect(notes(["bloodlust"])).toContain(note);
        expect(notes(["berserk"])).not.toContain(note);
    });
});

describe("Power Infusion preview with Shared Power", () => {
    const notes = (augments: Parameters<typeof spellPreview>[7]) =>
        spellPreview(
            "PowerInfusion",
            1,
            {} as PlayerStats,
            undefined,
            "mana",
            undefined,
            {},
            augments
        ).notes;
    const note =
        "Your minions and pet get the same bonuses for the same duration (summoned before the cast).";

    it("notes the shared bonuses only while the augment is active", () => {
        expect(notes([])).not.toContain(note);
        expect(notes(["sharedPower"])).toContain(note);
        expect(notes(["overcharge"])).not.toContain(note);
    });
});

describe("Enrage preview with Berserk", () => {
    const preview = (augments: Parameters<typeof spellPreview>[7]) =>
        spellPreview("Enrage", 1, {} as PlayerStats, undefined, "rage", undefined, {}, augments);
    const { healthThresholdPct, bonusMultiplier } = AUGMENT_PARAMS.berserk;

    it("notes the doubling and drops the regen rows only while active", () => {
        const note = `Below ${healthThresholdPct}% HP its bonuses are ×${bonusMultiplier}, but it no longer gives HP regen.`;
        const plain = preview([]);
        const berserk = preview(["berserk"]);
        expect(plain.notes).not.toContain(note);
        expect(berserk.notes).toContain(note);
        expect(JSON.stringify(plain)).toContain("Health regen");
        expect(JSON.stringify(berserk)).not.toContain("Health regen");
        expect(JSON.stringify(berserk)).toContain("Attack power");
    });
});

describe("PowerInfusion preview with Overcharge", () => {
    const preview = (augments: Parameters<typeof spellPreview>[7]) =>
        spellPreview(
            "PowerInfusion",
            1,
            {} as PlayerStats,
            undefined,
            "mana",
            undefined,
            {},
            augments
        );
    const crit = (p: ReturnType<typeof preview>) =>
        p.rows.find((r) => r.label === "Crit chance")?.value;

    it("shows +50% bonuses and the drain note only while active", () => {
        const plain = preview([]);
        const charged = preview(["overcharge"]);
        expect(Number(crit(charged))).toBeCloseTo(Number(crit(plain)) * 1.5);
        expect(plain.notes.join(" ")).not.toContain("drains");
        expect(charged.notes.join(" ")).toContain("drains 3% of max HP per second");
    });
});

describe("Focus preview with Afterimage", () => {
    const notes = (augments: Parameters<typeof spellPreview>[7]) =>
        spellPreview("Focus", 1, {} as PlayerStats, undefined, "energy", undefined, {}, augments)
            .notes;
    const { bonusSharePct, durationSec } = AUGMENT_PARAMS.afterimage;

    it("notes the lingering bonus only while the augment is active", () => {
        const note = `When it ends, ${bonusSharePct}% of its bonus stays for ${durationSec} s.`;
        expect(notes([])).not.toContain(note);
        expect(notes(["afterimage"])).toContain(note);
        expect(notes(["tunnelVision"])).not.toContain(note);
    });
});

describe("Smite preview with Judgement", () => {
    const preview = (augments: Parameters<typeof spellPreview>[7]) =>
        spellPreview("Smite", 1, {} as PlayerStats, undefined, "mana", undefined, {}, augments);
    const value = (p: ReturnType<typeof preview>, label: string) =>
        p.rows.find((r) => r.label === label)?.value;

    it("doubles the Healing row only while the augment is active", () => {
        const base = value(preview([]), "Healing")!;
        const judged = preview(["judgement"]);
        expect(value(judged, "Healing")).toBeCloseTo(
            base * AUGMENT_PARAMS.judgement.healMultiplier
        );
        expect(judged.notes.join(" ")).toContain("overheal becomes a shield");
        expect(value(preview(["chainOfLight"]), "Healing")).toBeCloseTo(base);
    });

    it("jump healing inherits the doubled heal", () => {
        const base = value(preview(["chainOfLight"]), "Jump healing")!;
        expect(value(preview(["chainOfLight", "judgement"]), "Jump healing")).toBeCloseTo(
            base * AUGMENT_PARAMS.judgement.healMultiplier
        );
    });
});

describe("Heal preview with Swift Prayer", () => {
    const preview = (augments: Parameters<typeof spellPreview>[7]) =>
        spellPreview("Heal", 1, {} as PlayerStats, undefined, "mana", undefined, {}, augments);
    const healing = (p: ReturnType<typeof preview>) =>
        p.rows.find((r) => r.label === "Healing")?.value;

    it("shows the reduced healing only while the augment is active", () => {
        const factor = 1 - AUGMENT_PARAMS.swiftPrayer.healingReductionPct / 100;
        const base = preview([]);
        expect(healing(preview(["swiftPrayer"]))).toBeCloseTo(healing(base)! * factor);
        expect(healing(preview(["overflow"]))).toBe(healing(base));
        expect(base.notes.join(" ")).not.toContain("No wind-up");
        expect(preview(["swiftPrayer"]).notes.join(" ")).toContain("No wind-up");
    });

    it("notes the Overflow pulse only while the augment is active", () => {
        const { radiusPx, damagePct } = AUGMENT_PARAMS.overflow;
        const note = `Overhealing pulses ${damagePct}% of the overheal as damage to enemies within ${radiusPx} px.`;
        expect(preview([]).notes).not.toContain(note);
        expect(preview(["overflow"]).notes).toContain(note);
        expect(preview(["swiftPrayer"]).notes).not.toContain(note);
    });

    it("stacks with Overflow", () => {
        expect(healing(preview(["swiftPrayer", "overflow"]))).toBe(
            healing(preview(["swiftPrayer"]))
        );
    });
});

describe("Retaliation card: Vengeance", () => {
    it("shows the nova note only with the augment", () => {
        const plain = spellPreview("Retaliation", 1, stats).notes.join(" ");
        const withAug = spellPreview(
            "Retaliation",
            1,
            stats,
            stats,
            "mana",
            NO_SCHOOL_BONUSES,
            {},
            ["vengeance"]
        ).notes.join(" ");
        expect(plain).not.toContain("Vengeance");
        expect(withAug).toContain("Vengeance: 50%");
        expect(withAug).toContain("140 px nova");
    });
});

describe("spellPreview: Reclaim (Blood Furnace)", () => {
    const rows = (augments: AugmentId[]) =>
        spellPreview(
            "BloodFurnace",
            1,
            { magic_power: 0, attack_power: 0 },
            undefined,
            "mana",
            NO_SCHOOL_BONUSES,
            {},
            augments
        ).rows;
    it("shows the heal-back: 50% of the 180 HP spent", () => {
        expect(rows(["reclaim"]).find((r) => r.label === "Heals back")?.value).toBeCloseTo(90);
        expect(rows([]).find((r) => r.label === "Heals back")).toBeUndefined();
    });
});
