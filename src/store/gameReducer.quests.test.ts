import { describe, expect, it } from "vitest";
import {
    addComponent,
    equipLoot,
    gameReducer,
    loadGame,
    reachLandmark,
    recordKill,
    sellLoot,
    setQuest,
    setCurrentArea,
} from "./gameReducer";
import type { GameState } from "./gameReducer";
import type { LootItem } from "@/types/game";

const init = (): GameState => gameReducer(undefined, { type: "@@INIT" });
const run = (state: GameState, ...actions: { type: string }[]) =>
    actions.reduce((s, a) => gameReducer(s, a as never), state);
const item = { id: "x", set: "body", cost: 30, stats: [] } as unknown as LootItem;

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
