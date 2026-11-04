const { stats, visualTrigger, baseReady } = vi.hoisted(() => ({
    stats: { magic_power: 0 },
    visualTrigger: vi.fn(),
    baseReady: vi.fn(() => true),
}));
vi.mock("@store", () => ({
    default: { getState: () => ({ game: { stats } }) },
}));
vi.mock("./SecondDawnVfx", () => ({
    default: class {
        cleanup() {}
        trigger(value: number) {
            visualTrigger(value);
        }
    },
}));
import { describe, it, expect, vi } from "vitest";
vi.mock("./Boon", () => ({
    default: class {
        checkReady() {
            return baseReady();
        }
        cleanup() {}
    },
}));
import SecondDawn from "./SecondDawn";

function setup(magicPower = 0) {
    stats.magic_power = magicPower;
    visualTrigger.mockClear();
    baseReady.mockReturnValue(true);
    let intercept: (() => void) | undefined;
    let present = false;
    const release = vi.fn(() => {
        intercept = undefined;
    });
    const timer = { remove: vi.fn() };
    const health = {
        stats: { max: 1000, value: 1 },
        registerLethalInterceptor: (callback: () => void) => {
            intercept = callback;
            return release;
        },
        adjustValue: vi.fn(),
    };
    const boons = {
        timers: {} as Record<string, typeof timer>,
        addEffect: vi.fn(() => {
            present = true;
        }),
        contains: () => present,
        removeEffect: vi.fn(() => {
            present = false;
        }),
        refreshActive: vi.fn(() => {
            expect(present).toBe(false);
        }),
    };
    const delayedCall = vi.fn((_delay: number, _callback: () => void) => timer);
    const enemies: {
        x: number;
        y: number;
        alive: boolean;
        active: boolean;
        hit: ReturnType<typeof vi.fn>;
    }[] = [];
    const banes = { modify: vi.fn((value: { magic_power: number }) => value) };
    const setValue = vi.fn().mockReturnValue({ amount: 50, crit: false });
    const cooldown = { getValue: vi.fn(() => 0) };
    const setCooldown = vi.fn(() => cooldown);
    const monitorSpell = vi.fn();
    const spell = Object.assign(Object.create(SecondDawn.prototype) as SecondDawn, {
        name: "seconddawn",
        spellType: "SecondDawn",
        level: 1,
        player: { health, boons, banes, x: 100, y: 200 },
        setValue,
        setCooldown,
        monitorSpell,
        scene: {
            time: { delayedCall },
            enemies: { getChildren: () => enemies },
            events: { once: vi.fn(), off: vi.fn() },
        },
    });
    spell.applyLevel();
    return {
        spell,
        health,
        boons,
        release,
        timer,
        banes,
        cooldown,
        setCooldown,
        monitorSpell,
        setValue,
        addEnemy: (dx: number, dy = 0, flags = {}) => {
            const enemy = {
                x: 100 + dx,
                y: 200 + dy,
                alive: true,
                active: true,
                hit: vi.fn(),
                ...flags,
            };
            enemies.push(enemy);
            return enemy;
        },
        trigger: () => intercept?.(),
        pendingLethal: () => intercept!,
        expiry: () => delayedCall.mock.calls.at(-1)![1] as () => void,
    };
}

describe("Second Dawn", () => {
    it.each([
        [1, 10, 0.3],
        [2, 13.5, 0.405],
        [3, 18, 0.54],
    ])("scales duration and healing at L%s", (level, duration, heal) => {
        const { spell } = setup();
        spell.level = level as 1 | 2 | 3;
        spell.applyLevel();
        expect(spell.duration).toBeCloseTo(duration);
        expect(spell.healPct).toBeCloseTo(heal);
    });
    it("arms without healing, consumes before refresh, then heals maximum-health share once", () => {
        const { spell, health, boons, release, trigger } = setup();
        spell.effect();
        expect(health.adjustValue).not.toHaveBeenCalled();
        expect(boons.refreshActive).not.toHaveBeenCalled();
        trigger();
        trigger();
        expect(release).toHaveBeenCalledOnce();
        expect(boons.refreshActive).toHaveBeenCalledOnce();
        expect(health.adjustValue).toHaveBeenCalledExactlyOnceWith(300, "heal", false);
    });
    it("replaces protection on recast and releases it on expiry and repeated cleanup", () => {
        const { spell, health, boons, release, timer, trigger } = setup();
        spell.effect();
        spell.effect();
        expect(release).toHaveBeenCalledOnce();
        spell.endEffect();
        spell.cleanup();
        spell.cleanup();
        trigger();
        expect(health.adjustValue).not.toHaveBeenCalled();
        expect(boons.contains()).toBe(false);
        expect(timer.remove).toHaveBeenCalled();
        expect(release).toHaveBeenCalledTimes(2);
    });
});

it("detonates on natural expiry without reducing a living player's current HP to one", () => {
    const { spell, health, boons, expiry } = setup();
    health.stats.value = 700;
    spell.effect();
    expiry()();
    expect(health.stats.value).toBe(700);
    expect(health.adjustValue).toHaveBeenCalledExactlyOnceWith(300, "heal", false);
    expect(boons.refreshActive).toHaveBeenCalledOnce();
});

it.each(["expiry", "lethal"])(
    "detonates once when %s wins a simultaneous expiry/lethal-hit race",
    (first) => {
        const { spell, health, boons, expiry, pendingLethal } = setup();
        spell.effect();
        const timeout = expiry();
        const lethal = pendingLethal();
        if (first === "expiry") {
            timeout();
            lethal();
        } else {
            lethal();
            timeout();
        }
        expect(health.adjustValue).toHaveBeenCalledOnce();
        expect(boons.refreshActive).toHaveBeenCalledOnce();
    }
);

