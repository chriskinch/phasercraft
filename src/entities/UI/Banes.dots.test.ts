import { describe, it, expect, vi } from "vitest";
import { Events, Time } from "phaser";
import Banes from "./Banes";
import type { DotRequest } from "./Banes";
import Enemy from "@entities/Enemy/Enemy";
import { ENEMY_DOT_TICK } from "@entities/Enemy/events";
import type { DotTickEvent } from "@entities/Enemy/events";
import { attachEffects } from "@entities/Effects/testEffects";
import { BANE_DEFS, DOT_KINDS, ENEMY_DOT_DEFS } from "./baneDefs";
import type { DotKind, DotSource } from "./baneDefs";

// The real Phaser scene clock, driven by hand in fixed 50ms frames (pre-update
// then update, as the scene systems do), so cadence, pause and the order of
// same-frame timers are Phaser's own. The enemy is constructor-free on the
// real prototype, with real Effects and Banes (its DoT API, #639).

const FRAME = 50;

function setup() {
    const sys = { events: new Events.EventEmitter(), game: { loop: { time: 0 } } };
    const clock = new Time.Clock({ sys } as unknown as ConstructorParameters<typeof Time.Clock>[0]);
    // Every timer the DoTs create, to assert that cleanup released them all.
    const created: Time.TimerEvent[] = [];
    const addEvent = clock.addEvent.bind(clock);
    clock.addEvent = (config) => {
        const timer = addEvent(config);
        created.push(timer);
        return timer;
    };
    let now = 0;
    const advance = (ms: number) => {
        for (let t = 0; t < ms; t += FRAME) {
            now += FRAME;
            clock.preUpdate();
            clock.update(now, FRAME);
        }
    };
    const events = new Events.EventEmitter();
    const ticks: DotTickEvent[] = [];
    events.on(ENEMY_DOT_TICK, (event: DotTickEvent) => ticks.push(event));
    const target = Object.create(Enemy.prototype) as Enemy & {
        hp: number;
        hit: ReturnType<typeof vi.fn<(params: { power: number }) => void>>;
    };
    Object.assign(target, {
        alive: true,
        hp: 1000,
        base_stats: {},
        stats: {},
        scene_events: events,
        health: { getValue: () => target.hp },
        hit: vi.fn(({ power }: { power: number }) => {
            target.hp -= power;
        }),
    });
    attachEffects(target, clock as never);
    const banes = new Banes({} as never, target);
    const dots = {
        apply: (request: DotRequest) => banes.applyDot(request),
        list: () => banes.dots(),
        has: (kind: DotKind, source?: DotSource) => banes.hasDot(kind, source),
        remainingDamage: (kind?: DotKind, source?: DotSource) =>
            banes.remainingDotDamage(kind, source),
        refresh: (kind?: DotKind) => banes.refreshDots(kind),
        clear: (kind?: DotKind) => banes.clearDots(kind),
    };
    const at = (ms: number) => advance(ms - now);
    const hits = () => target.hit.mock.calls.map(([params]) => params.power as number);
    const total = () => hits().reduce((sum, n) => sum + n, 0);
    const active = () => created.filter((event) => event.getRemaining() > 0);
    return { clock, dots, target, events, ticks, advance, at, hits, total, active };
}

describe("ENEMY_DOT_DEFS", () => {
    it("defines burn, poison and bleed with the maintainer-set rules", () => {
        expect(DOT_KINDS.map((kind) => ENEMY_DOT_DEFS[kind].kind)).toEqual([...DOT_KINDS]);
        expect(ENEMY_DOT_DEFS.burn).toMatchObject({
            durationMs: 3000,
            tick: { damage: 20, intervalMs: 500, type: "burn" },
            stacking: "refresh",
        });
        expect(ENEMY_DOT_DEFS.poison).toMatchObject({
            durationMs: 8000,
            tick: { damage: 6, intervalMs: 1000, type: "poison" },
            stacking: "independent",
        });
        expect(ENEMY_DOT_DEFS.bleed).toMatchObject({
            durationMs: 5000,
            tick: { damage: 8, intervalMs: 1000, type: "bleed" },
            stacking: "group",
            maxStacks: 5,
            extendMs: 1000,
        });
    });

    it("leaves the player's bane values unchanged", () => {
        expect(BANE_DEFS.burn.tick).toEqual({ damage: 20, intervalMs: 500, type: "burn" });
        expect(BANE_DEFS.poison.tick).toEqual({ damage: 10, intervalMs: 1000, type: "poison" });
        expect(BANE_DEFS.poison.durationMs).toBe(8000);
    });
});

