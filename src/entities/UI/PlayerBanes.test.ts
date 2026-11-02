import { describe, it, expect, vi, afterEach } from "vitest";
import PlayerBanes from "./PlayerBanes";
import { BANE_DEFS, BANE_KINDS } from "./baneDefs";
import Player from "@entities/Player/Player";
import store from "@store";
import { setPlayerBanes } from "@store/gameReducer";
import { currentPlayerBaneModifiers, modifyBaneStats } from "@/lib/playerBaneStats";
import TimedBanes from "./TimedBanes";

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

const mirror = () => store.getState().game.playerBanes;

afterEach(() => {
    store.dispatch(setPlayerBanes([]));
});

describe("BANE_DEFS", () => {
    it("defines every kind with a positive duration and something to do", () => {
        BANE_KINDS.forEach((kind) => {
            const def = BANE_DEFS[kind];
            expect(def.kind).toBe(kind);
            expect(def.durationMs).toBeGreaterThan(0);
            expect(def.tick ?? def.stats).toBeDefined();
        });
    });
});

describe("PlayerBanes apply / expire / refresh", () => {
    it("applies a bane, mirrors it, and removes it on expiry", () => {
        const { banes, timerFor } = makeBanes();

        banes.apply({ kind: "slow" });

        expect(banes.has("slow")).toBe(true);
        expect(timerFor("slow").config.delay).toBe(BANE_DEFS.slow.durationMs);
        expect(mirror()).toEqual([
            { kind: "slow", durationMs: BANE_DEFS.slow.durationMs, expiresAt: 4000 },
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
        expect(mirror()[0].expiresAt).toBe(3000 + BANE_DEFS.poison.durationMs);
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
        const { tick, durationMs } = BANE_DEFS.poison;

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
            BANE_DEFS.burn.tick!.intervalMs,
            BANE_DEFS.burn.durationMs,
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

describe("PlayerBanes.activeKinds", () => {
    it("lists each kind once, in BANE_KINDS order, and is empty with no banes", () => {
        const { banes } = makeBanes();
        expect(banes.activeKinds()).toEqual([]);

        banes.apply({ kind: "weaken" });
        banes.apply({ kind: "poison" });
        banes.apply({ kind: "poison" });

        expect(banes.activeKinds()).toEqual(
            BANE_KINDS.filter((k) => k === "poison" || k === "weaken")
        );
        banes.cleanup();
    });

    it("counts an owned (self-inflicted) slow as slow, once alongside a hostile slow", () => {
        const { banes } = makeBanes();
        banes.applyOwnedSlow({}, { durationMs: 8000, speed: -20 });
        expect(banes.activeKinds()).toEqual(["slow"]);

        banes.apply({ kind: "slow" });
        banes.applyOwnedSlow({}, { durationMs: 8000, speed: -20 });

        expect(banes.activeKinds()).toEqual(["slow"]);
        banes.cleanup();
    });
});

describe("PlayerBanes.clearAll", () => {
    it("removes every kind incl. owned slows, releases every timer, reverts stats and the mirror", () => {
        const { banes, entity, created } = makeBanes();
        banes.apply({ kind: "poison" });
        banes.apply({ kind: "burn" });
        banes.apply({ kind: "slow" });
        banes.apply({ kind: "weaken" });
        banes.applyOwnedSlow({}, { durationMs: 8000, speed: -30 });
        banes.applyOwnedSlow({}, { durationMs: 8000, speed: -30 });
        expect(mirror().length).toBeGreaterThan(0);
        entity.refreshSpeed.mockClear();

        banes.clearAll();

        expect(banes.activeKinds()).toEqual([]);
        BANE_KINDS.forEach((kind) => expect(banes.has(kind)).toBe(false));
        expect(banes.effects.size).toBe(0);
        expect(banes.timers).toEqual({});
        created.forEach((timer) => expect(timer.remove).toHaveBeenCalled());
        expect(banes.modify(entity.stats)).toEqual(entity.stats);
        expect(modifyBaneStats(entity.stats, currentPlayerBaneModifiers())).toEqual(entity.stats);
        expect(mirror()).toEqual([]);
        expect(entity.refreshSpeed).toHaveBeenCalledTimes(1);
    });

    it("clears a lone owned slow", () => {
        const { banes, entity } = makeBanes();
        banes.applyOwnedSlow({}, { durationMs: 8000, speed: -30 });
        entity.refreshSpeed.mockClear();

        banes.clearAll();

        expect(banes.has("slow")).toBe(false);
        expect(banes.modify(entity.stats).speed).toBe(100);
        expect(mirror()).toEqual([]);
        expect(entity.refreshSpeed).toHaveBeenCalledTimes(1);
    });

    it("is idempotent, and a no-op with no banes", () => {
        const { banes, entity, created, time } = makeBanes();
        banes.clearAll();
        expect(entity.refreshSpeed).not.toHaveBeenCalled();
        expect(created).toEqual([]);

        banes.apply({ kind: "burn" });
        banes.clearAll();
        entity.refreshSpeed.mockClear();
        const dispatch = vi.spyOn(store, "dispatch");
        banes.clearAll();

        created.forEach((timer) => expect(timer.remove).toHaveBeenCalledTimes(1));
        expect(entity.refreshSpeed).not.toHaveBeenCalled();
        expect(dispatch).not.toHaveBeenCalled();
        expect(time.addEvent).toHaveBeenCalledTimes(created.length);
        dispatch.mockRestore();
    });

    it("leaves the holder usable: a later apply works again", () => {
        const { banes } = makeBanes();
        banes.apply({ kind: "poison" });
        banes.clearAll();

        banes.apply({ kind: "poison" });

        expect(banes.activeKinds()).toEqual(["poison"]);
        expect(mirror().map(({ kind }) => kind)).toEqual(["poison"]);
        banes.cleanup();
    });
});

describe("independently owned slows (#763)", () => {
    const selfSlow = { durationMs: 8000, speed: (speed: number) => -speed * 0.15 };

    it.each(["owned first", "hostile first"])(
        "%s: applies only the strongest slow and mirrors its timer",
        (order) => {
            const { banes, entity } = makeBanes();
            const source = {};
            const owned = () => banes.applyOwnedSlow(source, selfSlow);
            const hostile = () => banes.apply({ kind: "slow" });
            (order === "owned first" ? [owned, hostile] : [hostile, owned]).forEach((f) => f());

            expect(banes.modify(entity.stats).speed).toBe(60);
            expect(modifyBaneStats(entity.stats, currentPlayerBaneModifiers()).speed).toBe(60);
            expect(mirror()).toEqual([{ kind: "slow", durationMs: 3000, expiresAt: 4000 }]);
            expect(entity.refreshSpeed).toHaveBeenCalledTimes(2);
            banes.cleanup();
        }
    );

    it("legacy expiry leaves the owned slow alive and refreshes movement and HUD", () => {
        const { banes, entity, timerFor } = makeBanes();
        banes.applyOwnedSlow({}, selfSlow);
        banes.apply({ kind: "slow" });

        timerFor("slow").fire();

        expect(banes.has("slow")).toBe(true);
        expect(banes.modify(entity.stats).speed).toBe(85);
        expect(mirror()).toEqual([{ kind: "slow", durationMs: 8000, expiresAt: 9000 }]);
        expect(entity.refreshSpeed).toHaveBeenCalledTimes(3);
        banes.cleanup();
    });

    it("removing an owned slow preserves the hostile slot and legacy HUD order", () => {
        const { banes, entity, timerFor } = makeBanes();
        const source = {};
        banes.apply({ kind: "poison" });
        banes.apply({ kind: "slow" });
        banes.apply({ kind: "weaken" });
        const hostileExpiry = timerFor("slow");
        banes.applyOwnedSlow(source, { durationMs: 1000, speed: -70 });
        expect(mirror().map(({ kind }) => kind)).toEqual(["poison", "slow", "weaken"]);
        expect(mirror()[1].durationMs).toBe(1000);

        banes.removeOwnedSlow(source);

        expect(hostileExpiry.remove).not.toHaveBeenCalled();
        expect(banes.modify(entity.stats).speed).toBe(60);
        expect(mirror()[1]).toEqual({ kind: "slow", durationMs: 3000, expiresAt: 4000 });
        banes.cleanup();
    });

    it("owned expiry falls back to another owned source, then to legacy", () => {
        const { banes, entity, created } = makeBanes();
        banes.apply({ kind: "slow", durationMs: 10000, stats: { speed: -10 } });
        banes.applyOwnedSlow({}, selfSlow);
        const weakerExpiry = created.at(-1)!;
        banes.applyOwnedSlow({}, { durationMs: 2000, speed: -70 });
        const strongerExpiry = created.at(-1)!;
        expect(banes.modify(entity.stats).speed).toBe(30);

        strongerExpiry.fire();
        expect(banes.modify(entity.stats).speed).toBe(85);
        expect(mirror()[0].durationMs).toBe(8000);
        weakerExpiry.fire();
        expect(banes.modify(entity.stats).speed).toBe(90);
        expect(mirror()[0].durationMs).toBe(10000);
        banes.cleanup();
    });

    it("each owner refreshes and removes only its own source; old callbacks cannot clear it", () => {
        const { banes, entity, created, time } = makeBanes();
        const first = {};
        const second = {};
        banes.applyOwnedSlow(first, selfSlow);
        const oldExpiry = created.at(-1)!;
        banes.applyOwnedSlow(second, { durationMs: 4000, speed: -50 });
        const secondExpiry = created.at(-1)!;
        time.now = 2000;
        banes.applyOwnedSlow(first, { durationMs: 6000, speed: -60 });
        const refreshedExpiry = created.at(-1)!;

        expect(oldExpiry.remove).toHaveBeenCalledTimes(1);
        expect(secondExpiry.remove).not.toHaveBeenCalled();
        oldExpiry.fire();
        expect(banes.modify(entity.stats).speed).toBe(40);
        expect(mirror()).toEqual([{ kind: "slow", durationMs: 6000, expiresAt: 8000 }]);
        banes.removeOwnedSlow(second);
        expect(secondExpiry.remove).toHaveBeenCalledTimes(1);
        expect(refreshedExpiry.remove).not.toHaveBeenCalled();
        banes.removeOwnedSlow(first);
        banes.removeOwnedSlow(first);
        expect(refreshedExpiry.remove).toHaveBeenCalledTimes(1);
        expect(banes.has("slow")).toBe(false);
        expect(banes.modify(entity.stats)).toBe(entity.stats);
        expect(mirror()).toEqual([]);
    });

    it("preserves legacy replacement semantics and ignores stale legacy expiry callbacks", () => {
        const { banes, entity, timerFor, time } = makeBanes();
        banes.applyOwnedSlow({}, selfSlow);
        banes.apply({ kind: "slow" });
        const oldExpiry = timerFor("slow");
        time.now = 2000;
        banes.apply({ kind: "slow", durationMs: 1000, stats: { speed: -5 } });
        expect(oldExpiry.remove).toHaveBeenCalledTimes(1);
        oldExpiry.fire();
        expect(banes.effects.size).toBe(1);
        expect(banes.modify(entity.stats).speed).toBe(85);
        timerFor("slow").fire();
        expect(banes.modify(entity.stats).speed).toBe(85);
        banes.cleanup();
    });

    it("cleanse clears all slow timers without resurrection and preserves other banes/defence", () => {
        const { banes, entity, created, timerFor } = makeBanes();
        // Defence already includes an independent boon; slow removal never rewrites it.
        entity.stats.defence = 25;
        banes.apply({ kind: "poison" });
        const poisonTick = timerFor("poison:tick");
        const poisonExpiry = timerFor("poison");
        banes.apply({ kind: "weaken" });
        const weakenExpiry = timerFor("weaken");
        banes.apply({ kind: "slow" });
        const legacyExpiry = timerFor("slow");
        const source = {};
        banes.applyOwnedSlow(source, selfSlow);
        const ownedExpiry = created.at(-1)!;
        banes.applyOwnedSlow({}, { durationMs: 2000, speed: -70 });
        const strongerExpiry = created.at(-1)!;

        banes.expire("slow");
        banes.expire("slow");
        [legacyExpiry, ownedExpiry, strongerExpiry].forEach((timer) => {
            expect(timer.remove).toHaveBeenCalledTimes(1);
            timer.fire();
        });
        expect(banes.has("slow")).toBe(false);
        expect(mirror().map(({ kind }) => kind)).toEqual(["poison", "weaken"]);
        expect(banes.modify(entity.stats)).toEqual({
            speed: 100,
            attack_power: 30,
            magic_power: 15,
            defence: 25,
        });
        [poisonTick, poisonExpiry, weakenExpiry].forEach((timer) =>
            expect(timer.remove).not.toHaveBeenCalled()
        );
        poisonTick.fire();
        expect(entity.takeDamage).toHaveBeenCalledWith(10, "poison");

        banes.applyOwnedSlow(source, selfSlow);
        ownedExpiry.fire();
        expect(banes.modify(entity.stats).speed).toBe(85);
        expect(banes.has("slow")).toBe(true);
        banes.cleanup();
    });

    it("resolves strongest against current input speed for runtime and published previews", () => {
        const { banes, entity } = makeBanes();
        banes.apply({ kind: "slow", durationMs: 1000, stats: { speed: -30, defence: -2 } });
        banes.applyOwnedSlow({}, { durationMs: 8000, speed: (speed) => -speed * 0.4 });
        const published = currentPlayerBaneModifiers();
        expect(banes.modify(entity.stats).speed).toBe(60);
        expect(mirror()[0].durationMs).toBe(8000);

        entity.stats.speed = 50;
        banes.refreshStats();
        expect(banes.modify(entity.stats)).toMatchObject({ speed: 20, defence: 8 });
        expect(modifyBaneStats(entity.stats, published).speed).toBe(20);
        expect(mirror()[0].durationMs).toBe(1000);
        expect(entity.refreshSpeed).toHaveBeenCalledTimes(3);
        banes.cleanup();
    });

    it("preserves legacy movement refresh behavior without owned sources", () => {
        const { banes, entity } = makeBanes();
        banes.apply({ kind: "slow" });
        banes.apply({ kind: "slow", stats: {} });
        expect(banes.modify(entity.stats).speed).toBe(100);
        expect(entity.refreshSpeed).toHaveBeenCalledTimes(1);
        banes.refreshStats();
        expect(entity.refreshSpeed).toHaveBeenCalledTimes(1);
        banes.cleanup();
    });

    it("refreshes movement when a legacy slow loses speed while an owned source survives", () => {
        const { banes, entity } = makeBanes();
        banes.applyOwnedSlow({}, selfSlow);
        banes.apply({ kind: "slow" });
        banes.apply({ kind: "slow", stats: {} });
        expect(banes.modify(entity.stats).speed).toBe(85);
        expect(entity.refreshSpeed).toHaveBeenCalledTimes(3);
        banes.expire("slow");
        expect(banes.modify(entity.stats).speed).toBe(100);
        expect(entity.refreshSpeed).toHaveBeenCalledTimes(4);
        banes.cleanup();
    });

    it("works on the shared holder path and cleans every owned timer idempotently", () => {
        const { banes: playerBanes, created, entity } = makeBanes();
        const banes = Object.setPrototypeOf(playerBanes, TimedBanes.prototype) as TimedBanes;
        const source = {};
        banes.apply({ kind: "burn" });
        banes.applyOwnedSlow(source, selfSlow);
        banes.applyOwnedSlow({}, { durationMs: 4000, speed: -40 });
        expect(banes.modify(entity.stats).speed).toBe(60);

        banes.cleanup();
        banes.cleanup();
        created.forEach((timer) => expect(timer.remove).toHaveBeenCalledTimes(1));
        created.forEach((timer) => {
            if (!timer.config.repeat) timer.fire();
        });
        expect(banes.timers).toEqual({});
        expect(banes.effects.size).toBe(0);
        expect(banes.has("slow")).toBe(false);
        banes.removeOwnedSlow(source);
        expect(banes.modify(entity.stats)).toBe(entity.stats);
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

describe("recent application removal", () => {
    it("preserves old banes and removes boundary/recent applications and their timers", () => {
        const { banes, time, timerFor } = makeBanes();
        banes.apply({ kind: "poison", durationMs: 20000 });
        const poison = timerFor("poison");
        time.now = 7000;
        banes.apply({ kind: "weaken", durationMs: 20000 });
        const weaken = timerFor("weaken");
        time.now = 9000;
        banes.apply({ kind: "slow", durationMs: 20000 });
        const slow = timerFor("slow");
        banes.removeAppliedSince(7000);
        expect(banes.has("poison")).toBe(true);
        expect(banes.has("weaken")).toBe(false);
        expect(banes.has("slow")).toBe(false);
        expect(poison.remove).not.toHaveBeenCalled();
        expect(weaken.remove).toHaveBeenCalledOnce();
        expect(slow.remove).toHaveBeenCalledOnce();
        expect(mirror().map((entry) => entry.kind)).toEqual(["poison"]);
    });

    it("removes each slow source independently of the hostile slow", () => {
        const { banes, time, created } = makeBanes();
        const old = {};
        banes.applyOwnedSlow(old, { durationMs: 20000, speed: -10 });
        time.now = 7000;
        banes.apply({ kind: "slow", durationMs: 20000 });
        banes.applyOwnedSlow({}, { durationMs: 20000, speed: -50 });
        const recent = created.at(-1)!;
        banes.removeAppliedSince(7000);
        expect(recent.remove).toHaveBeenCalledOnce();
        expect(banes.modify({ speed: 100 }).speed).toBe(90);
        banes.removeOwnedSlow(old);
        expect(banes.has("slow")).toBe(false);
    });

    it("does nothing when no applications are inside the window", () => {
        const { banes, entity } = makeBanes();
        banes.apply({ kind: "poison", durationMs: 20000 });
        entity.refreshSpeed.mockClear();
        banes.removeAppliedSince(5000);
        expect(banes.has("poison")).toBe(true);
        expect(entity.refreshSpeed).not.toHaveBeenCalled();
    });
});