it("ignores stale callbacks after recast or cancellation", () => {
    const { spell, health, boons, expiry, pendingLethal } = setup();
    spell.effect();
    const timeout = expiry();
    const lethal = pendingLethal();
    spell.effect();
    timeout();
    lethal();
    expect(health.adjustValue).not.toHaveBeenCalled();
    expect(boons.contains()).toBe(true);
    const cancelled = expiry();
    spell.cleanup();
    cancelled();
    expect(health.adjustValue).not.toHaveBeenCalled();
});

it.each([
    [1, 0, 300],
    [2, 0, 405],
    [3, 0, 540],
    [1, 100, 350],
    [2, 100, 472.5],
    [3, 100, 630],
] as const)(
    "heals %s at magic power %s without applying the level curve twice",
    (level, mp, expected) => {
        const { spell, health, trigger } = setup(mp);
        spell.level = level;
        spell.applyLevel();
        spell.effect();
        trigger();
        expect(health.adjustValue).toHaveBeenCalledOnce();
        const [amount, type, crit] = health.adjustValue.mock.calls[0];
        expect(amount).toBeCloseTo(expected);
        expect([type, crit]).toEqual(["heal", false]);
        expect(visualTrigger.mock.lastCall![0]).toBeCloseTo(expected / 1000);
    }
);

it("reads current maximum HP and bane-modified magic power at detonation", () => {
    const { spell, health, banes, trigger } = setup();
    spell.effect();
    health.stats.max = 1200;
    stats.magic_power = 200;
    banes.modify.mockReturnValue({ magic_power: 80 });
    trigger();
    expect(health.adjustValue).toHaveBeenCalledExactlyOnceWith(400, "heal", false);
});

it.each(["expiry", "lethal"])(
    "damages only living, active enemies within 60px once on %s",
    (path) => {
        const { spell, addEnemy, trigger, expiry, setValue } = setup(100);
        const centre = addEnemy(0);
        const boundary = addEnemy(36, 48);
        const outside = addEnemy(60.01);
        const dead = addEnemy(10, 0, { alive: false });
        const inactive = addEnemy(10, 0, { active: false });
        spell.effect();
        const timeout = expiry();
        if (path === "expiry") timeout();
        else trigger();
        timeout();
        expect(setValue).toHaveBeenCalledExactlyOnceWith({ base: 20, key: "magic_power" });
        for (const enemy of [centre, boundary])
            expect(enemy.hit).toHaveBeenCalledExactlyOnceWith({
                power: 50,
                type: "magic",
                crit: false,
                source: { kind: "spell", id: "SecondDawn" },
            });
        for (const enemy of [outside, dead, inactive]) expect(enemy.hit).not.toHaveBeenCalled();
    }
);

it("allows normal damage crits without making the heal critical", () => {
    const { spell, health, addEnemy, trigger, setValue } = setup(100);
    setValue.mockReturnValue({ amount: 75, crit: true });
    const enemy = addEnemy(0);
    spell.effect();
    trigger();
    expect(enemy.hit).toHaveBeenCalledWith(expect.objectContaining({ power: 75, crit: true }));
    expect(health.adjustValue).toHaveBeenCalledExactlyOnceWith(350, "heal", false);
});

it("can expire and heal in town without an enemy group", () => {
    const { spell, health, expiry, setValue } = setup(100);
    delete (spell.scene as unknown as { enemies?: unknown }).enemies;
    spell.effect();
    expect(() => expiry()()).not.toThrow();
    expect(health.adjustValue).toHaveBeenCalledExactlyOnceWith(350, "heal", false);
    expect(setValue).not.toHaveBeenCalled();
});

it("still detonates when the status UI timer removes the boon before its own expiry callback", () => {
    const { spell, health, boons, expiry } = setup(100);
    spell.effect();
    boons.removeEffect();
    expiry()();
    expect(health.adjustValue).toHaveBeenCalledExactlyOnceWith(350, "heal", false);
    expect(boons.refreshActive).toHaveBeenCalledOnce();
});

it.each(["lethal", "expiry"])(
    "defers cooldown until %s detonation and starts it only once",
    (path) => {
        const { spell, trigger, expiry, pendingLethal, setCooldown, monitorSpell, cooldown } =
            setup();
        spell.effect();
        expect(setCooldown).not.toHaveBeenCalled();
        expect(spell.cooldownTimer).toBeUndefined();
        expect(spell.checkReady()).toBe(false);
        const timeout = expiry();
        const lethal = pendingLethal();
        if (path === "expiry") timeout();
        else trigger();
        expect(setCooldown).toHaveBeenCalledOnce();
        expect(spell.cooldownTimer).toBe(cooldown);
        expect(monitorSpell).toHaveBeenCalledOnce();
        timeout();
        lethal();
        expect(setCooldown).toHaveBeenCalledOnce();
    }
);

it("defers readiness to normal resource/cooldown checks once protection is gone", () => {
    const { spell, trigger } = setup();
    expect(spell.checkReady()).toBe(true);
    spell.effect();
    expect(spell.checkReady()).toBe(false);
    trigger();
    baseReady.mockReturnValue(false);
    expect(spell.checkReady()).toBe(false);
    baseReady.mockReturnValue(true);
    expect(spell.checkReady()).toBe(true);
});

it("does not start a cooldown for cancelled or replaced protection", () => {
    const { spell, expiry, setCooldown } = setup();
    spell.effect();
    const stale = expiry();
    spell.effect();
    stale();
    spell.cleanup();
    expect(setCooldown).not.toHaveBeenCalled();
});
