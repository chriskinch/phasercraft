import { describe, it, expect, vi, afterEach } from "vitest";
import PlayerBanes from "./PlayerBanes";
import { DEBUFF_DEFS, DEBUFF_KINDS } from "./debuffs";
import Player from "@entities/Player/Player";
import store from "@store";
import { setPlayerDebuffs } from "@store/gameReducer";

// Constructor-free fakes on the real prototypes (entity-seam convention). The
// scene clock is a fake that records each addEvent config, so tests fire timer
// callbacks by hand.

interface FakeTimer {
    config: {
        delay: number;
        repeat?: number;
        callback: (...args: unknown[]) => void;
        callbackScope: unknown;
        args: unknown[];
    };
    remove: ReturnType<typeof vi.fn>;
    fire(): void;
}

interface FakePlayer {
    alive: boolean;
    stats: Record<string, number>;
    takeDamage: ReturnType<typeof vi.fn>;
    refreshSpeed: ReturnType<typeof vi.fn>;
}

function makeBanes() {
    const created: FakeTimer[] = [];
    const time = {
        now: 1000,
        addEvent: vi.fn((config: FakeTimer["config"]) => {
            const timer: FakeTimer = {
                config,
                remove: vi.fn(),
                fire: () => config.callback.apply(config.callbackScope, config.args),
            };
            created.push(timer);
            return timer;
        }),
    };
    const banes = Object.create(PlayerBanes.prototype) as PlayerBanes;
    const entity: FakePlayer = {
        alive: true,
        stats: { speed: 100, attack_power: 40, magic_power: 20, defence: 10 },
        takeDamage: vi.fn(),
        refreshSpeed: vi.fn(),
    };
    Object.assign(banes, {
        scene: { time },
        timers: {},
        effects: new Map(),
        entity,
    });
    const timerFor = (key: string) => (banes.timers as unknown as Record<string, FakeTimer>)[key];
    return { banes, entity, time, created, timerFor };
}

const mirror = () => store.getState().game.playerDebuffs;

afterEach(() => {
    store.dispatch(setPlayerDebuffs([]));
});

describe("DEBUFF_DEFS", () => {
    it("defines every kind with a positive duration and something to do", () => {
        DEBUFF_KINDS.forEach((kind) => {
            const def = DEBUFF_DEFS[kind];
            expect(def.kind).toBe(kind);
            expect(def.durationMs).toBeGreaterThan(0);
            expect(def.tick ?? def.stats).toBeDefined();
        });
    });
});

describe("PlayerBanes apply / expire / refresh", () => {
    it("applies a debuff, mirrors it, and removes it on expiry", () => {
        const { banes, timerFor } = makeBanes();

        banes.apply({ kind: "slow" });

        expect(banes.has("slow")).toBe(true);
        expect(timerFor("slow").config.delay).toBe(DEBUFF_DEFS.slow.durationMs);
        expect(mirror()).toEqual([
            { kind: "slow", durationMs: DEBUFF_DEFS.slow.durationMs, expiresAt: 4000 },
        ]);

        timerFor("slow").fire();

        expect(banes.has("slow")).toBe(false);
        expect(banes.timers).toEqual({});
        expect(mirror()).toEqual([]);
    });

    it("refreshes on reapply instead of stacking", () => {
        const { banes, time, created } = makeBanes();
        banes.apply({ kind: "poison" });
        const [firstTick, firstExpiry] = created;

        time.now = 3000;
        banes.apply({ kind: "poison" });

        expect(firstTick.remove).toHaveBeenCalled();
        expect(firstExpiry.remove).toHaveBeenCalled();
        expect(banes.effects.size).toBe(1);
        expect(mirror()).toHaveLength(1);
        expect(mirror()[0].expiresAt).toBe(3000 + DEBUFF_DEFS.poison.durationMs);
    });

    it("takes overrides over the table defaults", () => {
        const { banes, timerFor } = makeBanes();

        banes.apply({
            kind: "burn",
            durationMs: 1000,
            tick: { damage: 3, intervalMs: 250, type: "burn" },
        });

        expect(timerFor("burn").config.delay).toBe(1000);
        expect(timerFor("burn:tick").config).toMatchObject({ delay: 250, repeat: 3 });
    });

    it("keeps different kinds independent", () => {
        const { banes, timerFor } = makeBanes();
        banes.apply({ kind: "slow" });
        banes.apply({ kind: "weaken" });

        timerFor("slow").fire();

        expect(banes.has("slow")).toBe(false);
        expect(banes.has("weaken")).toBe(true);
        expect(mirror().map((d) => d.kind)).toEqual(["weaken"]);
    });
});

