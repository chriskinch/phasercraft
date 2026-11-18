import { describe, expect, it, vi } from "vitest";
import Enemy from "@entities/Enemy/Enemy";
import Miniboss from "@entities/Enemy/Miniboss";
import AscensionBoss from "@entities/Enemy/boss/AscensionBoss";
import Banes from "@entities/UI/Banes";
import type { StatusEffect } from "@entities/UI/StatusEffects";
import type { SpellOptions } from "@/types/game";
import { SPELL_VALUES } from "@/lib/spellValues";
import Frostbolt from "./Frostbolt";
import BattleStomp from "./BattleStomp";
import Charge from "./Charge";
import SnareTrap from "./SnareTrap";
import SiphonSoul from "./SiphonSoul";
import Enfeeble from "./Enfeeble";
import Verdict from "./Verdict";
import { hittable } from "@entities/Enemy/hittable.testutil";

// Keep real spell constructors/metadata and Banes application; replace only
// the Sprite/scene UI seam. The clock executes expiry at exact game times.
vi.mock("./Spell", () => ({
    default: class {
        level = 1;
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        setValue() {
            return { amount: 20, crit: false };
        }
        cleanup() {}
    },
}));

function clock() {
    let now = 0;
    const timers: { at: number; removed: boolean; remove: () => void; fire: () => void }[] = [];
    function delayedCall(
        delay: number,
        callback: (...args: unknown[]) => void,
        args: unknown[] = [],
        scope?: unknown
    ) {
        const timer = {
            at: now + delay,
            removed: false,
            remove: vi.fn(() => {
                timer.removed = true;
            }),
            fire: () => callback.apply(scope, args),
        };
        timers.push(timer);
        return timer;
    }
    return {
        timers,
        time: {
            delayedCall: vi.fn(delayedCall),
            addEvent: vi.fn(
                (config: {
                    delay: number;
                    callback: (...args: unknown[]) => void;
                    args?: unknown[];
                    callbackScope?: unknown;
                }) => delayedCall(config.delay, config.callback, config.args, config.callbackScope)
            ),
        },
        advance(ms: number) {
            now += ms;
            for (const timer of timers) {
                if (!timer.removed && timer.at <= now) {
                    timer.removed = true;
                    timer.fire();
                }
            }
        },
    };
}

function fixture(Entity: typeof Enemy) {
    const gameClock = clock();
    const enemy = Object.create(Entity.prototype) as Enemy;
    const banes = Object.create(Banes.prototype) as Banes;
    const children = new Set<StatusEffect>();
    Object.assign(banes, {
        entity: enemy,
        applyDot: vi.fn(),
        scene: { time: gameClock.time },
        timers: {},
        add: (effect: StatusEffect) => children.add(effect),
        remove: (effect: StatusEffect) => children.delete(effect),
        getChildren: () => [...children],
        contains: (effect: StatusEffect) => children.has(effect),
    });
    Object.assign(enemy, {
        banes,
        base_stats: { speed: 100, damage: 100 },
        stats: { speed: 100, damage: 100 },
        body: { setMaxVelocity: vi.fn(), checkCollision: { none: false } },
        monster: {
            anims: { pause: vi.fn(), resume: vi.fn() },
            setTint: vi.fn(),
            clearTint: vi.fn(),
        },
        ...hittable(),
    });
    const player = {
        banes: { modify: () => ({ attack_power: 0 }) },
        body: { setMaxVelocity: vi.fn() },
        idle: vi.fn(),
        stats: { magic_power: 60 },
        centre: () => ({ x: 0, y: 0 }),
    };
    const scene = { time: gameClock.time, events: { emit: vi.fn() } };
    const config = (spellType: string) => ({ player, scene, spellType }) as unknown as SpellOptions;
    return { enemy, banes, gameClock, config, player, scene };
}

const entities = [
    ["normal", Enemy, 1],
    ["miniboss", Miniboss, 0.5],
    ["trial boss", AscensionBoss, 0.5],
] as const;

