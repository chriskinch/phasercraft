import { afterEach, describe, expect, it, vi } from "vitest";
import { playerAugments } from "@helpers/playerAugments";
import store from "@store";
import { loadGame } from "@store/gameReducer";
import { SPELL_VALUES } from "@/lib/spellValues";
import { ABILITY_SLOTS } from "@/types/game";
import type { PassiveType, PlayerStats, SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import type { KillerKind } from "@entities/Enemy/death";
import type { MinionSummon } from "./Allies";
import { rangerPetDefinition } from "./RangerPet";
import { applyKillAugments, applySummonAugments, summonSchool } from "./minionAugments";

// Grave Pact (#918, docs/specs/passives.md → Augment hook pattern): minions
// raised by dark spells last 25% longer, and each kill by the player or a
// minion adds 0.25 s to every raised minion's remaining lifespan. Real store
// and resolver; minions faked at the Minion seam (source + extendLifespan).

const slots = <T>(...ids: (T | null)[]): (T | null)[] => [
    ...ids,
    ...Array<null>(ABILITY_SLOTS - ids.length).fill(null),
];

function equip(passives: PassiveType[], character: PlayerName = "Occultist") {
    store.dispatch(
        loadGame({
            character,
            currentArea: "forest",
            level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 }, // all passive slots open
            learnedSpells: {},
            abilityLoadout: slots<SpellType>(),
            learnedPassives: passives,
            passiveLoadout: slots(...passives),
        })
    );
}

afterEach(() => {
    equip([]);
});

const summon = (overrides: Partial<MinionSummon> = {}): MinionSummon => ({
    source: "RaiseUndead",
    key: "baby-ghoul",
    cap: SPELL_VALUES.RaiseUndead.cap,
    duration: SPELL_VALUES.RaiseUndead.duration,
    stats: { attack_power: 5, health_max: 20, speed: 100, attack_speed: 1, range: 30 },
    ...overrides,
});

const minion = (source: string) => ({ source, extendLifespan: vi.fn() });

function kill(killer: KillerKind, ...minions: ReturnType<typeof minion>[]) {
    applyKillAugments({ killer }, minions, playerAugments);
    return minions;
}

describe("summonSchool", () => {
    it("is the summoning spell's school; null for a non-spell source", () => {
        expect(summonSchool("RaiseUndead")).toBe("dark");
        expect(summonSchool("RaiseThrall")).toBe("undead");
        expect(summonSchool("SummonBeast")).toBe("earth");
        expect(summonSchool("test-source")).toBeNull();
    });
});

describe("applySummonAugments (Grave Pact)", () => {
    it("a dark-raised minion lasts 25% longer when Grave Pact is equipped", () => {
        equip(["GravePact"]);
        const raised = applySummonAugments(summon(), playerAugments);
        expect(raised.duration).toBe(SPELL_VALUES.RaiseUndead.duration * 1.25);
        expect(raised).toEqual({ ...summon(), duration: 37.5 });
    });

    it("keeps an unlimited dark minion unlimited", () => {
        equip(["GravePact"]);
        expect(applySummonAugments(summon({ duration: null }), playerAugments).duration).toBe(null);
    });

    it("does nothing without Grave Pact, or when it is inactive (school lost)", () => {
        equip(["Hunger"]);
        expect(applySummonAugments(summon(), playerAugments)).toEqual(summon());
        // Mage has no dark school: the equipped epic is inactive.
        equip(["GravePact"], "Mage");
        expect(applySummonAugments(summon(), playerAugments)).toEqual(summon());
    });

    it.each(["RaiseThrall", "SummonBeast", "test-source"])(
        "a non-dark (%s: undead combo, earth, none) minion is unaffected",
        (source) => {
            equip(["GravePact"]);
            const other = summon({ source, duration: 120 });
            expect(applySummonAugments(other, playerAugments)).toEqual(other);
        }
    );
});

