// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
    COMPONENT_DEFS,
    SCROLL_DISPEL_COST,
    SPELL_DEFS,
    SPELL_RECIPES,
    SPECIAL_RECIPES,
    specialById,
} from "@/types/game";
import type { ComponentType, SpellType } from "@/types/game";
import {
    PASSIVE_TRADE_STATUS,
    craftStatus,
    dispelStatus,
    passiveDispelStatus,
    dispelYield,
    levelMultiplier,
    specialCraftStatus,
    tradeStatus,
} from "./spellCraft";
import type { CraftContext } from "./spellCraft";

const ctx = (overrides: Partial<CraftContext> = {}): CraftContext => ({
    ascension: null,
    spellRecipes: [],
    scrolls: {},
    components: [],
    specials: {},
    coins: 0,
    ...overrides,
});

const fireball = SPELL_RECIPES.Fireball;
const stocked = () =>
    (Object.entries(fireball.materials) as [string, number][]).map(([type, n]) => ({
        id: type,
        type: type as "cloth",
        quantity: n,
    }));

describe("SPELL_RECIPES", () => {
    // Every ability needs a recipe (AGENTS.md → New ability).
    it("has a recipe for every spell", () => {
        expect(Object.keys(SPELL_RECIPES).sort()).toEqual(Object.keys(SPELL_DEFS).sort());
    });

    it.each(Object.keys(SPELL_RECIPES) as SpellType[])("%s recipe is valid", (spell) => {
        const { materials, coins, special } = SPELL_RECIPES[spell];
        expect(Object.keys(materials).length).toBeGreaterThan(0);
        for (const [type, n] of Object.entries(materials)) {
            expect(COMPONENT_DEFS).toHaveProperty(type);
            expect(n).toBeGreaterThan(0);
        }
        expect(coins).toBeGreaterThan(0);
        expect(specialById(special)).toBeDefined();
    });
});

describe("dispelYield", () => {
    it("scales ×3 per level above L1", () => {
        expect([1, 2, 3].map((l) => levelMultiplier(l as 1 | 2 | 3))).toEqual([1, 3, 9]);
        const y = dispelYield("Fireball", 2);
        expect(y.specials).toBe(3);
        expect(y.special).toBe(fireball.special);
        for (const [type, n] of Object.entries(fireball.materials)) {
            expect(y.materials[type as "cloth"]).toBe(n * 3);
        }
    });
});

describe("tradeStatus", () => {
    it("is enabled for a held scroll of an unlearnt recipe", () => {
        const s = tradeStatus(ctx({ scrolls: { Fireball: { 2: 1 } } }), "Fireball", 2);
        expect(s).toEqual({ enabled: true, hint: "Trade to learn the Fireball recipe." });
    });

    it("is disabled when not held or already known", () => {
        expect(tradeStatus(ctx(), "Fireball", 1).hint).toBe("No scroll to trade.");
        const known = ctx({ spellRecipes: ["Fireball"], scrolls: { Fireball: { 1: 1 } } });
        expect(tradeStatus(known, "Fireball", 1)).toEqual({
            enabled: false,
            hint: "Fireball recipe already known.",
        });
    });
});

describe("craftStatus", () => {
    const ready = (overrides: Partial<CraftContext> = {}) =>
        ctx({
            spellRecipes: ["Fireball"],
            components: stocked(),
            specials: { [fireball.special]: 1 },
            coins: fireball.coins,
            ...overrides,
        });

    it("is enabled with everything held", () => {
        expect(craftStatus(ready(), "Fireball")).toEqual({
            enabled: true,
            hint: "Crafts 1 Fireball L1.",
        });
    });

    it("asks for the recipe first", () => {
        expect(craftStatus(ready({ spellRecipes: [] }), "Fireball")).toEqual({
            enabled: false,
            hint: "Trade a Fireball scroll to learn its recipe.",
        });
    });

    it("lists every shortfall, special and coins included", () => {
        const s = craftStatus(ready({ components: [], specials: {}, coins: 0 }), "Fireball");
        expect(s.enabled).toBe(false);
        for (const type of Object.keys(fireball.materials)) {
            expect(s.hint).toContain(COMPONENT_DEFS[type as "cloth"].name);
        }
        expect(s.hint).toContain(`1 ${specialById(fireball.special)?.name}`);
        expect(s.hint).toContain(`${fireball.coins} more coins`);
    });
});

