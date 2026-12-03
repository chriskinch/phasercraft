import { describe, it, expect, vi, beforeEach } from "vitest";
import { GameObjects } from "phaser";
import Allies, { type MinionSummon } from "./Allies";
import type { GameObjects as GO, Scene } from "phaser";
import type Enemy from "@entities/Enemy/Enemy";
import type { AugmentId } from "@/types/augments";
import { AUGMENT_PARAMS } from "@/lib/augments";
import { raiseUndeadArmy } from "@/lib/spellValues";

// Allies (#731): lazy allied group + colliders, per-source cap with
// replace-oldest, tag queries, the enemy-side nearest lookup, and cleanup.
// Minion is mocked at the module seam with a minimal emitter.

const minions = vi.hoisted(() => [] as FakeMinion[]);

interface FakeMinion {
    x: number;
    y: number;
    source: string;
    tags: Set<string>;
    alive: boolean;
    order: number;
    slot: number;
    listeners: Map<string, ((...args: unknown[]) => void)[]>;
    once(event: string, fn: (...args: unknown[]) => void): void;
    emit(event: string, ...args: unknown[]): void;
    hasTag(tag: string): boolean;
    dismiss: ReturnType<typeof vi.fn>;
    extendLifespan: ReturnType<typeof vi.fn>;
    cleanup: ReturnType<typeof vi.fn>;
    options: Record<string, unknown>;
}

vi.mock("./Minion", () => ({
    default: vi.fn(function (this: FakeMinion, options: Record<string, unknown>) {
        this.options = options;
        this.x = options.x as number;
        this.y = options.y as number;
        this.source = options.source as string;
        this.tags = new Set(["minion", this.source, ...((options.tags as string[]) ?? [])]);
        this.alive = true;
        this.order = 0;
        this.slot = options.slot as number;
        this.listeners = new Map();
        this.once = (event, fn) => {
            this.listeners.set(event, [...(this.listeners.get(event) ?? []), fn]);
        };
        this.emit = (event, ...args) => {
            const fns = this.listeners.get(event) ?? [];
            this.listeners.delete(event);
            fns.forEach((fn) => fn(...args));
        };
        this.hasTag = (tag) => this.tags.has(tag);
        this.dismiss = vi.fn(() => {
            this.alive = false;
            this.emit(GameObjects.Events.DESTROY, this);
        });
        this.extendLifespan = vi.fn();
        this.cleanup = vi.fn();
        minions.push(this);
    }),
}));

function collider() {
    const c = { world: {} as object | null, destroy: vi.fn() };
    c.destroy.mockImplementation(() => {
        c.world = null;
    });
    return c;
}

function setup(obstacles: GO.GameObject[] = [], augments?: () => readonly AugmentId[]) {
    const group = { add: vi.fn(), remove: vi.fn(), runChildUpdate: true };
    // The scene emitter: listeners by event, fired by hand.
    const listeners = new Map<string, { fn: (...args: unknown[]) => void; context: unknown }>();
    const events = {
        on: vi.fn((event: string, fn: (...args: unknown[]) => void, context: unknown) =>
            listeners.set(event, { fn, context })
        ),
        off: vi.fn((event: string) => listeners.delete(event)),
        fire: (event: string, ...args: unknown[]) => {
            const listener = listeners.get(event);
            listener?.fn.apply(listener.context, args);
        },
    };
    const colliders: ReturnType<typeof collider>[] = [];
    const scene = {
        events,
        add: { group: vi.fn(() => group) },
        physics: {
            add: {
                collider: vi.fn(() => {
                    const c = collider();
                    colliders.push(c);
                    return c;
                }),
            },
        },
    };
    const hero = { name: "hero" } as unknown as GO.GameObject;
    const enemies = { name: "enemies" } as unknown as GO.Group;
    const allies = new Allies({
        scene: scene as unknown as Scene,
        player: () => hero,
        enemies: () => enemies,
        obstacles: () => obstacles,
        augments,
    });
    return { allies, scene, events, group, colliders, hero, enemies };
}

