// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
    gameReducer,
    addPassiveScroll,
    attunePassiveScroll,
    componentTotal,
    dispelPassiveScroll,
    equipLoot,
    equipPassive,
    loadGame,
    migratePassives,
    readPassiveScroll,
    rollPassiveDispelSpecials,
    selectCharacter,
    sellPassiveScroll,
    setBaseStats,
    unequipLoot,
} from "./gameReducer";
import type { GameState } from "./gameReducer";
import {
    ABILITY_SLOTS,
    PASSIVE_ATTUNE_COST,
    PASSIVE_DEFS,
    PASSIVE_DISPEL_RETURN,
    PASSIVE_SELL_VALUE,
    PASSIVE_TIERS,
    SCROLL_DISPEL_COST,
    SPECIAL_ITEMS,
    isSlottableSpecial,
} from "@/types/game";
import type { ComponentType, LootItem, PassiveTier } from "@/types/game";
import type { PassiveType } from "@/types/game";
import { ascendedClassFor } from "@/config/classes";
import { schoolLegendaries } from "@/lib/passiveAttune";

// Passives F1 (docs/specs/passives.md → Data model): save fields, read / equip /
// sell actions and load migration. F2: the stat seam on a gear change (the live
// recompute is in Boons.passives.test.ts).

const init = () => gameReducer(undefined, { type: "@@INIT" });

// A Mage (fire, frost, arcane, earth) in town with no passives.
const mage = (overrides: Partial<GameState> = {}): GameState => ({
    ...gameReducer(init(), selectCharacter("Mage")),
    currentArea: "town",
    ...overrides,
});

const slots = (...ids: (PassiveType | null)[]): (PassiveType | null)[] => [
    ...ids,
    ...Array<null>(ABILITY_SLOTS - ids.length).fill(null),
];

type SaveArg = Parameters<typeof loadGame>[0];

describe("passive state", () => {
    it("a new game knows no passives and holds no passive scrolls", () => {
        const state = mage();
        expect(state.learnedPassives).toEqual([]);
        expect(state.passiveScrolls).toEqual({});
        expect(state.passiveLoadout).toEqual(slots());
    });

    it("picking a different character resets passives", () => {
        const played = mage({
            learnedPassives: ["Brawn"],
            passiveScrolls: { Vigor: 2 },
            passiveLoadout: slots("Brawn"),
        });
        const next = gameReducer(played, selectCharacter("Warrior"));
        expect(next.learnedPassives).toEqual([]);
        expect(next.passiveScrolls).toEqual({});
        expect(next.passiveLoadout).toEqual(slots());
    });
});

describe("addPassiveScroll", () => {
    it("adds one unread scroll of the passive, stacking with any held", () => {
        let state = gameReducer(mage(), addPassiveScroll("Brawn"));
        expect(state.passiveScrolls).toEqual({ Brawn: 1 });
        state = gameReducer(state, addPassiveScroll("Brawn"));
        state = gameReducer(state, addPassiveScroll("Kindling"));
        expect(state.passiveScrolls).toEqual({ Brawn: 2, Kindling: 1 });
    });

    it("works mid-run, outside town (a world pickup)", () => {
        const state = gameReducer(mage({ currentArea: "forest" }), addPassiveScroll("Vigor"));
        expect(state.passiveScrolls).toEqual({ Vigor: 1 });
    });

    it("adds an off-school or already learned passive too (sell or dispel it)", () => {
        const state = gameReducer(
            mage({ learnedPassives: ["Brawn"] }),
            addPassiveScroll("Radiance")
        );
        expect(gameReducer(state, addPassiveScroll("Brawn")).passiveScrolls).toEqual({
            Radiance: 1,
            Brawn: 1,
        });
    });

    it("ignores an unknown passive", () => {
        const state = gameReducer(mage(), addPassiveScroll("Nope" as PassiveType));
        expect(state.passiveScrolls).toEqual({});
    });
});