describe.each(entities)("%s CC duration", (_name, Entity, mult) => {
    it.each([BattleStomp, Charge, Verdict])(
        "expires real stun metadata at the resisted duration",
        (SpellClass) => {
            const { banes, gameClock, config } = fixture(Entity);
            const spell = new SpellClass(config(SpellClass.name));
            banes.addEffect(spell);
            expect(banes.stunned).toBe(true);
            gameClock.advance(spell.duration * mult * 1000 - 1);
            expect(banes.stunned).toBe(true);
            gameClock.advance(1);
            expect(banes.stunned).toBe(false);
        }
    );

    it("shortens Frostbolt's slow and tint together, retaining full strength", () => {
        const { enemy, banes, gameClock, config } = fixture(Entity);
        const spell = new Frostbolt(config("Frostbolt"));
        spell.target = enemy;
        spell.effect(enemy);
        const duration = spell.duration;
        expect(enemy.stats.speed).toBe(50);
        gameClock.advance(duration * mult * 1000 - 1);
        expect(enemy.stats.speed).toBe(50);
        gameClock.advance(1);
        expect(enemy.stats.speed).toBe(100);
        expect(banes.contains(spell)).toBe(false);
        gameClock.advance(1);
        expect(enemy.monster.clearTint).toHaveBeenCalledOnce();
        expect(spell.duration).toBe(duration);
    });

    it("shortens SnareTrap's root without changing damage or collision behavior", () => {
        const { enemy, gameClock, config } = fixture(Entity);
        const spell = new SnareTrap(config("SnareTrap"));
        spell.triggerTrap(enemy);
        expect(enemy.body.checkCollision.none).toBe(true);
        expect(enemy.health.adjustValue).toHaveBeenCalledWith(-spell.trapDamage, "bleed", false);
        gameClock.advance(spell.duration * mult * 1000 - 1);
        expect(enemy.body.checkCollision.none).toBe(true);
        gameClock.advance(1);
        expect(enemy.body.setMaxVelocity).toHaveBeenLastCalledWith(10000, 10000);
        expect(enemy.body.checkCollision.none).toBe(false);
    });

    it("expires only Siphon's enemy root while leaving channel and drain active", () => {
        const { enemy, gameClock, config, player, scene } = fixture(Entity);
        const spell = new SiphonSoul(config("SiphonSoul"));
        spell.emitter = { stop: vi.fn() } as unknown as SiphonSoul["emitter"];
        spell.effect(enemy);
        gameClock.advance(spell.duration * mult * 1000 - 1);
        expect(enemy.body.checkCollision.none).toBe(true);
        gameClock.advance(1);
        expect(enemy.body.checkCollision.none).toBe(false);
        expect(enemy.monster.anims.resume).toHaveBeenCalledOnce();
        expect(player.body.setMaxVelocity).toHaveBeenCalledExactlyOnceWith(0, 0);
        expect(spell.emitter!.stop).not.toHaveBeenCalled();
        expect(scene.events.emit).not.toHaveBeenCalled();
        expect(spell.duration).toBe(SPELL_VALUES.SiphonSoul.duration);
    });

    it("retains non-CC Enfeeble duration and strength", () => {
        const { enemy, banes, gameClock, config } = fixture(Entity);
        const spell = new Enfeeble(config("Enfeeble"));
        banes.addEffect(spell);
        expect(enemy.stats.damage).toBe(10);
        expect(banes.hasKind("weaken")).toBe(true);
        gameClock.advance(spell.duration * 1000 - 1);
        expect(enemy.stats.damage).toBe(10);
        gameClock.advance(1);
        expect(enemy.stats.damage).toBe(100);
        expect(banes.hasKind("weaken")).toBe(false);
    });
});