describe("Enemy DoTs burn (refresh)", () => {
    it("ticks 20 every 0.5s for 3s through the health path, then expires", () => {
        const { dots, target, advance, hits } = setup();
        dots.apply({ kind: "burn", source: "player" });
        advance(400);
        expect(hits()).toEqual([]);
        advance(100);
        expect(target.hit).toHaveBeenLastCalledWith({
            power: 20,
            type: "burn",
            by: { killer: "player", tags: ["burn"] },
            source: { kind: "dot", id: "burn" },
        });
        advance(2500);
        expect(hits()).toEqual([20, 20, 20, 20, 20, 20]);
        expect(dots.has("burn")).toBe(false);
        advance(2000);
        expect(hits()).toHaveLength(6);
    });

    it("re-applying resets the remaining time to 3s on the first application's cadence", () => {
        const { dots, at, hits, total } = setup();
        dots.apply({ kind: "burn", source: "player" });
        at(1400);
        dots.apply({ kind: "burn", source: "player" });
        // Not restarted: the next tick still lands at 1.5s.
        at(1500);
        expect(hits()).toHaveLength(3);
        at(4400);
        // Ticks at 0.5s steps up to 4.0s; the burn ended at 4.4s.
        expect(total()).toBe(8 * 20);
        expect(dots.has("burn")).toBe(false);
    });

    it("lets the newest application's damage win", () => {
        const { dots, at, hits } = setup();
        dots.apply({ kind: "burn", source: "player" });
        at(600);
        dots.apply({ kind: "burn", source: "player", damage: 35 });
        at(1000);
        expect(hits()).toEqual([20, 35]);
        expect(dots.list()[0]).toMatchObject({ stacks: 1, damagePerTick: 35 });
    });
});

describe("Enemy DoTs poison (independent stacks)", () => {
    it("stacks in potency, each stack running out on its own 8s timer", () => {
        const { dots, at, hits, total } = setup();
        dots.apply({ kind: "poison", source: "player" });
        at(2500);
        dots.apply({ kind: "poison", source: "player" });
        at(3000);
        expect(hits()).toEqual([6, 6, 12]);
        // The first stack is not refreshed by the second.
        at(8000);
        expect(dots.list()[0]!.stacks).toBe(1);
        at(10500);
        expect(dots.has("poison")).toBe(false);
        expect(total()).toBe(8 * 6 + 8 * 6);
    });

    it("has no stack cap", () => {
        const { dots, at, hits } = setup();
        for (let i = 0; i < 12; i++) dots.apply({ kind: "poison", source: "player" });
        at(1000);
        expect(hits()).toEqual([72]);
    });
});

describe("Enemy DoTs bleed (group stacks)", () => {
    it("adds 1s per application from the 2nd stack and drops every stack together", () => {
        const { dots, at, hits } = setup();
        dots.apply({ kind: "bleed", source: "player" });
        at(2000);
        dots.apply({ kind: "bleed", source: "player" });
        expect(dots.list()[0]).toMatchObject({ stacks: 2, remainingMs: 4000 });
        at(5500);
        expect(dots.list()[0]!.stacks).toBe(2);
        at(6000);
        expect(hits()).toEqual([8, 8, 16, 16, 16, 16]);
        expect(dots.has("bleed")).toBe(false);
    });

    it("caps at five stacks; applications at the cap still add 1s", () => {
        const { dots, at, hits } = setup();
        for (let i = 0; i < 7; i++) dots.apply({ kind: "bleed", source: "player" });
        expect(dots.list()[0]).toMatchObject({ stacks: 5, remainingMs: 11000 });
        at(1000);
        expect(hits()).toEqual([40]);
    });
});