describe("readPassiveScroll", () => {
    it("learns, consumes one scroll and fills the first empty passive slot", () => {
        const before = mage({
            learnedPassives: ["Brawn"],
            passiveLoadout: slots("Brawn"),
            passiveScrolls: { Kindling: 2 },
        });
        const state = gameReducer(before, readPassiveScroll("Kindling"));
        expect(state.learnedPassives).toEqual(["Brawn", "Kindling"]);
        expect(state.passiveScrolls).toEqual({ Kindling: 1 });
        expect(state.passiveLoadout).toEqual(slots("Brawn", "Kindling"));
    });

    it("fills a gap before later empty slots and removes a 0 count", () => {
        const before = mage({
            learnedPassives: ["Brawn", "Vigor"],
            passiveLoadout: ["Brawn", null, "Vigor", null, null],
            passiveScrolls: { Insight: 1 },
        });
        const state = gameReducer(before, readPassiveScroll("Insight"));
        expect(state.passiveLoadout).toEqual(["Brawn", "Insight", "Vigor", null, null]);
        expect(state.passiveScrolls).toEqual({});
    });

    it("works mid-run", () => {
        const before = mage({ currentArea: "forest", passiveScrolls: { Brawn: 1 } });
        const state = gameReducer(before, readPassiveScroll("Brawn"));
        expect(state.learnedPassives).toEqual(["Brawn"]);
        expect(state.passiveLoadout).toEqual(slots("Brawn"));
    });

    it("just learns when every passive slot is full", () => {
        const full: PassiveType[] = ["Brawn", "Vigor", "Bulwark", "Insight", "Thrift"];
        const before = mage({
            learnedPassives: [...full],
            passiveLoadout: [...full],
            passiveScrolls: { Celerity: 1 },
        });
        const state = gameReducer(before, readPassiveScroll("Celerity"));
        expect(state.learnedPassives).toContain("Celerity");
        expect(state.passiveLoadout).toEqual(full);
    });

    it("stat passives are universal", () => {
        const occultist = {
            ...gameReducer(init(), selectCharacter("Occultist")),
            passiveScrolls: { BattleTrance: 1 },
        };
        const state = gameReducer(occultist, readPassiveScroll("BattleTrance"));
        expect(state.learnedPassives).toEqual(["BattleTrance"]);
    });

    it("a legendary is learned with its ability's school, even if the ability isn't slotted", () => {
        const before = mage({ passiveScrolls: { GlacialSpike: 1 } });
        const state = gameReducer(before, readPassiveScroll("GlacialSpike"));
        expect(state.learnedPassives).toEqual(["GlacialSpike"]);
        expect(state.passiveLoadout).toEqual(slots("GlacialSpike"));
    });

    it("refuses a passive already learned (no merge, scroll kept)", () => {
        const before = mage({
            learnedPassives: ["Brawn"],
            passiveLoadout: slots("Brawn"),
            passiveScrolls: { Brawn: 1 },
        });
        expect(gameReducer(before, readPassiveScroll("Brawn"))).toEqual(before);
    });

    it("refuses without a scroll", () => {
        const before = mage();
        expect(gameReducer(before, readPassiveScroll("Brawn"))).toEqual(before);
    });

    it("refuses an off-school epic and legendary", () => {
        const before = mage({ passiveScrolls: { Hunger: 1, Glutton: 1 } });
        expect(gameReducer(before, readPassiveScroll("Hunger"))).toEqual(before);
        expect(gameReducer(before, readPassiveScroll("Glutton"))).toEqual(before);
    });

    it("an ascended character reads its new school's epics", () => {
        const occultist = gameReducer(init(), selectCharacter("Occultist"));
        const before = {
            ...occultist,
            passiveScrolls: { Kindling: 1 },
            ascension: { class: ascendedClassFor("Occultist", "Mage"), second: "Mage" as const },
        };
        expect(gameReducer(before, readPassiveScroll("Kindling")).learnedPassives).toEqual([
            "Kindling",
        ]);
    });

    it("ignores unknown ids", () => {
        const before = mage({ passiveScrolls: { Brawn: 1 } });
        expect(gameReducer(before, readPassiveScroll("Ghost" as PassiveType))).toEqual(before);
    });
});

