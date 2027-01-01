import { describe, expect, it } from "vitest";
import {
    addComponent,
    attunePassiveScroll,
    combineScrolls,
    craftItem,
    equipLoot,
    gameReducer,
    loadGame,
    reachLandmark,
    readPassiveScroll,
    readScroll,
    recordBossKill,
    recordKill,
    selectCharacter,
    sellLoot,
    setBossKilled,
    setQuest,
    setCurrentArea,
    unseal,
} from "./gameReducer";
import type { GameState } from "./gameReducer";
import { INITIAL_RECIPES, RECIPES, recipeById } from "@/types/game";
import type { ComponentType, LootItem } from "@/types/game";

const init = (): GameState => gameReducer(undefined, { type: "@@INIT" });
const run = (state: GameState, ...actions: { type: string }[]) =>
    actions.reduce((s, a) => gameReducer(s, a as never), state);
const item = { id: "x", set: "body", cost: 30, stats: [] } as unknown as LootItem;

const inTown = (name: "Mage" | "Warrior", overrides: Partial<GameState>): GameState => ({
    ...run(init(), selectCharacter(name)),
    currentArea: "town",
    coins: 99999,
    ...overrides,
});
/** In town knowing one recipe, with exactly its materials. */
const withRecipe = (id: string) =>
    inTown("Warrior", {
        recipes: [id],
        components: Object.entries(recipeById(id)!.materials).map(([type, quantity]) => ({
            id: type,
            type: type as ComponentType,
            quantity: quantity as number,
        })),
    });

describe("quest tracking", () => {
    it("counts Forest kills toward milestone 1, and only in the Forest", () => {
        let s = run(init(), setCurrentArea("desert"), recordKill("boar"));
        expect(s.quests.forestKills).toBe(0);
        s = run(s, setCurrentArea("forest"));
        for (let i = 0; i < 10; i++) s = gameReducer(s, recordKill("boar"));
        expect(s.quests.forestKills).toBe(10);
        expect(s.quests.status[1]).toBe("done");
    });

    it("marks a miniboss kill (8), an equip (2) and a sale (3)", () => {
        const s = run(init(), recordKill("miniboss:boar"), equipLoot(item));
        const sold = run({ ...s, inventory: [item] }, sellLoot(item));
        expect(sold.quests.status[3]).toBe("done");
        expect(s.quests.status).toMatchObject({ 2: "done", 8: "done" });
    });

    it("marks the Standing Stones (4) and 3 Forest POIs (6)", () => {
        let s = run(init(), reachLandmark("forest", "standing-stones"));
        expect(s.quests.status[4]).toBe("done");
        s = run(s, reachLandmark("forest", "fairy-ring"), reachLandmark("desert", "x"));
        expect(s.quests.status[6]).toBeUndefined();
        s = run(s, reachLandmark("forest", "fallen-keep"));
        expect(s.quests.status[6]).toBe("done");
    });

    it("counts Forest parts only once Desert is open (11)", () => {
        let s = init();
        s = { ...s, unlockedBiomes: ["forest"] };
        s = run(s, addComponent("boar-tusk"));
        expect(s.quests.forestParts).toBe(0);
        s = { ...s, unlockedBiomes: ["forest", "desert"] };
        for (let i = 0; i < 10; i++) s = gameReducer(s, addComponent("boar-tusk"));
        expect(s.quests.status[11]).toBe("done");
    });

    it("marks unsealing a scroll (5), but not a refused unseal", () => {
        const s = inTown("Warrior", {
            sealedScrolls: { fire: 1 },
            sealOffers: { fire: ["Fireball", "Enrage", "Retaliation"] },
        });
        expect(run(s, unseal("fire", "Heal")).quests.status[5]).toBeUndefined();
        expect(run(s, unseal("fire", "Enrage")).quests.status[5]).toBe("done");
    });

    it("marks a craft from a schematic (7), but not from a starting recipe", () => {
        const starter = INITIAL_RECIPES[0]!;
        const learnt = RECIPES.find((r) => !INITIAL_RECIPES.includes(r.id))!.id;
        const plain = run(withRecipe(starter), craftItem(starter));
        expect(plain.inventory).toHaveLength(1);
        expect(plain.quests.status[7]).toBeUndefined();
        expect(run(withRecipe(learnt), craftItem(learnt)).quests.status[7]).toBe("done");
    });

    it("marks attuning a passive scroll (9), learned or not, but not a refused one", () => {
        const specials = ["ember-core", "frost-shard", "void-pearl"];
        const s = inTown("Mage", {
            level: { ...init().level, currentLevel: 50 },
            passiveScrolls: { Kindling: 1 },
            specials: { "ember-core": 1, "frost-shard": 1, "void-pearl": 1 },
        });
        const attune = attunePassiveScroll("Kindling", specials, () => 0);
        expect(s.learnedPassives).toEqual([]);
        expect(run(s, attune).quests.status[9]).toBe("done");
        expect(run({ ...s, coins: 0 }, attune).quests.status[9]).toBeUndefined();
    });

    it("marks learning a passive (9), as an old save with one does", () => {
        const s = inTown("Mage", { passiveScrolls: { Kindling: 1 } });
        const learned = run(s, readPassiveScroll("Kindling"));
        expect(learned.learnedPassives).toEqual(["Kindling"]);
        expect(learned.quests.status[9]).toBe("done");
        const refused = run(inTown("Mage", {}), readPassiveScroll("Kindling"));
        expect(refused.quests.status[9]).toBeUndefined();
    });

    it.each([
        ["forest", 10],
        ["desert", 12],
        ["tundra", 14],
    ] as const)("marks the %s boss (%i)", (biome, n) => {
        expect(run(init(), recordBossKill(biome)).quests.status).toEqual({ [n]: "done" });
        expect(run(init(), setBossKilled(biome, true)).quests.status).toEqual({ [n]: "done" });
    });

    it("marks nothing when the tool clears a boss kill", () => {
        const killed = { ...init(), bossKills: { forest: 1 } };
        expect(run(killed, setBossKilled("forest", false)).quests.status).toEqual({});
    });

    it("marks merging a spell to level 3 (13), but not to level 2", () => {
        const s = inTown("Mage", { scrolls: { Fireball: { 1: 3, 2: 3 } } });
        expect(run(s, combineScrolls("Fireball", 1)).quests.status[13]).toBeUndefined();
        expect(run(s, combineScrolls("Fireball", 2)).quests.status[13]).toBe("done");
    });

    it("marks learning a level 3 spell (13), but not a level 2 one", () => {
        const s = inTown("Mage", { scrolls: { Fireball: { 2: 1, 3: 1 } } });
        expect(run(s, readScroll("Fireball", 2)).quests.status[13]).toBeUndefined();
        expect(run(s, readScroll("Fireball", 3)).quests.status[13]).toBe("done");
    });

    it("never ticks on an action that changed nothing", () => {
        const s = init();
        const sold = gameReducer(s, addComponent("not-a-part" as never));
        expect(sold).toBe(s);
    });

    it("sets one milestone from the Progression tool", () => {
        let s = run(init(), setQuest(5, "paid"));
        expect(s.quests.status[5]).toBe("paid");
        s = run(s, setQuest(5, "open"));
        expect(s.quests.status[5]).toBeUndefined();
    });

    it("gives an old save its quest state on load", () => {
        const s = gameReducer(
            init(),
            loadGame({ character: "Warrior", bestiary: { boar: { kills: 10, seenDrops: [] } } })
        );
        expect(s.quests.status[1]).toBe("done");
    });
});