const undead = (overrides: Partial<MinionSummon> = {}): MinionSummon => ({
    source: "test-undead",
    key: "baby-ghoul",
    cap: 2,
    duration: 20,
    stats: { attack_power: 5, health_max: 20, speed: 100, attack_speed: 1, range: 30 },
    ...overrides,
});

describe("Allies", () => {
    beforeEach(() => {
        minions.length = 0;
    });

    it("is inert until the first summon: no group, no colliders", () => {
        const { allies, scene } = setup();
        expect(allies.group).toBeNull();
        expect(allies.query()).toEqual([]);
        expect(allies.nearest({ x: 0, y: 0 }, 1000)).toBeNull();
        expect(scene.add.group).not.toHaveBeenCalled();
        expect(scene.physics.add.collider).not.toHaveBeenCalled();
        expect(scene.events.on).not.toHaveBeenCalled();
        expect(() => allies.cleanup()).not.toThrow();
        expect(scene.events.off).not.toHaveBeenCalled();
    });

    it("first summon creates the group and colliders once: minions, player, enemies, map", () => {
        const layer = { name: "layer" } as unknown as GO.GameObject;
        const { allies, scene, group, hero, enemies } = setup([layer]);

        const first = allies.summon(undead(), { x: 1, y: 2 });
        allies.summon(undead(), { x: 3, y: 4 });

        expect(scene.add.group).toHaveBeenCalledTimes(1);
        expect(scene.add.group).toHaveBeenCalledWith({ runChildUpdate: true });
        const pairs = scene.physics.add.collider.mock.calls as unknown[][];
        expect(pairs).toEqual([
            [group, group],
            [group, hero, undefined, expect.any(Function)],
            [group, enemies, undefined, expect.any(Function)],
            [group, layer],
        ]);
        expect(group.add).toHaveBeenCalledWith(first);
        expect(minions[0]!.options).toMatchObject({ x: 1, y: 2, source: "test-undead", slot: 0 });
        expect(minions[1]!.options).toMatchObject({ slot: 1 });
        // The cap is the source's business, not the minion's.
        expect(minions[0]!.options).not.toHaveProperty("cap");
    });

    it("every minion passes through the player and non-target enemies but collides with its live target", () => {
        const layer = {} as GO.GameObject;
        const { allies, scene } = setup([layer]);
        // A default minion (no extra tags) and a second source: same behaviour.
        const plain = allies.summon(undead(), { x: 0, y: 0 });
        const other = allies.summon(undead({ source: "other", tags: ["undead"] }), {
            x: 0,
            y: 0,
        });
        const calls = scene.physics.add.collider.mock.calls as unknown[][];
        for (const call of [calls[1], calls[2]]) {
            const process = call![3] as (first: unknown, second: unknown) => boolean;
            for (const minion of [plain, other]) {
                const combatant = {};
                expect(process(minion, combatant)).toBe(false);
                expect(process(combatant, minion)).toBe(false);
                const target = { alive: true } as Enemy;
                minion!.target = target;
                expect(process(minion, target)).toBe(true);
                expect(process(target, minion)).toBe(true);
                expect(process(minion, combatant)).toBe(false);
                target.alive = false;
                expect(process(minion, target)).toBe(false);
                expect(process(target, minion)).toBe(false);
                minion!.target = null;
            }
            // A pair with no minion in it is left to collide as before.
            expect(process({}, {})).toBe(true);
        }
        // Minion↔minion and map colliders carry no filter: they always collide.
        expect(calls[0]).toHaveLength(2);
        expect(calls[3]).toHaveLength(2);
    });

    it("passes an unlimited duration through untouched", () => {
        const { allies } = setup();
        allies.summon(undead({ source: "pet", cap: 1, duration: null }), { x: 0, y: 0 });
        expect(minions[0]!.options.duration).toBeNull();
    });

    it("at the cap, replaces the oldest of that source only", () => {
        const { allies } = setup();
        const other = allies.summon(undead({ source: "other", cap: 1 }), { x: 0, y: 0 });
        const a = allies.summon(undead(), { x: 0, y: 0 });
        const b = allies.summon(undead(), { x: 0, y: 0 });
        const c = allies.summon(undead(), { x: 0, y: 0 });

        expect((a as unknown as FakeMinion).dismiss).toHaveBeenCalledTimes(1);
        expect((b as unknown as FakeMinion).dismiss).not.toHaveBeenCalled();
        expect((other as unknown as FakeMinion).dismiss).not.toHaveBeenCalled();
        expect(allies.live("test-undead")).toEqual([b, c]);
        expect(allies.count()).toBe(3);
    });

    it("Legion's cap (8): 2 minions per corpse keep the newest 8; dropping it trims to 5 on the next raise", () => {
        const { allies } = setup();
        const legion = raiseUndeadArmy(AUGMENT_PARAMS.legion);
        const raise = (army: ReturnType<typeof raiseUndeadArmy>) => {
            for (let i = 0; i < army.perCorpse; i++)
                allies.summon(
                    undead({ source: "RaiseUndead", cap: army.cap, duration: army.duration }),
                    { x: 0, y: 0 }
                );
        };
        for (let corpse = 0; corpse < 5; corpse++) raise(legion);
        expect(allies.live("RaiseUndead")).toEqual(minions.slice(2));
        expect(minions.slice(0, 2).every((m) => m.dismiss.mock.calls.length === 1)).toBe(true);
        raise(raiseUndeadArmy(null));
        expect(allies.live("RaiseUndead")).toEqual(minions.slice(6));
        expect(allies.live("RaiseUndead")).toHaveLength(5);
    });

    it("a dead minion frees its cap slot and leaves the group", () => {
        const { allies, group } = setup();
        const a = allies.summon(undead(), { x: 0, y: 0 }) as unknown as FakeMinion;
        const b = allies.summon(undead(), { x: 0, y: 0 }) as unknown as FakeMinion;

        a.alive = false;
        a.emit("minion:dead", a);

        expect(group.remove).toHaveBeenCalledWith(a);
        allies.summon(undead(), { x: 0, y: 0 });
        expect(b.dismiss).not.toHaveBeenCalled();
        expect(allies.live("test-undead")).toHaveLength(2);
    });

    it("a replacement takes the freed formation slot, so none double up", () => {
        const { allies } = setup();
        allies.summon(undead(), { x: 0, y: 0 });
        allies.summon(undead(), { x: 0, y: 0 });
        allies.summon(undead(), { x: 0, y: 0 });
        const slots = allies.query().map((m) => (m as unknown as FakeMinion).slot);
        expect(slots.sort()).toEqual([0, 1]);
    });

    it("queries live minions by tag, oldest first", () => {
        const { allies } = setup();
        const a = allies.summon(undead({ tags: ["undead"] }), { x: 0, y: 0 });
        const pet = allies.summon(undead({ source: "pet", cap: 1 }), { x: 0, y: 0 });
        expect(allies.query()).toEqual([a, pet]);
        expect(allies.query("undead")).toEqual([a]);
        expect(allies.query("pet")).toEqual([pet]);
        expect(allies.query("minion")).toEqual([a, pet]);
    });

    it("finds the nearest live minion within a radius", () => {
        const { allies } = setup();
        const far = allies.summon(undead({ cap: 5 }), { x: 0, y: 90 });
        const near = allies.summon(undead({ cap: 5 }), { x: 0, y: 40 });
        const dead = allies.summon(undead({ cap: 5 }), { x: 0, y: 10 }) as unknown as FakeMinion;
        dead.alive = false;

        expect(allies.nearest({ x: 0, y: 0 }, 100)).toEqual({ minion: near, distance: 40 });
        expect(allies.nearest({ x: 0, y: 0 }, 30)).toBeNull();
        expect(far).toBeTruthy();
    });

    it("lists live minions within a radius, and allocates nothing with none", () => {
        const { allies } = setup();
        const empty1 = allies.within({ x: 0, y: 0 }, 100);
        const empty2 = allies.within({ x: 0, y: 0 }, 100);
        expect(empty1).toEqual([]);
        expect(empty1).toBe(empty2);

        const near = allies.summon(undead({ cap: 5 }), { x: 0, y: 40 });
        allies.summon(undead({ cap: 5 }), { x: 0, y: 140 });
        const dead = allies.summon(undead({ cap: 5 }), { x: 0, y: 10 }) as unknown as FakeMinion;
        dead.alive = false;
        expect(allies.within({ x: 0, y: 0 }, 100)).toEqual([near]);
    });

    it("halt stops minion updates and further summons", () => {
        const { allies, group } = setup();
        allies.summon(undead(), { x: 0, y: 0 });
        allies.halt();
        expect(group.runChildUpdate).toBe(false);
        expect(allies.summon(undead(), { x: 0, y: 0 })).toBeNull();
    });

    it("refuses a cap below 1", () => {
        const { allies } = setup();
        expect(allies.summon(undead({ cap: 0 }), { x: 0, y: 0 })).toBeNull();
        expect(minions).toHaveLength(0);
    });

    it("cleanup releases every collider once and each minion; idempotent", () => {
        const { allies, colliders } = setup([{} as GO.GameObject]);
        allies.summon(undead(), { x: 0, y: 0 });
        allies.summon(undead({ source: "pet", cap: 1, duration: null }), { x: 0, y: 0 });

        allies.cleanup();
        allies.cleanup();

        expect(colliders).toHaveLength(4);
        colliders.forEach((c) => expect(c.destroy).toHaveBeenCalledTimes(1));
        minions.forEach((m) => expect(m.cleanup).toHaveBeenCalledTimes(1));
        expect(allies.group).toBeNull();
        expect(allies.query()).toEqual([]);
        expect(allies.summon(undead(), { x: 0, y: 0 })).toBeNull();
    });

    it("skips a collider whose world is already gone (scene torn down)", () => {
        const { allies, colliders } = setup();
        allies.summon(undead(), { x: 0, y: 0 });
        colliders[0]!.world = null;
        expect(() => allies.cleanup()).not.toThrow();
        expect(colliders[0]!.destroy).not.toHaveBeenCalled();
    });

    describe("minion augment hook", () => {
        const gravePact = (): readonly AugmentId[] => ["gravePact"];

        it("runs summon augments of the source spell's school (Grave Pact: Raise Undead +25%)", () => {
            const { allies } = setup([], gravePact);
            allies.summon(undead({ source: "RaiseUndead", duration: 30 }), { x: 0, y: 0 });
            expect(minions[0]!.options.duration).toBe(37.5);
        });

        it("runs no augments without the option", () => {
            const { allies } = setup();
            allies.summon(undead({ source: "RaiseUndead", duration: 30 }), { x: 0, y: 0 });
            expect(minions[0]!.options.duration).toBe(30);
        });

        it("listens for kills from the first summon and runs kill augments on live minions", () => {
            const { allies, events } = setup([], gravePact);
            const raised = allies.summon(undead({ source: "RaiseUndead" }), { x: 0, y: 0 });
            const pet = allies.summon(undead({ source: "SummonBeast", cap: 1 }), { x: 0, y: 0 });
            expect(events.on).toHaveBeenCalledTimes(1);
            expect(events.on).toHaveBeenCalledWith("enemy:killed", allies.onEnemyKilled, allies);

            events.fire("enemy:killed", { killer: "minion" });

            expect((raised as unknown as FakeMinion).extendLifespan).toHaveBeenCalledWith(0.25);
            expect((pet as unknown as FakeMinion).extendLifespan).not.toHaveBeenCalled();
        });

        it("cleanup releases the kill listener once", () => {
            const { allies, events } = setup([], gravePact);
            allies.summon(undead({ source: "RaiseUndead" }), { x: 0, y: 0 });
            allies.cleanup();
            allies.cleanup();
            expect(events.off).toHaveBeenCalledTimes(1);
            expect(events.off).toHaveBeenCalledWith("enemy:killed", allies.onEnemyKilled, allies);
        });
    });
});