describe("equipPassive", () => {
    const learned: PassiveType[] = ["Brawn", "Vigor", "Kindling"];

    it("puts a learned passive in an empty slot", () => {
        const before = mage({ learnedPassives: learned, passiveLoadout: slots("Brawn") });
        const state = gameReducer(before, equipPassive(3, "Vigor"));
        expect(state.passiveLoadout).toEqual(["Brawn", null, null, "Vigor", null]);
    });

    it("swaps when the passive is already in another slot (unique by id)", () => {
        const before = mage({ learnedPassives: learned, passiveLoadout: slots("Brawn", "Vigor") });
        const state = gameReducer(before, equipPassive(0, "Vigor"));
        expect(state.passiveLoadout).toEqual(slots("Vigor", "Brawn"));
    });

    it("moving to an empty slot leaves the old slot empty", () => {
        const before = mage({ learnedPassives: learned, passiveLoadout: slots("Brawn") });
        const state = gameReducer(before, equipPassive(4, "Brawn"));
        expect(state.passiveLoadout).toEqual([null, null, null, null, "Brawn"]);
    });

    it("replaces the occupant of the target slot", () => {
        const before = mage({ learnedPassives: learned, passiveLoadout: slots("Brawn") });
        const state = gameReducer(before, equipPassive(0, "Kindling"));
        expect(state.passiveLoadout).toEqual(slots("Kindling"));
    });

    it("empties a slot with null", () => {
        const before = mage({ learnedPassives: learned, passiveLoadout: slots("Brawn", "Vigor") });
        expect(gameReducer(before, equipPassive(0, null)).passiveLoadout).toEqual(
            slots(null, "Vigor")
        );
    });

    it("refuses outside town, unlearned ids and bad slots", () => {
        const before = mage({ learnedPassives: learned, passiveLoadout: slots("Brawn") });
        const away = { ...before, currentArea: "forest" };
        expect(gameReducer(away, equipPassive(1, "Vigor"))).toEqual(away);
        expect(gameReducer(away, equipPassive(0, null))).toEqual(away);
        expect(gameReducer(before, equipPassive(1, "Insight"))).toEqual(before);
        expect(gameReducer(before, equipPassive(5, "Vigor"))).toEqual(before);
        expect(gameReducer(before, equipPassive(-1, "Vigor"))).toEqual(before);
        expect(gameReducer(before, equipPassive(1.5, "Vigor"))).toEqual(before);
    });
});

// One passive per tier.
const BY_TIER: Record<PassiveTier, PassiveType> = {
    common: "Brawn",
    fine: "Thrift",
    rare: "Spite",
    epic: "Kindling",
    legendary: "Explosive",
};

describe("sellPassiveScroll", () => {
    it("values each tier per the spec: 10 / 20 / 40 / 80 / 200", () => {
        expect(PASSIVE_TIERS.map((tier) => PASSIVE_SELL_VALUE[tier])).toEqual([
            10, 20, 40, 80, 200,
        ]);
    });

    it.each(PASSIVE_TIERS)("sells a %s scroll for its tier's value", (tier) => {
        const id = BY_TIER[tier];
        const before = mage({ coins: 0, passiveScrolls: { [id]: 2 } });
        const state = gameReducer(before, sellPassiveScroll(id, 1));
        expect(state.coins).toBe(PASSIVE_SELL_VALUE[tier]);
        expect(state.passiveScrolls).toEqual({ [id]: 1 });
    });

    it("sells for the tier's value and removes a 0 count", () => {
        const before = mage({ coins: 0, passiveScrolls: { Brawn: 2, Explosive: 1 } });
        const one = gameReducer(before, sellPassiveScroll("Brawn", 1));
        expect(one.coins).toBe(PASSIVE_SELL_VALUE.common);
        expect(one.passiveScrolls).toEqual({ Brawn: 1, Explosive: 1 });
        const legendary = gameReducer(one, sellPassiveScroll("Explosive", 1));
        expect(legendary.coins).toBe(PASSIVE_SELL_VALUE.common + PASSIVE_SELL_VALUE.legendary);
        expect(legendary.passiveScrolls).toEqual({ Brawn: 1 });
    });

    it("clamps to what is held", () => {
        const before = mage({ coins: 0, passiveScrolls: { Kindling: 2 } });
        const state = gameReducer(before, sellPassiveScroll("Kindling", 10));
        expect(state.coins).toBe(2 * PASSIVE_SELL_VALUE.epic);
        expect(state.passiveScrolls).toEqual({});
    });

    it("refuses outside town, non-positive or non-finite counts and unheld ids", () => {
        const before = mage({ passiveScrolls: { Brawn: 1 } });
        const away = { ...before, currentArea: "forest" };
        expect(gameReducer(away, sellPassiveScroll("Brawn", 1))).toEqual(away);
        expect(gameReducer(before, sellPassiveScroll("Brawn", 0))).toEqual(before);
        expect(gameReducer(before, sellPassiveScroll("Brawn", -2))).toEqual(before);
        expect(gameReducer(before, sellPassiveScroll("Brawn", NaN))).toEqual(before);
        expect(gameReducer(before, sellPassiveScroll("Brawn", Infinity))).toEqual(before);
        expect(gameReducer(before, sellPassiveScroll("Vigor", 1))).toEqual(before);
    });
});

