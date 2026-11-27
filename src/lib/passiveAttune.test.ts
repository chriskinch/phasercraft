// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
    PASSIVE_ATTUNE_COST,
    PASSIVE_DEFS,
    PASSIVE_TYPES,
    SPECIAL_ITEMS,
    SPELL_DEFS,
    isSlottableSpecial,
} from "@/types/game";
import type { PassiveType } from "@/types/game";
import type { SchoolType } from "@/config/classes";
import {
    ATTUNE_SPECIALS,
    attuneEpics,
    attuneOutcome,
    attunePool,
    attuneSchool,
    attuneStatus,
    attuneToast,
    cycleAttuneSpecial,
    fillAttuneSpecials,
    schoolLegendaries,
} from "./passiveAttune";

const SCHOOLS: SchoolType[] = ["arcane", "fire", "light", "frost", "earth", "dark"];
const EPICS = PASSIVE_TYPES.filter((id) => PASSIVE_DEFS[id].tier === "epic");

const abilitySchool = (id: PassiveType) => {
    const def = PASSIVE_DEFS[id];
    return def.tier === "legendary" ? SPELL_DEFS[def.ability].school : null;
};

const ctx = (overrides: Partial<Parameters<typeof attuneStatus>[0]> = {}) => ({
    passiveScrolls: { Kindling: 1 } as Partial<Record<PassiveType, number>>,
    learnedPassives: [] as PassiveType[],
    specials: { "ember-core": 3 } as Record<string, number>,
    coins: PASSIVE_ATTUNE_COST.coins,
    ...overrides,
});

const THREE = ["ember-core", "ember-core", "ember-core"];

describe("attune pool", () => {
    it.each(SCHOOLS)("every %s legendary's ability is in that school", (school) => {
        const all = schoolLegendaries(school);
        expect(all.length).toBeGreaterThan(0);
        for (const id of all) {
            expect(PASSIVE_DEFS[id].tier).toBe("legendary");
            expect(abilitySchool(id)).toBe(school);
        }
    });

    it("covers every legendary exactly once across the base schools", () => {
        const all = SCHOOLS.flatMap(schoolLegendaries);
        const legendaries = PASSIVE_TYPES.filter((id) => PASSIVE_DEFS[id].tier === "legendary");
        expect([...all].sort()).toEqual([...legendaries].sort());
    });

    it("attunes epics only, into their own school", () => {
        for (const id of EPICS) {
            const def = PASSIVE_DEFS[id];
            expect(attuneSchool(id)).toBe(def.tier === "epic" ? def.school : null);
        }
        expect(attuneSchool("Brawn")).toBeNull();
        expect(attuneSchool("Explosive")).toBeNull();
        expect(attunePool([], "Brawn").candidates).toEqual([]);
    });

    it("prefers unlearned legendaries", () => {
        const all = schoolLegendaries("fire");
        const learned = all.slice(0, -1);
        const pool = attunePool(learned, "Kindling");
        expect(pool.all).toEqual(all);
        expect(pool.unlearned).toEqual([all[all.length - 1]]);
        expect(pool.candidates).toEqual(pool.unlearned);
        for (const roll of [0, 0.3, 0.9999]) {
            expect(attuneOutcome(learned, "Kindling", roll)).toBe(all[all.length - 1]);
        }
    });

    it("falls back to the whole school once every legendary is learned", () => {
        const all = schoolLegendaries("frost");
        const pool = attunePool(all, "DeepChill");
        expect(pool.unlearned).toEqual([]);
        expect(pool.candidates).toEqual(all);
        expect(attuneOutcome(all, "DeepChill", 0)).toBe(all[0]);
        expect(attuneOutcome(all, "DeepChill", 0.9999)).toBe(all[all.length - 1]);
    });

    it("maps the roll evenly across the candidates", () => {
        const all = schoolLegendaries("fire");
        const rolls = all.map((_, i) => (i + 0.5) / all.length);
        expect(rolls.map((r) => attuneOutcome([], "Kindling", r))).toEqual(all);
    });
});

describe("attuneEpics", () => {
    it("lists held epics, the character's schools first in its order, then off-school", () => {
        const held = { Hunger: 1, Resonance: 1, Brawn: 2, Kindling: 2, DeepChill: 1, Explosive: 1 };
        expect(attuneEpics(held, ["fire", "frost", "arcane", "earth"])).toEqual([
            "Kindling",
            "DeepChill",
            "Resonance",
            "Hunger",
        ]);
        expect(attuneEpics({ ...held, Kindling: 0 }, [])).toEqual([
            "Resonance",
            "DeepChill",
            "Hunger",
        ]);
    });
});