describe("SPECIAL_RECIPES", () => {
    it("Soul Prism: 5 Ember Core + 5 Frost Shard + 5 Void Pearl + 200 coins", () => {
        expect(SPECIAL_RECIPES["soul-prism"]).toEqual({
            specials: { "ember-core": 5, "frost-shard": 5, "void-pearl": 5 },
            coins: 200,
        });
        for (const id of Object.keys(SPECIAL_RECIPES["soul-prism"].specials)) {
            expect(specialById(id)).toBeDefined();
        }
    });
});

describe("specialCraftStatus", () => {
    const prism = SPECIAL_RECIPES["soul-prism"];

    it("is enabled with the specials and coins, no recipe needed", () => {
        const s = specialCraftStatus(
            ctx({ specials: { ...prism.specials }, coins: prism.coins }),
            "soul-prism"
        );
        expect(s).toEqual({ enabled: true, hint: "Crafts 1 Soul Prism." });
    });

    it("lists every shortfall in the spell recipes' Need … form", () => {
        const s = specialCraftStatus(
            ctx({ specials: { "ember-core": 5, "frost-shard": 2 }, coins: 150 }),
            "soul-prism"
        );
        expect(s).toEqual({
            enabled: false,
            hint: "Need 3 more Frost Shard, 5 more Void Pearl, 50 more coins.",
        });
    });
});

describe("dispelStatus", () => {
    const held = (overrides: Partial<CraftContext> = {}) =>
        ctx({
            spellRecipes: ["Fireball"],
            scrolls: { Fireball: { 1: 1 } },
            coins: SCROLL_DISPEL_COST,
            ...overrides,
        });

    it("is enabled and states the yield and fee", () => {
        const s = dispelStatus(held(), "Fireball", 1);
        expect(s.enabled).toBe(true);
        expect(s.hint).toContain(`1 ${specialById(fireball.special)?.name}`);
        expect(s.hint).toContain(`for ${SCROLL_DISPEL_COST} coins`);
    });

    it("is disabled when not held, not learnt, or short on the fee", () => {
        expect(dispelStatus(held({ scrolls: {} }), "Fireball", 1).enabled).toBe(false);
        expect(dispelStatus(held({ spellRecipes: [] }), "Fireball", 1).hint).toBe(
            "Learn its recipe first (Trade)."
        );
        expect(dispelStatus(held({ coins: 0 }), "Fireball", 1).enabled).toBe(false);
    });
});

describe("Verdict recipe access", () => {
    const ready = (ascended: boolean) => {
        const recipe = SPELL_RECIPES.Verdict;
        return ctx({
            ascension: ascended ? { class: "necromancer", second: "Occultist" } : null,
            scrolls: { Verdict: { 1: 1 } },
            components: Object.entries(recipe.materials).map(([type, quantity]) => ({
                id: type,
                type: type as ComponentType,
                quantity,
            })),
            coins: recipe.coins,
            specials: { [recipe.special]: 1 },
        });
    };
    it("gates trade and craft on ascension, including an unrelated school pairing", () => {
        for (const ascended of [false, true]) {
            const context = ready(ascended);
            expect(tradeStatus(context, "Verdict", 1).enabled).toBe(ascended);
            context.spellRecipes = ["Verdict"];
            expect(craftStatus(context, "Verdict").enabled).toBe(ascended);
        }
    });
});

describe("Shatter recipe access", () => {
    const ready = (ascended: boolean) => {
        const recipe = SPELL_RECIPES.Shatter;
        return ctx({
            ascension: ascended ? { class: "priest", second: "Cleric" } : null,
            scrolls: { Shatter: { 1: 1 } },
            components: Object.entries(recipe.materials).map(([type, quantity]) => ({
                id: type,
                type: type as ComponentType,
                quantity,
            })),
            coins: recipe.coins,
            specials: { [recipe.special]: 1 },
        });
    };
    it("gates trade and craft on ascension, including an unrelated school pairing", () => {
        for (const ascended of [false, true]) {
            const context = ready(ascended);
            expect(tradeStatus(context, "Shatter", 1).enabled).toBe(ascended);
            context.spellRecipes = ["Shatter"];
            expect(craftStatus(context, "Shatter").enabled).toBe(ascended);
        }
    });
});