describe("dispelPassiveScroll", () => {
    const first = () => 0;

    it("dispels one scroll for the fee and removes a 0 count", () => {
        const before = mage({ coins: 100, passiveScrolls: { Brawn: 2 } });
        const once = gameReducer(before, dispelPassiveScroll("Brawn"));
        expect(once.passiveScrolls).toEqual({ Brawn: 1 });
        expect(once.coins).toBe(100 - SCROLL_DISPEL_COST);
        expect(componentTotal(once.components, "cloth")).toBe(2);
        const twice = gameReducer(once, dispelPassiveScroll("Brawn"));
        expect(twice.passiveScrolls).toEqual({});
    });

    it.each(PASSIVE_TIERS)("returns the %s tier's components and specials", (tier) => {
        const id = BY_TIER[tier];
        const before = mage({ coins: 100, passiveScrolls: { [id]: 2 }, specials: {} });
        const state = gameReducer(before, dispelPassiveScroll(id, first));
        expect(state.passiveScrolls).toEqual({ [id]: 1 });
        expect(state.coins).toBe(100 - SCROLL_DISPEL_COST);
        const { materials, specials } = PASSIVE_DISPEL_RETURN[tier];
        for (const [type, count] of Object.entries(materials) as [ComponentType, number][]) {
            expect(componentTotal(state.components, type)).toBe(count);
        }
        const held = Object.values(state.specials).reduce((sum, n) => sum + n, 0);
        expect(held).toBe(specials);
    });

    it("rolls slottable specials only, never the Soul Prism", () => {
        const pool = SPECIAL_ITEMS.filter(isSlottableSpecial).map((s) => s.id);
        expect(rollPassiveDispelSpecials("Explosive", first)).toEqual([pool[0], pool[0], pool[0]]);
        const last = rollPassiveDispelSpecials("Kindling", () => 0.9999);
        expect(last).toEqual([pool[pool.length - 1]]);
        expect(last).not.toContain("soul-prism");
        expect(rollPassiveDispelSpecials("Brawn")).toEqual([]);
    });

    it("works on a learned passive's scroll", () => {
        const before = mage({
            coins: 100,
            learnedPassives: ["Brawn"],
            passiveScrolls: { Brawn: 1 },
        });
        expect(gameReducer(before, dispelPassiveScroll("Brawn")).passiveScrolls).toEqual({});
    });

    it("refuses outside town, without a scroll, for an unknown id or when short on coins", () => {
        const before = mage({ coins: 100, passiveScrolls: { Brawn: 1 } });
        const away = { ...before, currentArea: "forest" };
        expect(gameReducer(away, dispelPassiveScroll("Brawn"))).toEqual(away);
        expect(gameReducer(before, dispelPassiveScroll("Vigor"))).toEqual(before);
        expect(gameReducer(before, dispelPassiveScroll("Ghost" as PassiveType))).toEqual(before);
        const poor = { ...before, coins: SCROLL_DISPEL_COST - 1 };
        expect(gameReducer(poor, dispelPassiveScroll("Brawn"))).toEqual(poor);
    });

    it("refuses a payload whose specials don't match the tier", () => {
        const before = mage({ coins: 100, passiveScrolls: { Kindling: 1 } });
        const forged = (specials: string[]) => ({
            type: dispelPassiveScroll.type,
            payload: { id: "Kindling" as PassiveType, specials },
        });
        expect(gameReducer(before, forged([]))).toEqual(before);
        expect(gameReducer(before, forged(["soul-prism"]))).toEqual(before);
        expect(gameReducer(before, forged(["nope"]))).toEqual(before);
    });
});