describe("attune specials", () => {
    it("takes any slottable special, never the Soul Prism", () => {
        expect(ATTUNE_SPECIALS).toEqual(SPECIAL_ITEMS.filter(isSlottableSpecial).map((s) => s.id));
        expect(ATTUNE_SPECIALS).not.toContain("soul-prism");
    });

    it("fills the slots from the most-held specials", () => {
        expect(fillAttuneSpecials({ "frost-shard": 1, "ember-core": 5, "soul-prism": 9 })).toEqual([
            "ember-core",
            "ember-core",
            "ember-core",
        ]);
        expect(fillAttuneSpecials({ "void-pearl": 2, "ember-core": 2, "frost-shard": 2 })).toEqual([
            "void-pearl",
            "ember-core",
            "frost-shard",
        ]);
        expect(fillAttuneSpecials({ "ember-core": 1 })).toEqual(["ember-core"]);
        expect(fillAttuneSpecials({})).toEqual([]);
    });

    it("keeps picks the player still holds and refills the rest", () => {
        const held = { "ember-core": 3, "troll-heart": 1 };
        expect(fillAttuneSpecials(held, ["troll-heart", "troll-heart", "ember-core"])).toEqual([
            "troll-heart",
            "ember-core",
            "ember-core",
        ]);
    });

    it("changes a slot to the next special with a spare", () => {
        const held = { "void-pearl": 1, "ember-core": 2, "troll-heart": 1 };
        const picks = ["ember-core", "ember-core", "void-pearl"];
        // Void Pearl → (Ember Core all used) → Troll Heart.
        expect(cycleAttuneSpecial(held, picks, 2)).toEqual([
            "ember-core",
            "ember-core",
            "troll-heart",
        ]);
        // Wraps round to Void Pearl.
        const changed = cycleAttuneSpecial(held, ["ember-core", "ember-core", "troll-heart"], 2);
        expect(changed).toEqual(["ember-core", "ember-core", "void-pearl"]);
        // Nothing else spare: unchanged.
        expect(cycleAttuneSpecial({ "ember-core": 3 }, THREE, 0)).toEqual(THREE);
    });
});

describe("attuneStatus", () => {
    it("is enabled with an epic scroll, 3 held specials and the coins", () => {
        expect(attuneStatus(ctx(), "Kindling", THREE)).toEqual({
            enabled: true,
            hint: "Attunes Kindling into a random Fire legendary.",
        });
    });

    it("allows an off-school epic (the status knows no character)", () => {
        const status = attuneStatus(ctx({ passiveScrolls: { Hunger: 1 } }), "Hunger", THREE);
        expect(status.hint).toBe("Attunes Hunger into a random Dark legendary.");
    });

    it("refuses a non-epic or a scroll not held", () => {
        const stat = attuneStatus(ctx({ passiveScrolls: { Brawn: 1 } }), "Brawn", THREE);
        expect(stat).toEqual({ enabled: false, hint: "Only epic passive scrolls attune." });
        const legend = attuneStatus(ctx({ passiveScrolls: { Explosive: 1 } }), "Explosive", THREE);
        expect(legend.enabled).toBe(false);
        expect(attuneStatus(ctx(), "InnerBlaze", THREE)).toEqual({
            enabled: false,
            hint: "No scroll to attune.",
        });
    });

    it("names what is short: specials and coins", () => {
        const short = attuneStatus(ctx({ specials: { "ember-core": 1 }, coins: 100 }), "Kindling", [
            "ember-core",
        ]);
        expect(short).toEqual({ enabled: false, hint: "Need 2 more specials, 50 more coins." });
        expect(
            attuneStatus(ctx({ specials: { "ember-core": 2 } }), "Kindling", [
                "ember-core",
                "ember-core",
            ]).hint
        ).toBe("Need 1 more special.");
    });

    it("refuses picks the player doesn't hold, the Soul Prism or too many", () => {
        const held = ctx({ specials: { "ember-core": 2, "soul-prism": 3 } });
        expect(attuneStatus(held, "Kindling", THREE).enabled).toBe(false);
        expect(
            attuneStatus(held, "Kindling", ["soul-prism", "soul-prism", "soul-prism"]).enabled
        ).toBe(false);
        expect(
            attuneStatus(ctx({ specials: { "ember-core": 4 } }), "Kindling", [
                ...THREE,
                "ember-core",
            ]).enabled
        ).toBe(false);
    });

    it("words the toast", () => {
        expect(attuneToast("Kindling", "TwinFlame")).toBe("Attuned Kindling → Twin Flame Scroll");
    });
});