describe("PlayerBanes DoT ticks", () => {
    it("ticks durationMs / intervalMs times through takeDamage with its combat type", () => {
        const { banes, entity, timerFor } = makeBanes();
        const { tick, durationMs } = DEBUFF_DEFS.poison;

        banes.apply({ kind: "poison" });
        const timer = timerFor("poison:tick");

        expect(timer.config.delay).toBe(tick!.intervalMs);
        expect(timer.config.repeat).toBe(durationMs / tick!.intervalMs - 1);
        timer.fire();
        expect(entity.takeDamage).toHaveBeenCalledWith(tick!.damage, "poison");
    });

    it("schedules the tick before the expiry so the last tick isn't lost", () => {
        const { banes, created } = makeBanes();

        banes.apply({ kind: "burn" });

        expect(created.map((t) => t.config.delay)).toEqual([
            DEBUFF_DEFS.burn.tick!.intervalMs,
            DEBUFF_DEFS.burn.durationMs,
        ]);
    });

    it("does not tick a dead player", () => {
        const { banes, entity, timerFor } = makeBanes();
        banes.apply({ kind: "burn" });
        entity.alive = false;

        timerFor("burn:tick").fire();

        expect(entity.takeDamage).not.toHaveBeenCalled();
    });
});

describe("PlayerBanes stat mods", () => {
    it("returns the same stats object when nothing is active", () => {
        const { banes, entity } = makeBanes();
        expect(banes.modify(entity.stats)).toBe(entity.stats);
    });

    it("slow lowers speed, re-aims the move, and reverts exactly on expiry", () => {
        const { banes, entity, timerFor } = makeBanes();

        banes.apply({ kind: "slow" });
        expect(banes.modify(entity.stats).speed).toBe(60);
        expect(entity.stats.speed).toBe(100);
        expect(entity.refreshSpeed).toHaveBeenCalledTimes(1);

        timerFor("slow").fire();
        expect(banes.modify(entity.stats)).toEqual(entity.stats);
        expect(entity.refreshSpeed).toHaveBeenCalledTimes(2);
    });

    it("weaken lowers attack and magic power only, and reverts on expiry", () => {
        const { banes, entity, timerFor } = makeBanes();

        banes.apply({ kind: "weaken" });
        expect(banes.modify(entity.stats)).toEqual({
            speed: 100,
            attack_power: 30,
            magic_power: 15,
            defence: 10,
        });
        expect(entity.refreshSpeed).not.toHaveBeenCalled();

        timerFor("weaken").fire();
        expect(banes.modify(entity.stats)).toEqual(entity.stats);
    });

    it("floors a stat at zero and skips stats the record lacks", () => {
        const { banes } = makeBanes();
        banes.apply({ kind: "slow", stats: { speed: -500, range: -10 } });

        expect(banes.modify({ speed: 100 })).toEqual({ speed: 0 });
    });
});

describe("PlayerBanes.cleanup", () => {
    it("removes every timer, clears effects and the mirror", () => {
        const { banes, created } = makeBanes();
        banes.apply({ kind: "poison" });
        banes.apply({ kind: "slow" });

        banes.cleanup();

        created.forEach((timer) => expect(timer.remove).toHaveBeenCalledTimes(1));
        expect(banes.timers).toEqual({});
        expect(banes.effects.size).toBe(0);
        expect(mirror()).toEqual([]);
    });

    it("is idempotent", () => {
        const { banes, created } = makeBanes();
        banes.apply({ kind: "burn" });

        banes.cleanup();
        banes.cleanup();

        created.forEach((timer) => expect(timer.remove).toHaveBeenCalledTimes(1));
    });
});

// The tick's damage path: Player.takeDamage is the tail Player.hit uses too.
describe("Player.takeDamage", () => {
    function makePlayer(shield: number) {
        const player = Object.create(Player.prototype) as Player;
        const health = { adjustValue: vi.fn() };
        const shieldPool = { adjustValue: vi.fn(), hasShield: () => shield > 0 };
        Object.assign(player, { health, shield: shieldPool });
        return { player, health, shieldPool };
    }

    it("hits health with combat text when there is no shield", () => {
        const { player, health, shieldPool } = makePlayer(0);

        player.takeDamage(10, "poison");

        expect(health.adjustValue).toHaveBeenCalledWith(-10, "poison");
        expect(shieldPool.adjustValue).not.toHaveBeenCalled();
    });

    it("is absorbed by an active shield", () => {
        const { player, health, shieldPool } = makePlayer(50);

        player.takeDamage(10, "burn");

        expect(shieldPool.adjustValue).toHaveBeenCalledWith(-10);
        expect(health.adjustValue).not.toHaveBeenCalled();
    });

    it("an enemy hit goes through the same path, without combat text", () => {
        const { player, health } = makePlayer(0);
        const emit = vi.fn();
        Object.assign(player, {
            stats: { defence: 0 },
            scene: { events: { emit } },
            retaliate: vi.fn(),
        });

        player.hit(20);

        expect(health.adjustValue).toHaveBeenCalledWith(-20, undefined);
        expect(emit).toHaveBeenCalledWith("player:hit", player, undefined);
    });
});
