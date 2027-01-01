import { describe, it, expect } from "vitest";
import { configureStore } from "@reduxjs/toolkit";
import {
    addComponent,
    addPassiveScroll,
    addScroll,
    addSchematic,
    addSealedScroll,
    addSpecial,
    gameReducer,
    loadGame,
    selectCharacter,
} from "./gameReducer";
import { hintDone, runtimeReducer } from "./runtimeReducer";
import { firstHintsMiddleware } from "./firstHintsMiddleware";
import { MONSTER_PART_TYPES, PASSIVE_DEFS, SPELL_DEFS } from "@/types/game";
import type { PassiveType, SpellType } from "@/types/game";

// First-time hints (#1163): the first field pickup of each kind queues its
// hint once per character, remembered in the save.

const makeStore = () => {
    const store = configureStore({
        reducer: { game: gameReducer, runtime: runtimeReducer },
        middleware: (m) =>
            m({ serializableCheck: false, immutableCheck: false }).concat(firstHintsMiddleware),
    });
    store.dispatch(selectCharacter("Warrior"));
    return store;
};

const queued = (store: ReturnType<typeof makeStore>) =>
    store.getState().runtime.hintQueue.map((h) => h.kind);

const passiveOf = (epic: boolean) =>
    (Object.keys(PASSIVE_DEFS) as PassiveType[]).find(
        (id) => (PASSIVE_DEFS[id].tier === "epic") === epic
    )!;

describe("first-time hints", () => {
    it("queues each kind's hint on its first pickup only", () => {
        const store = makeStore();
        store.dispatch(addSealedScroll("fire"));
        store.dispatch(addSealedScroll("fire"));
        store.dispatch(addSpecial("soul-prism"));
        store.dispatch(addComponent(MONSTER_PART_TYPES[0]!));
        store.dispatch(addSchematic("frostfang-blade"));
        expect(queued(store)).toEqual(["sealed-scroll", "special", "monster-part", "schematic"]);
        expect(store.getState().game.hintsSeen).toEqual(queued(store));
    });

    it("gives base materials no monster part hint, and doesn't use it up", () => {
        const store = makeStore();
        store.dispatch(addComponent("bone"));
        expect(queued(store)).toEqual([]);
        const reloaded = makeStore();
        reloaded.dispatch(loadGame({ ...store.getState().game, hintsSeen: undefined }));
        reloaded.dispatch(addComponent(MONSTER_PART_TYPES[0]!));
        expect(queued(reloaded)).toEqual(["monster-part"]);
    });

    it("gives a first epic passive both the Arcanum and the bag hint, epic first", () => {
        const store = makeStore();
        store.dispatch(addPassiveScroll(passiveOf(true)));
        expect(queued(store)).toEqual(["epic-passive-scroll", "passive-scroll"]);
        store.dispatch(addPassiveScroll(passiveOf(false)));
        expect(queued(store)).toHaveLength(2);
    });

    it("hints a spell scroll only when one is actually gained", () => {
        const store = makeStore();
        store.dispatch(addScroll(Object.keys(SPELL_DEFS)[0] as SpellType, 1));
        expect(queued(store)).toEqual(["spell-scroll"]);
    });

    it("drops the hint on screen by id, leaving the next", () => {
        const store = makeStore();
        store.dispatch(addSealedScroll("fire"));
        store.dispatch(addSpecial("soul-prism"));
        const [first] = store.getState().runtime.hintQueue;
        store.dispatch(hintDone(first!.id));
        store.dispatch(hintDone(first!.id));
        expect(queued(store)).toEqual(["special"]);
    });

    it("keeps hints seen across save and load", () => {
        const store = makeStore();
        store.dispatch(addSealedScroll("fire"));
        const saved = JSON.parse(JSON.stringify(store.getState().game));
        const reloaded = makeStore();
        reloaded.dispatch(loadGame(saved));
        reloaded.dispatch(addSealedScroll("fire"));
        expect(queued(reloaded)).toEqual([]);
    });

    it("counts what a pre-hints save holds as seen, and nothing else", () => {
        const store = makeStore();
        store.dispatch(
            loadGame({ character: "Warrior", sealedScrolls: { fire: 1 }, specials: { x: 1 } })
        );
        expect(store.getState().game.hintsSeen).toEqual(["sealed-scroll", "special"]);
        store.dispatch(addSchematic("frostfang-blade"));
        expect(queued(store)).toEqual(["schematic"]);
    });

    it("starts a new character with no hints seen", () => {
        const store = makeStore();
        store.dispatch(addSealedScroll("fire"));
        store.dispatch(selectCharacter("Mage"));
        expect(store.getState().game.hintsSeen).toEqual([]);
    });
});