describe("applyKillAugments (Grave Pact)", () => {
    it.each<KillerKind>(["player", "minion"])(
        "a kill by the %s extends every dark-raised minion by 0.25 s",
        (killer) => {
            equip(["GravePact"]);
            const [a, b] = kill(killer, minion("RaiseUndead"), minion("RaiseUndead"));
            expect(a!.extendLifespan).toHaveBeenCalledExactlyOnceWith(0.25);
            expect(b!.extendLifespan).toHaveBeenCalledExactlyOnceWith(0.25);
        }
    );

    it("each kill extends again", () => {
        equip(["GravePact"]);
        const raised = minion("RaiseUndead");
        kill("player", raised);
        kill("minion", raised);
        expect(raised.extendLifespan).toHaveBeenCalledTimes(2);
    });

    it("a kill by an enemy extends nothing", () => {
        equip(["GravePact"]);
        const [raised] = kill("enemy", minion("RaiseUndead"));
        expect(raised!.extendLifespan).not.toHaveBeenCalled();
    });

    it("non-dark (undead combo, earth, non-spell) minions are unaffected", () => {
        equip(["GravePact"]);
        const minions = kill(
            "player",
            minion("RaiseThrall"),
            minion("SummonBeast"),
            minion("test-source")
        );
        for (const other of minions) expect(other.extendLifespan).not.toHaveBeenCalled();
    });

    it("does nothing without Grave Pact, or when it is inactive (school lost)", () => {
        equip(["Hunger"]);
        expect(kill("player", minion("RaiseUndead"))[0]!.extendLifespan).not.toHaveBeenCalled();
        equip(["GravePact"], "Mage");
        expect(kill("player", minion("RaiseUndead"))[0]!.extendLifespan).not.toHaveBeenCalled();
    });

    it("reads no augments for a kill that cannot count", () => {
        const augments = vi.fn(() => ["gravePact" as const]);
        applyKillAugments({ killer: "enemy" }, [minion("RaiseUndead")], augments);
        applyKillAugments({ killer: "player" }, [], augments);
        expect(augments).not.toHaveBeenCalled();
    });
});

// Rootbound (#915): minions summoned by earth spells have +20% attack power
// and max health (the summon stats school bonus), snapshotted at summon.
describe("applySummonAugments (Rootbound)", () => {
    const beast = () =>
        rangerPetDefinition(
            {
                attack_power: 50,
                health_max: 400,
                health_regen_value: 4,
                speed: 60,
                attack_speed: 1,
            } as PlayerStats,
            SPELL_VALUES.SummonBeast.statShare
        );

    it("an earth summon has ×1.2 attack power and max health", () => {
        equip(["Rootbound"], "Ranger");
        const base = beast();
        const summoned = applySummonAugments(base, playerAugments);
        expect(summoned.stats.attack_power).toBeCloseTo(base.stats.attack_power * 1.2);
        expect(summoned.stats.health_max).toBeCloseTo(base.stats.health_max * 1.2);
        // Speed, reach, attack interval and regen are not "stats" it scales.
        expect(summoned).toEqual({
            ...base,
            stats: {
                ...base.stats,
                attack_power: summoned.stats.attack_power,
                health_max: summoned.stats.health_max,
            },
        });
        // The definition passed in is not mutated.
        expect(base).toEqual(beast());
    });

    it("does nothing without Rootbound, or when it is inactive (school lost)", () => {
        equip(["Stonehide"], "Ranger");
        expect(applySummonAugments(beast(), playerAugments)).toEqual(beast());
        // Occultist (frost, dark) has no earth school: the equipped epic is inactive.
        equip(["Rootbound"], "Occultist");
        expect(applySummonAugments(beast(), playerAugments)).toEqual(beast());
    });

    it.each(["RaiseUndead", "RaiseThrall", "Entangle", "test-source"])(
        "a non-earth (%s: dark, undead, nature combo, none) summon is unaffected",
        (source) => {
            equip(["Rootbound"], "Mage");
            const other = summon({ source });
            expect(applySummonAugments(other, playerAugments)).toEqual(other);
        }
    );

    it("stacks with another school's summon augment only on that school", () => {
        // Grave Pact is dark; on an earth summon only Rootbound applies.
        const augments = () => ["rootbound", "gravePact"] as const;
        const raised = applySummonAugments(summon({ source: "SummonBeast" }), augments);
        expect(raised.duration).toBe(SPELL_VALUES.RaiseUndead.duration);
        expect(raised.stats.attack_power).toBeCloseTo(6);
        expect(raised.stats.health_max).toBeCloseTo(24);
    });
});
