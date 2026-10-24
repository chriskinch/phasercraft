import { describe, it, expect, vi } from "vitest";
import { Scenes } from "phaser";
import type { Scene } from "phaser";
import Corpses from "./Corpses";
import type { DeathContext } from "./death";

// The registry against a fake scene emitter: only SHUTDOWN is subscribed.
function makeScene() {
    const handlers = new Map<string, () => void>();
    const events = {
        once: vi.fn((event: string, fn: () => void, ctx: unknown) =>
            handlers.set(event, fn.bind(ctx))
        ),
        off: vi.fn((event: string) => handlers.delete(event)),
    };
    const scene = { events } as unknown as Scene;
    return { scene, events, shutdown: () => handlers.get(Scenes.Events.SHUTDOWN)?.() };
}

const ctx = (x: number, y: number, over: Partial<DeathContext> = {}): DeathContext =>
    ({ id: `${x},${y}`, x, y, boss: false, ...over }) as DeathContext;

describe("Corpses (#701)", () => {
    it("is one registry per scene, made on first use", () => {
        const { scene, events } = makeScene();
        expect(Corpses.peek(scene)).toBeUndefined();
        const registry = Corpses.for(scene);
        expect(Corpses.for(scene)).toBe(registry);
        expect(events.once).toHaveBeenCalledOnce();
        registry.cleanup();
    });

    it("finds the nearest accepted corpse within range", () => {
        const { scene } = makeScene();
        const registry = Corpses.for(scene);
        const near = registry.add(ctx(10, 0), vi.fn());
        const boss = registry.add(ctx(5, 0, { boss: true }), vi.fn());
        registry.add(ctx(200, 0), vi.fn());

        expect(registry.nearest({ x: 0, y: 0 }, 100)).toBe(boss);
        expect(registry.nearest({ x: 0, y: 0 }, 100, (c) => !c.context.boss)).toBe(near);
        expect(registry.nearest({ x: 0, y: 0 }, 4)).toBeNull();
        registry.cleanup();
    });

    it("consume is single-use: releases once, removes, returns the context", () => {
        const { scene } = makeScene();
        const registry = Corpses.for(scene);
        const release = vi.fn();
        const context = ctx(1, 1);
        const corpse = registry.add(context, release);

        expect(registry.consume(corpse)).toBe(context);
        expect(registry.consume(corpse)).toBeNull();
        expect(release).toHaveBeenCalledOnce();
        expect(corpse.present).toBe(false);
        expect(registry.list()).toEqual([]);
        registry.cleanup();
    });

    it("a decomposed corpse cannot be consumed", () => {
        const { scene } = makeScene();
        const registry = Corpses.for(scene);
        const release = vi.fn();
        const corpse = registry.add(ctx(1, 1), release);
        registry.remove(corpse);
        registry.remove(corpse);

        expect(registry.has(corpse)).toBe(false);
        expect(registry.consume(corpse)).toBeNull();
        expect(release).not.toHaveBeenCalled();
        registry.cleanup();
    });

    it("SHUTDOWN forgets every corpse and the registry; idempotent", () => {
        const { scene, events, shutdown } = makeScene();
        const registry = Corpses.for(scene);
        const corpse = registry.add(ctx(1, 1), vi.fn());

        shutdown();
        registry.cleanup();

        expect(corpse.present).toBe(false);
        expect(registry.list()).toEqual([]);
        expect(Corpses.peek(scene)).toBeUndefined();
        expect(events.off).toHaveBeenCalledWith(Scenes.Events.SHUTDOWN, registry.cleanup, registry);
        expect(Corpses.for(scene)).not.toBe(registry);
    });
});
