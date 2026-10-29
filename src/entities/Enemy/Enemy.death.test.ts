import { describe, it, expect, vi } from "vitest";
import { Events, Scenes } from "phaser";
import Enemy from "./Enemy";
import EnemyMarks from "./EnemyMarks";
import Miniboss from "./Miniboss";
import Corpses from "./Corpses";
import { ENEMY_KILLED } from "./death";
import type { DeathContext } from "./death";
import type { ActiveDot } from "./EnemyDots";

// Death context + corpse (#701), on the real prototype with constructor-free
// fakes at the entity seam (AGENTS.md lifecycle tests).
const ring = vi.hoisted(() => ({ attach: vi.fn(), detach: vi.fn() }));
vi.mock("@entities/UI/SelectionRing", () => ({ default: { for: vi.fn(() => ring) } }));

interface TweenConfig {
    onComplete: () => void;
}

function makeScene() {
    const events = new Events.EventEmitter();
    const tweens: { config: TweenConfig; remove: ReturnType<typeof vi.fn> }[] = [];
    const scene = {
        events,
        physics: { world: { disable: vi.fn() } },
        enemies: { remove: vi.fn() },
        active_enemies: { remove: vi.fn() },
        tweens: {
            add: vi.fn((config: TweenConfig) => {
                const tween = { config, remove: vi.fn() };
                tweens.push(tween);
                return tween;
            }),
        },
    };
    return { scene, events, tweens };
}

const burning: ActiveDot = {
    kind: "burn",
    source: "player",
    stacks: 1,
    damagePerTick: 20,
    intervalMs: 500,
    remainingMs: 1500,
    remainingDamage: 60,
};

function makeEnemy(scene: ReturnType<typeof makeScene>["scene"], proto: object = Enemy.prototype) {
    const enemy = Object.create(proto) as Enemy;
    let health = 100;
    let dots: ActiveDot[] = [burning];
    Object.assign(enemy, {
        uuid: "enemy-1",
        x: 120,
        y: 80,
        scale: 1,
        key: "fungant",
        combat_type: "melee",
        level: 3,
        minion: true,
        alive: true,
        state: "spawned",
        sprite_scale: 2,
        base_stats: { damage: 5, health_max: 100 },
        scene,
        scene_events: scene.events,
        setDepth: vi.fn(),
        deselect: vi.fn(),
        destroy: vi.fn(),
        dropLoot: vi.fn(),
        monster: { death: vi.fn() },
        abilities: [],
        health: {
            remove: vi.fn(),
            getValue: () => health,
            adjustValue: (adj: number) => (health = Math.max(0, health + adj)),
        },
        banes: {
            timers: {},
            getChildren: () => [{ name: "frostbolt", kind: "slow", cc: "slow" }],
            dots: () => dots,
            clearDots: vi.fn(() => (dots = [])),
        },
    });
    return enemy;
}

const killed = (events: Events.EventEmitter) => {
    const listener = vi.fn<(context: DeathContext) => void>();
    events.on(ENEMY_KILLED, listener);
    return listener;
};

describe("Enemy death context (#701)", () => {
    it("emits one snapshot holding the banes and DoTs present at death", () => {
        const { scene, events } = makeScene();
        const listener = killed(events);
        const enemy = makeEnemy(scene);

        enemy.death();

        expect(listener).toHaveBeenCalledOnce();
        const context = listener.mock.calls[0][0];
        expect(context).toMatchObject({
            id: "enemy-1",
            x: 120,
            y: 80,
            key: "fungant",
            sprite_scale: 2,
            boss: false,
            minion: true,
            banes: [{ name: "frostbolt", kind: "slow", cc: "slow", stun: false, frozen: false }],
            dots: [burning],
            marks: [],
            killer: "player",
            killedBy: [],
        });
        // The DoTs were cleared after the snapshot, not before.
        expect(enemy.banes.clearDots).toHaveBeenCalled();
        expect(context.dots).toHaveLength(1);
    });

    it("fires once per death, after enemy:dead", () => {
        const { scene, events } = makeScene();
        const order: string[] = [];
        events.on("enemy:dead", () => order.push("dead"));
        events.on(ENEMY_KILLED, () => order.push("killed"));

        makeEnemy(scene).death();
        makeEnemy(scene).death();

        expect(order).toEqual(["dead", "killed", "dead", "killed"]);
    });

    it("credits the killing blow's source and tags", () => {
        const { scene, events } = makeScene();
        const listener = killed(events);
        const enemy = makeEnemy(scene);

        enemy.hit({ power: 100, by: { killer: "enemy", tags: ["death-blast"] } });
        enemy.death();

        expect(listener.mock.calls[0][0]).toMatchObject({
            killer: "enemy",
            killedBy: ["death-blast"],
        });
    });

    it("credits the player when unnamed damage landed after the named hit", () => {
        const { scene, events } = makeScene();
        const listener = killed(events);
        const enemy = makeEnemy(scene);

        enemy.hit({ power: 40, by: { killer: "player", tags: ["burn"] } });
        enemy.health.adjustValue(-60);
        enemy.death();

        expect(listener.mock.calls[0][0]).toMatchObject({ killer: "player", killedBy: [] });
    });

    it("flags a miniboss corpse as a boss", () => {
        const { scene, events } = makeScene();
        const listener = killed(events);
        const enemy = makeEnemy(scene, Miniboss.prototype);
        (enemy as unknown as { bestiaryId(): string }).bestiaryId = () => "miniboss:fungant";

        enemy.death();

        expect(listener.mock.calls[0][0]).toMatchObject({ boss: true });
    });
});

