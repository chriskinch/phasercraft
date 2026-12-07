import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import store from "@store";
import { loadGame, readPassiveScroll, selectCharacter, setStats } from "@store/gameReducer";
import type { PassiveType } from "@/types/game";

// Passives S1 (#902): the player's health pool is built from game.stats (base +
// gear + passives), not the class sheet, and follows its max mid-run: a lower
// max clamps current health, a higher one never refills it (outside town).
// Mocked at the entity seam: a stand-in Resource that only keeps the stats the
// constructor is given, so the real Health constructor runs without Phaser.
vi.mock("./Resource", () => ({
    default: class {
        container: { name?: string };
        stats: { max: number; value: number; regen_rate: number; regen_value: number };
        constructor(config: Record<string, unknown>) {
            this.container = config.container as { name?: string };
            this.stats = {
                max: config.health_max as number,
                value: config.health_value as number,
                regen_rate: config.health_regen_rate as number,
                regen_value: config.health_regen_value as number,
            };
        }
        setValue(value: number) {
            this.stats.value = Math.min(Math.max(Math.ceil(value), 0), this.stats.max);
        }
        cleanup() {}
    },
}));

import Health from "./Health";
import Boons from "@entities/UI/Boons";
import { fakeClock } from "@entities/Effects/testEffects";

// These fixtures sit at Lv 50 to open every passive slot; level stat gains are
// covered in gameReducer.levelStats.test.ts, so keep them out of the numbers here.
vi.mock("@/lib/levelStats", () => ({
    LEVEL_STAT_GAINS: {},
    withLevelStats: <T>(stats: T) => stats,
}));

const slots = (...ids: PassiveType[]): (PassiveType | null)[] => [
    ...ids,
    ...Array<null>(5 - ids.length).fill(null),
];

// The Mage class sheet, as Player passes it to the pool.
const sheet = {
    health_max: 800,
    health_value: 800,
    health_regen_rate: 1,
    health_regen_value: 10,
};

const load = (passives: PassiveType[], currentArea = "forest") =>
    store.dispatch(
        loadGame({
            level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 }, // all passive slots open
            character: "Mage",
            currentArea,
            learnedPassives: passives,
            passiveLoadout: slots(...passives),
            passiveScrolls: { Lifeblood: 1 },
            base_stats: { ...sheet, attack_power: 100 },
        })
    );

const playerHealth = (config: Record<string, unknown> = sheet) =>
    new Health({
        scene: {} as never,
        x: 0,
        y: 0,
        container: { name: "player" } as never,
        ...config,
    });

let health: Health | undefined;
let boons: Boons | undefined;
beforeEach(() => store.dispatch(selectCharacter("Mage")));
afterEach(() => {
    health?.cleanup();
    boons?.cleanup();
    health = boons = undefined;
});

describe("Health: the player pool follows game.stats (S1)", () => {
    it("starts full at the passive-adjusted max, with the passive regen", () => {
        load(["Vigor", "Mending"]);
        expect(store.getState().game.stats.health_max).toBeCloseTo(848);
        health = playerHealth();
        expect(health.stats.max).toBeCloseTo(848);
        expect(health.stats.value).toBe(health.stats.max);
        expect(health.stats.regen_value).toBeCloseTo(11);
        expect(health.stats.regen_rate).toBe(1);
    });

    it("keeps a pool that starts part-full part-full, within the new max", () => {
        load(["Vigor"]);
        health = playerHealth({ ...sheet, health_value: 500 });
        expect(health.stats.max).toBeCloseTo(848);
        expect(health.stats.value).toBe(500);
    });

    it("keeps the class sheet for a non-player pool", () => {
        load(["Vigor"]);
        health = new Health({
            scene: {} as never,
            x: 0,
            y: 0,
            container: { name: "enemy" } as never,
            ...sheet,
        });
        expect(health.stats.max).toBe(800);
    });

    it("a higher max mid-run raises the cap without refilling", () => {
        load([]);
        health = playerHealth();
        health.setValue(600);
        // The live recompute (F2): Boons re-derives game.stats on the read.
        boons = new Boons({ time: fakeClock().clock } as never, {} as never);
        store.dispatch(readPassiveScroll("Lifeblood")); // +8% max health
        expect(health.stats.max).toBeCloseTo(864);
        expect(health.stats.value).toBe(600);
    });

    it("a lower max mid-run clamps current health to it", () => {
        load(["Vigor"]);
        health = playerHealth();
        expect(health.stats.value).toBe(848);
        store.dispatch(setStats({ health_max: 700 }));
        expect(health.stats.max).toBe(700);
        expect(health.stats.value).toBe(700);
    });

    it("stops following game.stats after cleanup", () => {
        load([]);
        health = playerHealth();
        health.cleanup();
        store.dispatch(setStats({ health_max: 500 }));
        expect(health.stats.max).toBe(800);
    });
});