describe("attunePassiveScroll (#901)", () => {
    const SPECIALS = ["ember-core", "frost-shard", "void-pearl"];
    const FIRE = schoolLegendaries("fire");
    const EPICS = (Object.keys(PASSIVE_DEFS) as PassiveType[]).flatMap((id) => {
        const def = PASSIVE_DEFS[id];
        return def.tier === "epic" ? [{ id, school: def.school }] : [];
    });
    const ready = (overrides: Partial<GameState> = {}) =>
        mage({
            coins: 200,
            passiveScrolls: { Kindling: 2 },
            specials: { "ember-core": 1, "frost-shard": 2, "void-pearl": 1 },
            ...overrides,
        });

    it("consumes the epic, the 3 specials and the coins for 1 legendary of its school", () => {
        const state = gameReducer(
            ready(),
            attunePassiveScroll("Kindling", SPECIALS, () => 0)
        );
        expect(state.coins).toBe(200 - PASSIVE_ATTUNE_COST.coins);
        expect(state.specials).toEqual({ "frost-shard": 1 });
        expect(state.passiveScrolls).toEqual({ Kindling: 1, [FIRE[0]!]: 1 });
    });

    it("takes any mix of specials, including 3 of one", () => {
        const before = ready({ specials: { "troll-heart": 4 } });
        const three = ["troll-heart", "troll-heart", "troll-heart"];
        const state = gameReducer(
            before,
            attunePassiveScroll("Kindling", three, () => 0)
        );
        expect(state.specials).toEqual({ "troll-heart": 1 });
    });

    it.each(EPICS)("gives $id a legendary of its school ($school)", ({ id, school }) => {
        for (const roll of [0, 0.5, 0.9999]) {
            const before = ready({ passiveScrolls: { [id]: 1 } });
            const state = gameReducer(
                before,
                attunePassiveScroll(id, SPECIALS, () => roll)
            );
            const got = Object.keys(state.passiveScrolls) as PassiveType[];
            expect(got).toHaveLength(1);
            expect(schoolLegendaries(school)).toContain(got[0]);
        }
    });

    it("attunes an off-school epic (a Mage's Hunger → a dark legendary)", () => {
        const before = ready({ passiveScrolls: { Hunger: 1 } });
        const state = gameReducer(
            before,
            attunePassiveScroll("Hunger", SPECIALS, () => 0)
        );
        expect(state.passiveScrolls).toEqual({ [schoolLegendaries("dark")[0]!]: 1 });
    });

    it("prefers a legendary the player hasn't learned", () => {
        const left = FIRE[FIRE.length - 1]!;
        const before = ready({ learnedPassives: FIRE.slice(0, -1) });
        for (const roll of [0, 0.5, 0.9999]) {
            const state = gameReducer(
                before,
                attunePassiveScroll("Kindling", SPECIALS, () => roll)
            );
            expect(state.passiveScrolls[left]).toBe(1);
        }
    });

    it("falls back to any of the school's legendaries once all are learned", () => {
        const before = ready({ learnedPassives: [...FIRE] });
        const first = gameReducer(
            before,
            attunePassiveScroll("Kindling", SPECIALS, () => 0)
        );
        expect(first.passiveScrolls[FIRE[0]!]).toBe(1);
        const last = gameReducer(
            before,
            attunePassiveScroll("Kindling", SPECIALS, () => 0.9999)
        );
        expect(last.passiveScrolls[FIRE[FIRE.length - 1]!]).toBe(1);
    });

    it("refuses outside town", () => {
        const away = { ...ready(), currentArea: "forest" };
        expect(gameReducer(away, attunePassiveScroll("Kindling", SPECIALS))).toEqual(away);
    });

    it("refuses when short on inputs: epic scroll, specials or coins", () => {
        const before = ready();
        // No such scroll held; not an epic; unknown id.
        expect(gameReducer(before, attunePassiveScroll("InnerBlaze", SPECIALS))).toEqual(before);
        const brawn = ready({ passiveScrolls: { Brawn: 1, Explosive: 1 } });
        expect(gameReducer(brawn, attunePassiveScroll("Brawn", SPECIALS))).toEqual(brawn);
        expect(gameReducer(brawn, attunePassiveScroll("Explosive", SPECIALS))).toEqual(brawn);
        const ghost = attunePassiveScroll("Ghost" as PassiveType, SPECIALS);
        expect(gameReducer(before, ghost)).toEqual(before);
        // Fewer than 3 specials, ones not held, too many, or the Soul Prism.
        const two = ["ember-core", "frost-shard"];
        expect(gameReducer(before, attunePassiveScroll("Kindling", two))).toEqual(before);
        const notHeld = ["ember-core", "ember-core", "frost-shard"];
        expect(gameReducer(before, attunePassiveScroll("Kindling", notHeld))).toEqual(before);
        const four = [...SPECIALS, "frost-shard"];
        expect(gameReducer(before, attunePassiveScroll("Kindling", four))).toEqual(before);
        const prisms = ready({ specials: { "soul-prism": 3 } });
        const prism = attunePassiveScroll("Kindling", ["soul-prism", "soul-prism", "soul-prism"]);
        expect(gameReducer(prisms, prism)).toEqual(prisms);
        // Short on coins.
        const poor = ready({ coins: PASSIVE_ATTUNE_COST.coins - 1 });
        expect(gameReducer(poor, attunePassiveScroll("Kindling", SPECIALS))).toEqual(poor);
    });

    it("refuses a forged roll", () => {
        const before = ready();
        for (const roll of [-0.1, 1, NaN, "0" as unknown as number]) {
            const forged = {
                type: attunePassiveScroll.type,
                payload: { id: "Kindling" as PassiveType, specials: SPECIALS, roll },
            };
            expect(gameReducer(before, forged)).toEqual(before);
        }
    });
});