it("refreshes a boss bane from its base duration and cleans up pending expiry", () => {
    const { enemy, banes, gameClock, config } = fixture(Miniboss);
    const spell = new Frostbolt(config("Frostbolt"));
    banes.addEffect(spell);
    const first = gameClock.timers[0];
    gameClock.advance(1000);
    banes.addEffect(spell);
    expect(first!.remove).toHaveBeenCalledOnce();
    gameClock.advance(spell.duration * 500 - 1);
    expect(enemy.stats.speed).toBe(50);
    banes.cleanup();
    banes.cleanup();
    expect(gameClock.timers[1]!.remove).toHaveBeenCalledOnce();
    gameClock.advance(1);
    expect(enemy.stats.speed).toBe(50);
    expect(spell.duration).toBe(SPELL_VALUES.Frostbolt.duration);
});

it.each(["slow", "root", "stun", "frozen"] as const)(
    "resists future tagged %s effects centrally",
    (cc) => {
        const { banes, gameClock } = fixture(AscensionBoss);
        const effect = { name: "future-effect", cc, duration: 8, value: {} } as StatusEffect;
        banes.addEffect(effect);
        gameClock.advance(3999);
        expect(banes.contains(effect)).toBe(true);
        gameClock.advance(1);
        expect(banes.contains(effect)).toBe(false);
    }
);

it("does not mutate a shared stun duration when applied to a mixed pack", () => {
    const normal = fixture(Enemy);
    const boss = fixture(Miniboss);
    const spell = new BattleStomp(normal.config("BattleStomp"));
    boss.banes.addEffect(spell);
    normal.banes.addEffect(spell);
    boss.gameClock.advance(spell.duration * 500);
    normal.gameClock.advance(spell.duration * 500);
    expect(boss.banes.stunned).toBe(false);
    expect(normal.banes.stunned).toBe(true);
});

it.each(["interrupt", "cleanup"] as const)("cancels Siphon's root timer on %s", (action) => {
    const { enemy, gameClock, config } = fixture(Miniboss);
    const spell = new SiphonSoul(config("SiphonSoul"));
    spell.durationAnimationTimer = {
        remove: vi.fn(),
    } as unknown as SiphonSoul["durationAnimationTimer"];
    spell.setCooldown = vi.fn();
    spell.effect(enemy);
    const timer = gameClock.timers[0];
    if (action === "interrupt") spell.interruptChannel();
    else spell.cleanup();
    spell.cleanup();
    expect(timer!.remove).toHaveBeenCalledOnce();
    expect(enemy.body.checkCollision.none).toBe(false);
    expect(enemy.monster.anims.resume).toHaveBeenCalledOnce();
    gameClock.advance(5000);
    expect(enemy.monster.anims.resume).toHaveBeenCalledOnce();
});

it("keeps an enemy Snare Trap still holds rooted when Siphon's root ends (#698)", () => {
    const { enemy, gameClock, config } = fixture(Miniboss);
    const siphon = new SiphonSoul(config("SiphonSoul"));
    const snare = new SnareTrap(config("SnareTrap"));
    siphon.effect(enemy);
    gameClock.advance(1000);
    snare.triggerTrap(enemy);
    // Snare's own (resisted) 3 s ends at 4 s; Siphon's resisted 2.5 s at 2.5 s.
    gameClock.advance(1500);
    expect(enemy.isRooted()).toBe(true);
    expect(enemy.monster.anims.resume).not.toHaveBeenCalled();
    gameClock.advance(1500);
    expect(enemy.isRooted()).toBe(false);
    expect(enemy.body.checkCollision.none).toBe(false);
    expect(enemy.monster.anims.resume).toHaveBeenCalledOnce();
});

it("can expire Siphon's root after the target was destroyed", () => {
    const { enemy, gameClock, config } = fixture(Miniboss);
    const spell = new SiphonSoul(config("SiphonSoul"));
    spell.effect(enemy);
    Object.assign(enemy, { body: undefined });
    expect(() => gameClock.advance(spell.duration * 500)).not.toThrow();
});
