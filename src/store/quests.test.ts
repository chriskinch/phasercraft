// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configureStore } from "@reduxjs/toolkit";
import { gameReducer, loadGame, setQuest } from "./gameReducer";
import { runtimeReducer } from "./runtimeReducer";
import { visitQuestBoard } from "./quests";
import { MILESTONES } from "@/lib/questBoard";
import { qualityOfColor } from "@/lib/armoryClient";
import { INITIAL_RECIPES, PASSIVE_TYPES, SPECIAL_DROP_POOL } from "@/types/game";
import * as saveStorage from "@services/saveStorage";

// A visit to the quest board (#1165): what each reward puts in the game, and
// that a payout is saved so a reload can't pay it again.

const makeStore = () =>
    configureStore({
        reducer: { game: gameReducer, runtime: runtimeReducer },
        middleware: (m) => m({ serializableCheck: false, immutableCheck: false }),
    });

describe("visitQuestBoard", () => {
    let store: ReturnType<typeof makeStore>;
    const game = () => store.getState().game;

    beforeEach(() => {
        store = makeStore();
        store.dispatch(loadGame({ character: "Mage", saveSlot: "slot_a", coins: 0 }));
        vi.spyOn(saveStorage, "writeSave").mockReturnValue(true);
    });
    afterEach(() => vi.restoreAllMocks());

    // Pays milestone `n` alone: the ones before it are already paid.
    const payOnly = (n: number) => {
        for (const m of MILESTONES) store.dispatch(setQuest(m.n, m.n < n ? "paid" : "open"));
        store.dispatch(setQuest(n, "done"));
        expect(visitQuestBoard(store as never, () => 0)).toEqual([n]);
        expect(game().quests.status[n]).toBe("paid");
    };

    it("pays coins", () => {
        payOnly(3);
        expect(game().coins).toBe(100);
    });

    it.each([
        [2, "body", "common"],
        [10, "weapon", "rare"],
        [12, "weapon", "epic"],
    ])("pays milestone %i's gear into the bags: %s, %s", (n, slot, quality) => {
        payOnly(n);
        expect(game().inventory).toHaveLength(1);
        expect(game().inventory[0]!.set).toBe(slot);
        expect(qualityOfColor(game().inventory[0]!.color)).toBe(quality);
    });

    it.each([
        [4, 1],
        [13, 3],
    ])("pays milestone %i's sealed scrolls of the class's first school", (n, count) => {
        payOnly(n);
        const held = Object.values(game().sealedScrolls);
        expect(held).toEqual([count]);
    });

    it("pays one random special", () => {
        payOnly(6);
        expect(game().specials).toEqual({ [SPECIAL_DROP_POOL[0]!.id]: 1 });
    });

    it("pays 5 of each base material", () => {
        payOnly(7);
        const held = Object.fromEntries(game().components.map((c) => [c.type, c.quantity]));
        expect(held).toEqual({ scrap: 5, cloth: 5, ichor: 5, bone: 5 });
    });

    it("pays a passive scroll the player hasn't learned", () => {
        store.dispatch(
            loadGame({
                character: "Mage",
                saveSlot: "slot_a",
                learnedPassives: [PASSIVE_TYPES[0]!],
            })
        );
        payOnly(8);
        expect(game().passiveScrolls).toEqual({ [PASSIVE_TYPES[1]!]: 1 });
    });

    it("pays a schematic the player doesn't know", () => {
        payOnly(11);
        const [id, ...rest] = Object.keys(game().schematics);
        expect(rest).toEqual([]);
        expect(INITIAL_RECIPES).not.toContain(id);
        expect(game().recipes).not.toContain(id);
    });

    it("pays a Soul Prism", () => {
        payOnly(14);
        expect(game().specials).toEqual({ "soul-prism": 1 });
    });

    it("saves once, after every reward is in, when something is paid", () => {
        store.dispatch(setQuest(1, "done"));
        store.dispatch(setQuest(2, "done"));
        store.dispatch(setQuest(3, "done"));
        visitQuestBoard(store as never);
        expect(saveStorage.writeSave).toHaveBeenCalledTimes(1);
        const [slot, saved] = vi.mocked(saveStorage.writeSave).mock.calls[0]!;
        expect(slot).toBe("slot_a");
        expect(saved).toBe(store.getState());
        expect(game().coins).toBe(150);
    });

    it("changes and saves nothing when nothing is due", () => {
        const before = game();
        expect(visitQuestBoard(store as never)).toEqual([]);
        expect(game()).toBe(before);
        expect(saveStorage.writeSave).not.toHaveBeenCalled();
    });
});