describe("passive save migration", () => {
    it("an old save without passive fields loads empty lists", () => {
        const save = { ...mage() } as Record<string, unknown>;
        delete save.learnedPassives;
        delete save.passiveScrolls;
        delete save.passiveLoadout;
        const loaded = gameReducer(init(), loadGame(save as SaveArg));
        expect(loaded.learnedPassives).toEqual([]);
        expect(loaded.passiveScrolls).toEqual({});
        expect(loaded.passiveLoadout).toEqual(slots());
    });

    it("drops unknown ids, duplicates and bad counts", () => {
        expect(
            migratePassives({
                learnedPassives: ["Brawn", "Ghost", "Brawn", 3, "Kindling"],
                passiveScrolls: {
                    Vigor: 2,
                    Ghost: 1,
                    Brawn: 0,
                    Insight: -1,
                    Thrift: 1.5,
                    Spite: "2",
                },
            })
        ).toEqual({
            learnedPassives: ["Brawn", "Kindling"],
            passiveScrolls: { Vigor: 2 },
            passiveLoadout: slots(),
            passivePity: 0,
        });
    });

    it("keeps only learned passives in the loadout, each once, at ABILITY_SLOTS length", () => {
        const { passiveLoadout } = migratePassives({
            learnedPassives: ["Brawn", "Vigor", "Hunger"],
            passiveLoadout: ["Brawn", "Insight", "Brawn", "Ghost", "Vigor", "Hunger"],
        });
        expect(passiveLoadout).toEqual(["Brawn", null, null, null, "Vigor"]);
    });

    it("keeps a slotted off-school passive (shown inactive, not unslotted)", () => {
        const save = {
            ...mage(),
            learnedPassives: ["Hunger"],
            passiveLoadout: slots("Hunger"),
        } as unknown as SaveArg;
        expect(gameReducer(init(), loadGame(save)).passiveLoadout).toEqual(slots("Hunger"));
    });

    it("never throws on malformed passive fields", () => {
        const save = {
            ...mage(),
            learnedPassives: "Brawn",
            passiveScrolls: ["Brawn"],
            passiveLoadout: 3,
        } as unknown as SaveArg;
        const loaded = gameReducer(init(), loadGame(save));
        expect(loaded.learnedPassives).toEqual([]);
        expect(loaded.passiveScrolls).toEqual({});
        expect(loaded.passiveLoadout).toEqual(slots());
    });

    it("round-trips passives through a JSON save", () => {
        const played = gameReducer(
            gameReducer(
                mage({ passiveScrolls: { Kindling: 2, Brawn: 1 } }),
                readPassiveScroll("Kindling")
            ),
            equipPassive(3, "Kindling")
        );
        const save = JSON.parse(JSON.stringify(played)) as SaveArg;
        const loaded = gameReducer(init(), loadGame(save));
        expect(loaded.learnedPassives).toEqual(["Kindling"]);
        expect(loaded.passiveScrolls).toEqual({ Kindling: 1, Brawn: 1 });
        expect(loaded.passiveLoadout).toEqual([null, null, null, "Kindling", null]);
    });
});