describe("Enemy corpse (#701)", () => {
    it("decomposes as before: one 10 s fade to alpha 0, then destroy", () => {
        const { scene, tweens } = makeScene();
        const enemy = makeEnemy(scene);

        enemy.death();

        expect(scene.tweens.add).toHaveBeenCalledOnce();
        expect(scene.tweens.add.mock.calls[0][0]).toMatchObject({
            targets: enemy,
            alpha: 0,
            ease: "Power1",
            duration: 10000,
        });
        tweens[0].config.onComplete();
        expect(enemy.destroy).toHaveBeenCalledOnce();
        Corpses.peek(scene as never)?.cleanup();
    });

    it("is registered for the fade and leaves the registry when it ends", () => {
        const { scene, tweens } = makeScene();
        const enemy = makeEnemy(scene);

        enemy.death();
        const registry = Corpses.peek(scene as never)!;
        const corpse = enemy.corpse!;
        expect(registry.list()).toEqual([corpse]);
        expect(corpse.context.id).toBe("enemy-1");

        tweens[0].config.onComplete();
        // destroy() runs cleanup() on DESTROY; the fake destroy doesn't, so call it.
        enemy.cleanup();

        expect(registry.list()).toEqual([]);
        expect(corpse.present).toBe(false);
        registry.cleanup();
    });

    it("consume cancels the fade and removes the corpse, once", () => {
        const { scene, tweens } = makeScene();
        const enemy = makeEnemy(scene);
        enemy.death();
        const registry = Corpses.peek(scene as never)!;
        const corpse = enemy.corpse!;

        expect(registry.consume(corpse)?.id).toBe("enemy-1");
        expect(registry.consume(corpse)).toBeNull();

        expect(tweens[0].remove).toHaveBeenCalledOnce();
        expect(enemy.destroy).toHaveBeenCalledOnce();
        expect(registry.list()).toEqual([]);
        registry.cleanup();
    });

    it("scene SHUTDOWN mid-fade releases the corpse and the fade; cleanup is idempotent", () => {
        const { scene, events, tweens } = makeScene();
        const enemy = makeEnemy(scene);
        enemy.death();
        const registry = Corpses.peek(scene as never)!;
        const corpse = enemy.corpse!;

        events.emit(Scenes.Events.SHUTDOWN);
        enemy.cleanup();
        enemy.cleanup();

        expect(corpse.present).toBe(false);
        expect(registry.list()).toEqual([]);
        expect(Corpses.peek(scene as never)).toBeUndefined();
        expect(tweens[0].remove).toHaveBeenCalledOnce();
        expect(events.listenerCount(Scenes.Events.SHUTDOWN)).toBe(0);
    });
});

describe("enemy marked death snapshot", () => {
    it("emits paid marks before clearing them without firing pending damage", () => {
        const { scene, events } = makeScene();
        const enemy = makeEnemy(scene);
        const marks = [{ id: "paid-1", kind: "death", source: "player" as const }];
        const clear = vi.fn(() => marks.splice(0));
        Object.assign(enemy.banes, {
            marks: () => marks.map((mark) => ({ ...mark })),
            clearMarks: clear,
        });
        let context: DeathContext | undefined;
        events.on(ENEMY_KILLED, (value: DeathContext) => {
            context = value;
        });
        enemy.death();
        expect(context?.marks).toEqual([{ id: "paid-1", kind: "death", source: "player" }]);
        expect(clear).toHaveBeenCalledOnce();
        expect(marks).toEqual([]);
    });
});

describe("marked enemy deferred death", () => {
    it("keeps paid mark ids for the real death snapshot after health drops to zero", () => {
        const { scene, events } = makeScene();
        const enemy = makeEnemy(scene);
        const callbacks: (() => void)[] = [];
        const clock = {
            addEvent: (config: { callback: () => void }) => {
                callbacks.push(config.callback);
                return { remove: vi.fn() };
            },
        };
        const marks = new EnemyMarks(clock as unknown as Phaser.Time.Clock, enemy, () => {});
        const hit = vi.fn(() => enemy.health.adjustValue(-100));
        Object.assign(enemy.banes, { marks: () => marks.list(), clearMarks: () => marks.clear() });
        const first = marks.apply({
            kind: "death",
            source: "player",
            durationMs: 6000,
            pendingHit: hit,
        });
        const second = marks.apply({
            kind: "death",
            source: "player",
            durationMs: 6000,
            pendingHit: hit,
        });
        callbacks[0]();
        expect(enemy.alive).toBe(true);
        expect(enemy.health.getValue()).toBe(0);
        marks.resolveAll();
        callbacks[1]();
        let context: DeathContext | undefined;
        const killed = vi.fn((value: DeathContext) => {
            context = value;
        });
        events.on(ENEMY_KILLED, killed);
        enemy.death();
        expect(context?.marks.map((mark) => mark.id)).toEqual([first, second]);
        expect(killed).toHaveBeenCalledOnce();
        expect(hit).toHaveBeenCalledOnce();
        expect(marks.list()).toEqual([]);
    });
});