describe("Enemy DoTs API", () => {
    it("keeps player and enemy sources apart and reports the source on each tick", () => {
        const { dots, at, ticks, target } = setup();
        dots.apply({ kind: "burn", source: "player" });
        dots.apply({ kind: "burn", source: "enemy", damage: 5 });
        expect(dots.has("burn", "player")).toBe(true);
        expect(dots.has("burn", "enemy")).toBe(true);
        at(500);
        expect(ticks).toEqual([
            { target, kind: "burn", source: "player", damage: 20 },
            { target, kind: "burn", source: "enemy", damage: 5 },
        ]);
    });

    it("lists DoTs and reads the damage still due", () => {
        const { dots, at } = setup();
        dots.apply({ kind: "burn", source: "player" });
        dots.apply({ kind: "poison", source: "player" });
        expect(dots.remainingDamage("burn")).toBe(120);
        expect(dots.remainingDamage("poison")).toBe(48);
        at(500);
        expect(dots.remainingDamage("burn")).toBe(100);
        expect(dots.remainingDamage()).toBe(148);
        expect(dots.list()).toEqual([
            {
                kind: "burn",
                source: "player",
                stacks: 1,
                damagePerTick: 20,
                intervalMs: 500,
                remainingMs: 2500,
                remainingDamage: 100,
            },
            {
                kind: "poison",
                source: "player",
                stacks: 1,
                damagePerTick: 6,
                intervalMs: 1000,
                remainingMs: 7500,
                remainingDamage: 48,
            },
        ]);
        expect(dots.remainingDamage("bleed")).toBe(0);
        expect(dots.remainingDamage("burn", "enemy")).toBe(0);
    });

    it("refreshes durations back to full, never shortening them", () => {
        const { dots, at, total } = setup();
        dots.apply({ kind: "burn", source: "player" });
        dots.apply({ kind: "poison", source: "player" });
        at(2000);
        dots.refresh();
        expect(dots.list().map((dot) => dot.remainingMs)).toEqual([3000, 8000]);
        dots.refresh("burn");
        expect(dots.list()[0]!.remainingMs).toBe(3000);
        at(5000);
        expect(dots.has("burn")).toBe(false);
        expect(total()).toBe(10 * 20 + 5 * 6);
    });

    it("clears DoTs without ticking them", () => {
        const { dots, at, hits } = setup();
        dots.apply({ kind: "burn", source: "player" });
        dots.apply({ kind: "bleed", source: "player" });
        dots.clear("burn");
        expect(dots.has("burn")).toBe(false);
        at(1000);
        expect(hits()).toEqual([8]);
    });
});

describe("Enemy DoTs lifecycle", () => {
    it("never ticks after death or at 0 health, and ignores new applications on a dead target", () => {
        const { dots, target, advance, hits } = setup();
        dots.apply({ kind: "burn", source: "player" });
        target.hp = 0;
        advance(500);
        expect(hits()).toEqual([]);
        target.hp = 100;
        target.alive = false;
        advance(2500);
        expect(hits()).toEqual([]);
        dots.apply({ kind: "poison", source: "player" });
        expect(dots.has("poison")).toBe(false);
    });

    it("clear() releases every timer and is idempotent", () => {
        const { dots, advance, active, hits } = setup();
        dots.apply({ kind: "burn", source: "player" });
        dots.apply({ kind: "poison", source: "enemy" });
        dots.apply({ kind: "poison", source: "enemy" });
        dots.apply({ kind: "bleed", source: "player" });
        advance(FRAME);
        expect(active().length).toBeGreaterThan(0);
        dots.clear();
        dots.clear();
        expect(active()).toEqual([]);
        expect(dots.list()).toEqual([]);
        advance(10000);
        expect(hits()).toEqual([]);
    });

    it("does not tick while the scene clock is paused", () => {
        const { clock, dots, advance, hits } = setup();
        dots.apply({ kind: "burn", source: "player" });
        advance(250);
        clock.paused = true;
        advance(1000);
        expect(hits()).toEqual([]);
        clock.paused = false;
        advance(250);
        expect(hits()).toEqual([20]);
    });
});