describe("passive stats on a gear change (F2)", () => {
    const sword: LootItem = {
        __typename: "Item",
        id: "sword",
        category: "weapon",
        color: "#ffffff",
        icon: "sword",
        set: "weapon",
        uuid: "uuid-sword",
        // +20 attack power (pool 40 / 2).
        stats: [{ id: "s1", name: "attack_power", value: 40 }],
        cost: 30,
        name: "Test Sword",
    };
    const geared = (overrides: Partial<GameState> = {}) =>
        mage({
            base_stats: { attack_power: 80, critical_chance: 10, health_max: 800 },
            ...overrides,
        });

    it("applies the active passives' % to the total after gear; crit in points", () => {
        const state = geared({
            learnedPassives: ["Brawn", "Precision", "Vigor"],
            passiveLoadout: slots("Brawn", "Precision", "Vigor"),
        });
        const next = gameReducer(state, equipLoot(sword));
        // base_stats stays the passive-free source.
        expect(next.base_stats.attack_power).toBe(100);
        expect(next.stats.attack_power).toBeCloseTo(105); // (80 + 20) × 1.05
        expect(next.stats.critical_chance).toBe(12); // 10 + 2 points
        expect(next.stats.health_max).toBeCloseTo(848); // 800 × 1.06

        const back = gameReducer(next, unequipLoot(sword));
        expect(back.base_stats.attack_power).toBe(80);
        expect(back.stats.attack_power).toBeCloseTo(84);
    });

    it("skips an inactive legendary (its ability isn't slotted)", () => {
        // Explosive (+6% MP) needs Fireball; nothing is slotted.
        const state = geared({
            learnedPassives: ["Explosive"],
            passiveLoadout: slots("Explosive"),
            abilityLoadout: [null, null, null, null, null],
            base_stats: { magic_power: 100 },
        });
        expect(gameReducer(state, equipLoot(sword)).stats.magic_power).toBe(100);
    });
});

describe("passive stats on load and base-stat seeding (F2)", () => {
    const withBrawn = {
        learnedPassives: ["Brawn"] as PassiveType[],
        passiveLoadout: slots("Brawn"),
    };

    it("a loaded save with Brawn equipped reads the bonus before any change", () => {
        // Stale passive-free stats in the save (and a boon delta, transient).
        const save = JSON.parse(
            JSON.stringify(
                mage({
                    ...withBrawn,
                    base_stats: { attack_power: 100, health_max: 800 },
                    stats: { attack_power: 150, health_max: 800, shield: 3 },
                })
            )
        ) as SaveArg;
        const loaded = gameReducer(init(), loadGame(save));
        expect(loaded.stats.attack_power).toBeCloseTo(105);
        expect(loaded.stats.health_max).toBe(800);
        // Stats-only keys are kept.
        expect(loaded.stats.shield).toBe(3);
        expect(loaded.base_stats.attack_power).toBe(100);
    });

    it("a save without base stats keeps its stats as they are", () => {
        const save = { character: "Mage", stats: { health_max: 1420 } } as SaveArg;
        expect(gameReducer(init(), loadGame(save)).stats).toEqual({ health_max: 1420 });
    });

    it("a freshly started run seeding base stats applies the equipped passives", () => {
        const seeded = gameReducer(
            mage(withBrawn),
            setBaseStats({ attack_power: 100, magic_power: 50 })
        );
        expect(seeded.stats.attack_power).toBeCloseTo(105);
        expect(seeded.stats.magic_power).toBe(50);
        expect(seeded.base_stats.attack_power).toBe(100);
    });
});
