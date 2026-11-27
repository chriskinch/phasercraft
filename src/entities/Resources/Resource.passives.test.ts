import { describe, expect, it, vi } from "vitest";
import store from "@store";
import { loadGame, setBaseStats } from "@store/gameReducer";
import { ABILITY_SLOTS } from "@/types/game";
import type { PassiveType, ResourceStats } from "@/types/game";
import Resource from "./Resource";

// Passives S3 (#904, docs/specs/passives.md → Data model): the player's
// resource pool reads the passives' max and regen from game.stats (base + gear
// + boons, then `resource_max` / `resource_regen` %). A fresh pool starts at its
// usual fill of the raised max; a live change keeps the current value, clamped
// to the new max (no refill). Real store; the resource is the real prototype
// with a constructor-free fake (no Phaser boot), as in Resource.test.ts.

const slots = (...ids: PassiveType[]): (PassiveType | null)[] => [
    ...ids,
    ...Array<null>(ABILITY_SLOTS - ids.length).fill(null),
];

function equip(...passives: PassiveType[]) {
    store.dispatch(
        loadGame({
            level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 }, // all passive slots open
            character: "Mage",
            currentArea: "forest",
            learnedPassives: passives,
            passiveLoadout: slots(...passives),
            base_stats: { magic_power: 100 },
            stats: { magic_power: 100 },
        })
    );
    // As the Resource constructor seeds them.
    store.dispatch(
        setBaseStats({
            resource_max: 500,
            resource_value: 500,
            resource_regen_rate: 0.2,
            resource_regen_value: 2,
        } as never)
    );
}

interface Fake {
    category: string;
    stats: ResourceStats & { missing?: number };
    width: number;
    height: number;
    bars: { current: { setDisplaySize: ReturnType<typeof vi.fn> } };
    emit: ReturnType<typeof vi.fn>;
    applyPassivePool(): void;
    applyStat(field: keyof ResourceStats, value: number): void;
    regenerate(): void;
}

function makePool(value: number, max = 500, regen_value = 2, category = "resource"): Fake {
    const r = Object.create(Resource.prototype) as Fake;
    Object.assign(r, {
        category,
        stats: { max, value, regen_rate: 0.2, regen_value },
        width: 40,
        height: 4,
        bars: { current: { setDisplaySize: vi.fn() } },
        emit: vi.fn(),
    });
    return r;
}

describe("Resource: passive pool (S3)", () => {
    it("is unchanged with no passives", () => {
        equip();
        const pool = makePool(500);
        pool.applyPassivePool();
        expect(pool.stats).toMatchObject({ max: 500, value: 500, regen_value: 2 });
    });

    it("Deep Reserves: a full pool starts full at the raised max, with the raised regen", () => {
        equip("DeepReserves");
        expect(store.getState().game.stats.resource_max).toBeCloseTo(550);
        const pool = makePool(500);
        pool.applyPassivePool();
        expect(pool.stats.max).toBeCloseTo(550);
        expect(pool.stats.value).toBe(550);
        expect(pool.stats.regen_value).toBeCloseTo(2.2);
    });

    it("an empty pool (rage) still starts empty", () => {
        equip("Thrift");
        const pool = makePool(0);
        pool.applyPassivePool();
        expect(pool.stats.max).toBeCloseTo(515);
        expect(pool.stats.value).toBe(0);
    });

    it("a live max change keeps the current value, clamped, with no refill", () => {
        const pool = makePool(500);
        pool.applyStat("max", 550);
        expect(pool.stats).toMatchObject({ max: 550, value: 500 });
        expect(pool.emit).toHaveBeenCalledWith("change", pool);
        pool.applyStat("max", 450);
        expect(pool.stats).toMatchObject({ max: 450, value: 450 });
    });

    it("health keeps its own max handling", () => {
        const health = makePool(800, 800, 10, "health");
        health.applyStat("max", 700);
        expect(health.stats).toMatchObject({ max: 700, value: 800 });
        expect(health.emit).not.toHaveBeenCalled();
    });

    it("a fractional regen value restores exactly its amount over time", () => {
        // Wellspring: 2 × 1.06 = 2.12 per tick → 21.2 over 10 ticks, not 30.
        const pool = makePool(0, 500, 2.12);
        for (let i = 0; i < 10; i++) pool.regenerate();
        expect(pool.stats.value).toBe(21);
        for (let i = 0; i < 40; i++) pool.regenerate();
        expect(pool.stats.value).toBe(106);
    });

    it("a whole regen value restores as before", () => {
        const pool = makePool(0, 500, 2);
        for (let i = 0; i < 10; i++) pool.regenerate();
        expect(pool.stats.value).toBe(20);
    });
});