describe("Granite Sigil Arcanum access", () => {
    it("uses the approved recipe and requires ascension for trade and craft", () => {
        expect(SPELL_RECIPES.GraniteSigil).toEqual({
            materials: { scrap: 10, bone: 6, "troll-hide": 2 },
            coins: 60,
            special: "troll-heart",
        });
        const stocked = ctx({
            coins: 60,
            components: [
                { id: "scrap", type: "scrap", quantity: 10 },
                { id: "bone", type: "bone", quantity: 6 },
                { id: "hide", type: "troll-hide", quantity: 2 },
            ],
            specials: { "troll-heart": 1 },
            scrolls: { GraniteSigil: { 1: 1 } },
        });
        for (const ascension of [null, { class: "priest", second: "Cleric" }] as const) {
            const context = { ...stocked, ascension };
            expect(tradeStatus(context, "GraniteSigil", 1).enabled).toBe(ascension !== null);
            context.spellRecipes = ["GraniteSigil"];
            expect(craftStatus(context, "GraniteSigil").enabled).toBe(ascension !== null);
        }
    });
});

describe("Sanguine Pact Arcanum access", () => {
    it("uses the approved recipe and requires ascension for trade and craft", () => {
        expect(SPELL_RECIPES.SanguinePact).toEqual({
            materials: { bone: 8, ichor: 6, "devil-tail": 2 },
            coins: 60,
            special: "ember-core",
        });
        const stocked = ctx({
            coins: 60,
            components: [
                { id: "bone", type: "bone", quantity: 8 },
                { id: "ichor", type: "ichor", quantity: 6 },
                { id: "tail", type: "devil-tail", quantity: 2 },
            ],
            specials: { "ember-core": 1 },
            scrolls: { SanguinePact: { 1: 1 } },
        });
        for (const ascension of [null, { class: "warlock", second: "Occultist" }] as const) {
            const context = { ...stocked, ascension };
            expect(tradeStatus(context, "SanguinePact", 1).enabled).toBe(ascension !== null);
            context.spellRecipes = ["SanguinePact"];
            expect(craftStatus(context, "SanguinePact").enabled).toBe(ascension !== null);
        }
    });
});

describe("Raise Thrall Arcanum access", () => {
    it("uses the approved recipe and requires ascension for trade and craft", () => {
        expect(SPELL_RECIPES.RaiseThrall).toEqual({
            materials: { bone: 12, ichor: 4, "grave-dust": 3 },
            coins: 90,
            special: "void-pearl",
        });
        const stocked = ctx({
            coins: 90,
            components: [
                { id: "bone", type: "bone", quantity: 12 },
                { id: "ichor", type: "ichor", quantity: 4 },
                { id: "dust", type: "grave-dust", quantity: 3 },
            ],
            specials: { "void-pearl": 1 },
            scrolls: { RaiseThrall: { 1: 1 } },
        });
        for (const ascension of [null, { class: "warlock", second: "Occultist" }] as const) {
            const context = { ...stocked, ascension };
            expect(tradeStatus(context, "RaiseThrall", 1).enabled).toBe(ascension !== null);
            context.spellRecipes = ["RaiseThrall"];
            expect(craftStatus(context, "RaiseThrall").enabled).toBe(ascension !== null);
        }
    });
});

