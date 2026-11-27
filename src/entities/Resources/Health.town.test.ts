import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Health from "./Health";
import store from "@store";
import { loadGame, selectCharacter, setCurrentArea, setStats } from "@store/gameReducer";

interface TownHealth {
    container: { name: string };
    stats: { max: number; value: number; missing?: number };
    subscriptions: (() => void)[];
    lethalInterceptors: Set<() => void>;
    fillBar: ReturnType<typeof vi.fn>;
    emit: ReturnType<typeof vi.fn>;
    watchTownRecovery(): void;
    setValue(value: number): void;
    cleanup(): void;
}

let health: TownHealth;

beforeEach(() => {
    store.dispatch(selectCharacter("Warrior"));
    store.dispatch(loadGame({ stats: { health_max: 1420 }, currentArea: "town" }));
    health = Object.create(Health.prototype) as TownHealth;
    health.container = { name: "player" };
    health.stats = { max: 1300, value: 500 };
    health.subscriptions = [];
    health.lethalInterceptors = new Set();
    health.fillBar = vi.fn();
    health.emit = vi.fn();
});

afterEach(() => {
    health.cleanup();
    store.dispatch(selectCharacter("Warrior"));
});

describe("town health recovery", () => {
    it("fills to the equipped maximum on arrival", () => {
        health.watchTownRecovery();
        expect(health.stats).toEqual({ max: 1420, value: 1420, missing: 0 });
        expect(health.fillBar).toHaveBeenCalled();
    });

    it("immediately fills an increased maximum and clamps a decreased maximum", () => {
        health.watchTownRecovery();
        store.dispatch(setStats({ health_max: 1540 }));
        expect(health.stats).toEqual({ max: 1540, value: 1540, missing: 0 });
        store.dispatch(setStats({ health_max: 1300 }));
        expect(health.stats).toEqual({ max: 1300, value: 1300, missing: 0 });
    });

    it("does not heal on spawn or maximum changes outside town", () => {
        store.dispatch(setCurrentArea("forest"));
        health.watchTownRecovery();
        expect(health.stats).toEqual({ max: 1420, value: 500, missing: 920 });
        store.dispatch(setStats({ health_max: 1540 }));
        // The bar redraws against the new maximum, without healing.
        expect(health.stats).toEqual({ max: 1540, value: 500, missing: 1040 });
    });

    it("outside town, clamps current health to a lower maximum", () => {
        store.dispatch(setCurrentArea("forest"));
        health.stats.value = 1300;
        health.watchTownRecovery();
        store.dispatch(setStats({ health_max: 1000 }));
        expect(health.stats).toEqual({ max: 1000, value: 1000, missing: 0 });
    });

    it("does not heal enemies in town", () => {
        health.container.name = "enemy";
        health.watchTownRecovery();
        store.dispatch(setStats({ health_max: 1540 }));
        expect(health.stats.value).toBe(500);
    });

    it("releases the subscription on cleanup", () => {
        health.watchTownRecovery();
        health.cleanup();
        store.dispatch(setStats({ health_max: 1540 }));
        expect(health.stats.value).toBe(1420);
    });
});
