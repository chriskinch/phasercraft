import { describe, it, expect } from "vitest";
import {
    addHaul,
    haulItemCount,
    haulLeftLine,
    haulSummary,
    haulWaitingLine,
    isEmptyHaul,
    migrateTrip,
    removeHaul,
    takeSnapshot,
    tripGains,
    type Belongings,
} from "./haul";
import { COMPONENT_DEFS, COMPONENT_TYPES } from "@/types/game";

const PART = COMPONENT_TYPES[0]!;
const MAX = COMPONENT_DEFS[PART].stackMax;

const bag = (): Belongings =>
    ({
        coins: 10,
        inventory: [],
        equipment: {},
        components: [{ id: "a", type: PART, quantity: 2 }],
        specials: { gem: 1 },
        schematics: {},
        scrolls: { fireball: { 1: 1 } },
        passiveScrolls: {},
        sealedScrolls: {},
    }) as unknown as Belongings;

describe("haul helpers (#1164)", () => {
    it("gains are what is owned above the snapshot, per kind", () => {
        const b = bag();
        const snap = takeSnapshot(b);
        b.coins = 40;
        b.components[0]!.quantity = 5;
        b.specials.gem = 3;
        (b.scrolls as Record<string, Record<number, number>>).fireball![2] = 1;
        const gains = tripGains(b, snap);
        expect(gains.coins).toBe(30);
        expect(gains.components[PART]).toBe(3);
        expect(gains.specials).toEqual({ gem: 2 });
        expect(gains.scrolls).toEqual({ fireball: { 2: 1 } });
        expect(haulItemCount(gains)).toBe(6);
    });

    it("losing coins on a trip is never a negative haul", () => {
        const b = bag();
        const snap = takeSnapshot(b);
        b.coins = 0;
        expect(isEmptyHaul(tripGains(b, snap))).toBe(true);
    });

    it("remove then add round-trips, keeping stacks within their max", () => {
        const b = bag();
        const snap = takeSnapshot(b);
        b.components.push({ id: "b", type: PART, quantity: MAX });
        b.coins += 5;
        const gains = tripGains(b, snap);
        removeHaul(b, gains);
        expect(b.components.reduce((t, s) => t + s.quantity, 0)).toBe(2);
        expect(b.coins).toBe(10);
        addHaul(b, gains);
        expect(b.components.reduce((t, s) => t + s.quantity, 0)).toBe(2 + MAX);
        expect(b.components.every((s) => s.quantity <= MAX)).toBe(true);
        expect(b.coins).toBe(15);
    });

    it("words the picker and death lines", () => {
        const haul = {
            ...tripGains(bag(), takeSnapshot(bag())),
            coins: 340,
            biome: "forest" as const,
            x: 0,
            y: 0,
        };
        haul.components = { [PART]: 12 };
        expect(haulSummary(haul)).toBe("340 coins, 12 items");
        expect(haulWaitingLine(haul)).toBe("Haul in the Forest: 340 coins, 12 items");
        expect(haulLeftLine(haul)).toBe("Haul left in the Forest: 340 coins, 12 items");
        expect(haulLeftLine(null)).toBeNull();
    });

    it("drops a malformed saved trip", () => {
        expect(migrateTrip(null)).toBeNull();
        expect(migrateTrip({ coins: "x" })).toBeNull();
        expect(migrateTrip({ coins: 1, gear: ["a", 2] })?.gear).toEqual(["a"]);
    });
});