describe("Entangle Arcanum access", () => {
    it("uses the approved recipe and requires ascension for trade and craft", () => {
        expect(SPELL_RECIPES.Entangle).toEqual({
            materials: { cloth: 8, bone: 4, "mycelium-heart": 2 },
            coins: 60,
            special: "troll-heart",
        });
        const stocked = ctx({
            coins: 60,
            components: [
                { id: "cloth", type: "cloth", quantity: 8 },
                { id: "bone", type: "bone", quantity: 4 },
                { id: "heart", type: "mycelium-heart", quantity: 2 },
            ],
            specials: { "troll-heart": 1 },
            scrolls: { Entangle: { 1: 1 } },
        });
        for (const ascension of [null, { class: "druid", second: "Cleric" }] as const) {
            const context = { ...stocked, ascension };
            expect(tradeStatus(context, "Entangle", 1).enabled).toBe(ascension !== null);
            context.spellRecipes = ["Entangle"];
            expect(craftStatus(context, "Entangle").enabled).toBe(ascension !== null);
        }
    });
});

describe("Eruption Arcanum access", () => {
    it("uses the approved recipe and requires ascension for trade and craft", () => {
        expect(SPELL_RECIPES.Eruption).toEqual({
            materials: { scrap: 10, bone: 6, "dino-scale": 2 },
            coins: 70,
            special: "ember-core",
        });
        const stocked = ctx({
            coins: 70,
            components: [
                { id: "scrap", type: "scrap", quantity: 10 },
                { id: "bone", type: "bone", quantity: 6 },
                { id: "scale", type: "dino-scale", quantity: 2 },
            ],
            specials: { "ember-core": 1 },
            scrolls: { Eruption: { 1: 1 } },
        });
        for (const ascension of [null, { class: "elementalist", second: "Mage" }] as const) {
            const context = { ...stocked, ascension };
            expect(tradeStatus(context, "Eruption", 1).enabled).toBe(ascension !== null);
            context.spellRecipes = ["Eruption"];
            expect(craftStatus(context, "Eruption").enabled).toBe(ascension !== null);
        }
    });
});

describe("Absolution Arcanum access", () => {
    it("uses the approved recipe and requires ascension for trade and craft", () => {
        expect(SPELL_RECIPES.Absolution).toEqual({
            materials: { cloth: 8, scrap: 6, "devil-tail": 2 },
            coins: 60,
            special: "elder-spore",
        });
        const stocked = ctx({
            coins: 60,
            components: [
                { id: "cloth", type: "cloth", quantity: 8 },
                { id: "scrap", type: "scrap", quantity: 6 },
                { id: "tail", type: "devil-tail", quantity: 2 },
            ],
            specials: { "elder-spore": 1 },
            scrolls: { Absolution: { 1: 1 } },
        });
        for (const ascension of [null, { class: "priest", second: "Cleric" }] as const) {
            const context = { ...stocked, ascension };
            expect(tradeStatus(context, "Absolution", 1).enabled).toBe(ascension !== null);
            context.spellRecipes = ["Absolution"];
            expect(craftStatus(context, "Absolution").enabled).toBe(ascension !== null);
        }
    });
});

describe("Miasma Arcanum access", () => {
    it("uses the approved recipe and requires ascension for trade and craft", () => {
        expect(SPELL_RECIPES.Miasma).toEqual({
            materials: { bone: 8, ichor: 6, "bog-eye": 2 },
            coins: 70,
            special: "lich-phylactery",
        });
        const stocked = ctx({
            coins: 70,
            components: [
                { id: "bone", type: "bone", quantity: 8 },
                { id: "ichor", type: "ichor", quantity: 6 },
                { id: "eye", type: "bog-eye", quantity: 2 },
            ],
            specials: { "lich-phylactery": 1 },
            scrolls: { Miasma: { 1: 1 } },
        });
        for (const ascension of [null, { class: "warlock", second: "Mage" }] as const) {
            const context = { ...stocked, ascension };
            expect(tradeStatus(context, "Miasma", 1).enabled).toBe(ascension !== null);
            context.spellRecipes = ["Miasma"];
            expect(craftStatus(context, "Miasma").enabled).toBe(ascension !== null);
        }
    });
});

