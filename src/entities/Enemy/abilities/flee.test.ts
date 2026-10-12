import { describe, it, expect, vi } from "vitest";
import type { FleeAbilityDef } from "@/types/game";
import { attachFlee } from "./flee";
import { kiteCircling } from "../kite";
import { makeWorld } from "./testFixtures";

const def: FleeAbilityDef = { kind: "flee", distance: 180 };

const melee = {
    from: 1,
    to: -0.5,
    delay: 0,
    duration: 1000,
    repeat: 2,
    completeDelay: 3000,
};

function withTweens() {
    const world = makeWorld();
    const enemy = world.makeEnemy();
    const addCounter = vi.fn(() => ({ remove: vi.fn(), getValue: () => 0 }));
    Object.assign(enemy.scene, { tweens: { addCounter } });
    Object.assign(enemy, { circling: null, distance_to_player: 100 });
    return { enemy, addCounter };
}

describe("flee", () => {
    it("backs off inside its distance with the Ranged kite, over its own circling", () => {
        const { enemy, addCounter } = withTweens();
        attachFlee(enemy, def);

        expect(enemy.circling_radius).toBe(180);
        expect(enemy.isInCirclingDistance()).toBe(true);

        enemy.setCircling(melee);

        expect(enemy.caution).toBe(0);
        expect(addCounter).toHaveBeenCalledWith(
            expect.objectContaining({ from: 0, to: -1, duration: 1200, repeat: -1 })
        );
    });

    it("leaves circling as is without flee", () => {
        const { enemy, addCounter } = withTweens();

        enemy.setCircling(melee);

        expect(enemy.caution).toBe(1);
        expect(addCounter).toHaveBeenCalledWith(expect.objectContaining({ from: 1, to: -0.5 }));
    });

    it("keeps its distance: caution turns negative (moving away) while kiting", () => {
        const config = kiteCircling();

        expect(config.from).toBeLessThanOrEqual(0);
        expect(config.to).toBeLessThan(0);
    });

    it("cleanup restores the archetype's circling and is idempotent", () => {
        const { enemy } = withTweens();
        const handle = attachFlee(enemy, def);

        handle.cleanup();
        handle.cleanup();

        expect(handle.kind).toBe("flee");
        expect(enemy.kite).toBeNull();
        expect(enemy.circling_radius).toBe(100);
    });
});
