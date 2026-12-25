import { describe, it, expect } from "vitest";
import {
    gameReducer,
    addCoins,
    addComponent,
    addXP,
    equipLoot,
    loadGame,
    setCurrentArea,
    dropHaul,
    collectHaul,
    dropTestHaul,
    clearHaul,
    pickUpGear,
} from "@store/gameReducer";
import { emptyHaul, haulItemCount } from "@/lib/haul";
import { COMPONENT_TYPES, type LootItem } from "@/types/game";
import type { GameState } from "@store/gameReducer";
import type { UnknownAction } from "@reduxjs/toolkit";

const PART = COMPONENT_TYPES[0]!;

const gear = (id: string, set = "helm"): LootItem => ({
    __typename: "Item",
    id,
    uuid: id,
    category: "helmet",
    color: "white",
    icon: "helmet_1",
    set,
    stats: [],
    cost: 0,
    name: id,
});

const run = (state: GameState, ...actions: UnknownAction[]): GameState =>
    actions.reduce((s, a) => gameReducer(s, a), state);

const fresh = (): GameState => gameReducer(undefined, { type: "@@INIT" });

const parts = (s: GameState) => s.components.reduce((t, c) => t + c.quantity, 0);

describe("death haul (#1164)", () => {
    it("leaving town starts a trip; dying drops only its gains", () => {
        const start = fresh();
        const s = run(
            start,
            setCurrentArea("forest"),
            addCoins(100),
            addComponent(PART),
            addComponent(PART),
            pickUpGear(gear("g1")),
            dropHaul(10, 20)
        );
        expect(s.coins).toBe(start.coins);
        expect(parts(s)).toBe(parts(start));
        expect(s.inventory.map((l) => l.id)).not.toContain("g1");
        expect(s.haul).toMatchObject({ biome: "forest", x: 10, y: 20, coins: 100 });
        expect(haulItemCount(s.haul!)).toBe(3);
        expect(s.trip).toBeNull();
    });

    it("keeps gear equipped mid-trip, and XP", () => {
        const piece = gear("g1");
        const s = run(
            fresh(),
            setCurrentArea("forest"),
            pickUpGear(piece),
            equipLoot(piece),
            addXP(500),
            dropHaul(0, 0)
        );
        expect(s.equipment.helm?.id).toBe("g1");
        expect(s.xp).toBe(500);
        expect(s.haul).toBeNull();
    });

    it("the death's own trip back to town keeps the new satchel", () => {
        const s = run(
            fresh(),
            setCurrentArea("forest"),
            addCoins(50),
            dropHaul(1, 1),
            setCurrentArea("town")
        );
        expect(s.haul).toMatchObject({ biome: "forest", coins: 50 });
    });

    it("returning to town banks the haul", () => {
        const start = fresh();
        const s = run(start, setCurrentArea("forest"), addCoins(100), setCurrentArea("town"));
        expect(s.coins).toBe(start.coins + 100);
        expect(s.trip).toBeNull();
        expect(s.haul).toBeNull();
    });

    it("collecting gives the haul back, at risk until banked", () => {
        const start = fresh();
        let s = run(start, setCurrentArea("forest"), addCoins(100), dropHaul(1, 1));
        s = run(s, setCurrentArea("town"), setCurrentArea("forest"), collectHaul());
        expect(s.coins).toBe(start.coins + 100);
        expect(s.haul).toBeNull();
        s = run(s, dropHaul(2, 2));
        expect(s.coins).toBe(start.coins);
        expect(s.haul).toMatchObject({ coins: 100, x: 2 });
    });

    it("collecting only works in the satchel's biome", () => {
        let s = run(fresh(), setCurrentArea("forest"), addCoins(100), dropHaul(1, 1));
        s = run(s, setCurrentArea("town"), setCurrentArea("desert"), collectHaul());
        expect(s.haul).not.toBeNull();
    });

    it("a trip elsewhere keeps the satchel; leaving its biome without it loses it", () => {
        let s = run(fresh(), setCurrentArea("forest"), addCoins(100), dropHaul(1, 1));
        s = run(s, setCurrentArea("town"), setCurrentArea("desert"), setCurrentArea("town"));
        expect(s.haul).toMatchObject({ biome: "forest" });
        s = run(s, setCurrentArea("forest"), setCurrentArea("town"));
        expect(s.haul).toBeNull();
    });

    it("dying again replaces the old satchel, or clears it when nothing was gained", () => {
        let s = run(fresh(), setCurrentArea("forest"), addCoins(100), dropHaul(1, 1));
        s = run(s, setCurrentArea("town"), setCurrentArea("forest"), addCoins(30), dropHaul(3, 3));
        expect(s.haul).toMatchObject({ coins: 30, x: 3 });
        s = run(s, setCurrentArea("town"), setCurrentArea("desert"), dropHaul(4, 4));
        expect(s.haul).toBeNull();
    });

    it("the trial loses nothing and leaves the satchel alone", () => {
        let s = run(fresh(), setCurrentArea("forest"), addCoins(100), dropHaul(1, 1));
        const before = s.coins;
        s = run(s, setCurrentArea("town"), setCurrentArea("trial"), addCoins(50), dropHaul(9, 9));
        expect(s.coins).toBe(before + 50);
        expect(s.haul).toMatchObject({ coins: 100, x: 1 });
    });

    it("Progression tools drop and clear a test haul in a biome only", () => {
        const contents = { ...emptyHaul(), coins: 200 };
        let s = run(fresh(), dropTestHaul(5, 5, contents));
        expect(s.haul).toBeNull();
        s = run(s, setCurrentArea("forest"), dropTestHaul(5, 5, contents));
        expect(s.haul).toMatchObject({ biome: "forest", coins: 200 });
        s = run(s, clearHaul());
        expect(s.haul).toBeNull();
    });

    it("a saved satchel and trip survive a load; bad ones drop", () => {
        const s = run(fresh(), setCurrentArea("forest"), addCoins(100), dropHaul(1, 1));
        const loaded = gameReducer(fresh(), loadGame(JSON.parse(JSON.stringify(s))));
        expect(loaded.haul).toEqual(s.haul);
        const bad = gameReducer(
            fresh(),
            loadGame({ haul: { biome: "moon", x: 1, y: 1 } } as unknown as Partial<GameState>)
        );
        expect(bad.haul).toBeNull();
        const old = gameReducer(fresh(), loadGame({}));
        expect(old.haul).toBeNull();
        expect(old.trip).toBeNull();
    });
});