describe("Petrify Arcanum access", () => {
    it("uses the proposed recipe and requires ascension for trade and craft", () => {
        expect(SPELL_RECIPES.Petrify).toEqual({
            materials: { scrap: 8, bone: 6, "troll-hide": 2 },
            coins: 60,
            special: "frost-shard",
        });
        const stocked = ctx({
            coins: 60,
            components: [
                { id: "scrap", type: "scrap", quantity: 8 },
                { id: "bone", type: "bone", quantity: 6 },
                { id: "hide", type: "troll-hide", quantity: 2 },
            ],
            specials: { "frost-shard": 1 },
            scrolls: { Petrify: { 1: 1 } },
        });
        for (const ascension of [null, { class: "priest", second: "Cleric" }] as const) {
            const context = { ...stocked, ascension };
            expect(tradeStatus(context, "Petrify", 1).enabled).toBe(ascension !== null);
            context.spellRecipes = ["Petrify"];
            expect(craftStatus(context, "Petrify").enabled).toBe(ascension !== null);
        }
    });
});

describe("Immolate Arcanum access", () => {
    it("uses the approved recipe and requires ascension for trade and craft", () => {
        expect(SPELL_RECIPES.Immolate).toEqual({
            materials: { cloth: 6, ichor: 6, "devil-tail": 2 },
            coins: 60,
            special: "infernal-brand",
        });
        const stocked = ctx({
            coins: 60,
            components: [
                { id: "cloth", type: "cloth", quantity: 6 },
                { id: "ichor", type: "ichor", quantity: 6 },
                { id: "tail", type: "devil-tail", quantity: 2 },
            ],
            specials: { "infernal-brand": 1 },
            scrolls: { Immolate: { 1: 1 } },
        });
        for (const ascension of [null, { class: "priest", second: "Cleric" }] as const) {
            const context = { ...stocked, ascension };
            expect(tradeStatus(context, "Immolate", 1).enabled).toBe(ascension !== null);
            context.spellRecipes = ["Immolate"];
            expect(craftStatus(context, "Immolate").enabled).toBe(ascension !== null);
        }
    });
});

describe("Rime Aegis Arcanum access", () => {
    it("uses the approved recipe and requires ascension for trade and craft", () => {
        expect(SPELL_RECIPES.RimeAegis).toEqual({
            materials: { cloth: 8, ichor: 5, "ice-shuriken": 2 },
            coins: 60,
            special: "frost-shard",
        });
        const stocked = ctx({
            coins: 60,
            components: [
                { id: "cloth", type: "cloth", quantity: 8 },
                { id: "ichor", type: "ichor", quantity: 5 },
                { id: "shuriken", type: "ice-shuriken", quantity: 2 },
            ],
            specials: { "frost-shard": 1 },
            scrolls: { RimeAegis: { 1: 1 } },
        });
        for (const ascension of [null, { class: "monk", second: "Occultist" }] as const) {
            const context = { ...stocked, ascension };
            expect(tradeStatus(context, "RimeAegis", 1).enabled).toBe(ascension !== null);
            context.spellRecipes = ["RimeAegis"];
            expect(craftStatus(context, "RimeAegis").enabled).toBe(ascension !== null);
        }
    });
});

describe("passive scrolls at the Arcanum (#896)", () => {
    const held = { passiveScrolls: { Kindling: 1 } };

    it("never trade", () => {
        expect(PASSIVE_TRADE_STATUS).toEqual({ enabled: false, hint: "Passives have no recipe." });
    });

    it("dispel for the flat fee, stating the tier's returns", () => {
        expect(passiveDispelStatus({ ...held, coins: SCROLL_DISPEL_COST }, "Kindling")).toEqual({
            enabled: true,
            hint: `Returns 4 Ichor, 1 random special for ${SCROLL_DISPEL_COST} coins.`,
        });
    });

    it("refuse without the scroll or the fee", () => {
        expect(passiveDispelStatus({ passiveScrolls: {}, coins: 999 }, "Kindling")).toEqual({
            enabled: false,
            hint: "No scroll to dispel.",
        });
        expect(passiveDispelStatus({ ...held, coins: SCROLL_DISPEL_COST - 4 }, "Kindling")).toEqual(
            {
                enabled: false,
                hint: `Need 4 more coins (fee ${SCROLL_DISPEL_COST}).`,
            }
        );
    });
});
