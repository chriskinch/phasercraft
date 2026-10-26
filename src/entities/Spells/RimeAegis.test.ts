import { Events } from "phaser";
import { describe, expect, it, vi } from "vitest";
import Enemy from "@entities/Enemy/Enemy";
import Miniboss from "@entities/Enemy/Miniboss";
import Banes from "@entities/UI/Banes";
import type { StatusEffect } from "@entities/UI/StatusEffects";
import type { SpellLevel, SpellOptions } from "@/types/game";
import { scaledSpellValue } from "@/lib/spellValues";
import RimeAegis from "./RimeAegis";

let crit = false;
vi.mock("./Spell", () => ({
    default: class {
        level = 1;
        spellType?: string;
        cooldownTimer?: unknown;
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        setValue(opts: { base: number; key: string }) {
            const scaled = scaledSpellValue(
                opts,
                { magic_power: 100 },
                this.spellType as never,
                this.level as SpellLevel
            );
            return { amount: crit ? scaled * 1.5 : scaled, crit };
        }
        setCooldown() {
            return { cooldown: true };
        }
        monitorSpell = vi.fn();
        cleanup() {}
    },
}));

function clock() {
    let now = 0;
    const timers: { at: number; removed: boolean; remove: () => void; fire: () => void }[] = [];
    return {
        timers,
        time: {
            addEvent: vi.fn(
                (config: {
                    delay: number;
                    callback: (...args: unknown[]) => void;
                    callbackScope?: unknown;
                    args?: unknown[];
                }) => {
                    const timer = {
                        at: now + config.delay,
                        removed: false,
                        remove: vi.fn(() => {
                            timer.removed = true;
                        }),
                        fire: () => config.callback.apply(config.callbackScope, config.args ?? []),
                    };
                    timers.push(timer);
                    return timer;
                }
            ),
        },
        advance(ms: number) {
            now += ms;
            for (const timer of [...timers]) {
                if (!timer.removed && timer.at <= now) {
                    timer.removed = true;
                    timer.fire();
                }
            }
        },
        pending: () => timers.filter((t) => !t.removed).length,
    };
}

// Mirrors Shield: clamps to max, emits "change", and "shield:depleted" at zero.
function fakeShield(max: number, value = 0) {
    const shield = Object.assign(new Events.EventEmitter(), {
        value,
        setValue(next: number) {
            shield.value = Math.min(max, Math.max(0, Math.ceil(next)));
            shield.emit("change");
            if (shield.value <= 0) shield.emit("shield:depleted");
        },
        adjustValue: (adj: number) => shield.setValue(shield.value + adj),
        getValue: () => shield.value,
    });
    return shield;
}

function makeEnemy(Entity: typeof Enemy, gameClock: ReturnType<typeof clock>) {
    const enemy = Object.create(Entity.prototype) as Enemy;
    const banes = Object.create(Banes.prototype) as Banes;
    const children = new Set<StatusEffect>();
    Object.assign(banes, {
        entity: enemy,
        scene: { time: gameClock.time },
        timers: {},
        add: (effect: StatusEffect) => children.add(effect),
        remove: (effect: StatusEffect) => children.delete(effect),
        getChildren: () => [...children],
        contains: (effect: StatusEffect) => children.has(effect),
    });
    Object.assign(enemy, {
        alive: true,
        banes,
        base_stats: { speed: 100, attack_speed: 1.5 },
        stats: { speed: 100, attack_speed: 1.5 },
        body: { setMaxVelocity: vi.fn(), checkCollision: { none: false } },
        monster: { setTint: vi.fn(), clearTint: vi.fn() },
    });
    return enemy;
}

function fixture(level: SpellLevel = 1, shieldMax = 1000, startShield = 0) {
    const gameClock = clock();
    const events = new Events.EventEmitter();
    const glow = {};
    const list = { addGlow: vi.fn(() => glow), remove: vi.fn() };
    const hero = { enableFilters: vi.fn(), filters: { internal: list } };
    const scene = { time: gameClock.time, events };
    const shield = fakeShield(shieldMax, startShield);
    const player = {
        x: 10,
        y: 10,
        shield,
        hero,
    };
    const spell = new RimeAegis({
        player,
        scene,
        spellType: "RimeAegis",
        level,
    } as unknown as SpellOptions);
    const hit = (attacker?: Enemy, damage = 10) => {
        events.emit("player:damaged", { damage, attacker });
        shield.adjustValue(-damage);
    };
    return { spell, shield, player, scene, events, hero, list, glow, gameClock, hit };
}

describe("Rime Aegis", () => {
    it.each([
        [1, 330],
        [2, 446],
        [3, 594],
    ] as const)("L%s absorb is ceil((160 + 1.7 x MP) x P)", (level, absorb) => {
        const { spell, shield } = fixture(level);
        spell.effect();
        expect(shield.value).toBe(absorb);
    });

    it.each([1, 2, 3] as const)("L%s ward lasts the approved fixed 10 s", (level) => {
        const { spell, gameClock, shield } = fixture(level);
        expect(spell.wardDuration).toBe(10);
        spell.effect();
        gameClock.advance(9999);
        expect(shield.value).toBeGreaterThan(0);
        gameClock.advance(1);
        expect(shield.value).toBe(0);
    });

    it("re-reads the ward duration from its aspect curve on a level change", () => {
        const { spell } = fixture(1);
        spell.level = 3;
        spell.applyLevel();
        expect(spell.wardDuration).toBe(10);
    });

    it("multiplies by the crit before rounding up", () => {
        crit = true;
        const { spell, shield } = fixture(2);
        spell.effect();
        crit = false;
        expect(shield.value).toBe(669); // ceil(445.5 x 1.5)
    });

    it("adds its own pool on top of a shield already up, within the health-based cap", () => {
        const carried = fixture(1, 1000, 200);
        carried.spell.effect();
        expect(carried.shield.value).toBe(530);
        const capped = fixture(3, 500, 200);
        capped.spell.effect();
        expect(capped.shield.value).toBe(500);
        // Only the 300 the cap let in belongs to Rime: spent first, then the ward ends.
        capped.hit(undefined, 299);
        expect(capped.spell.cooldownTimer).toBeUndefined();
        capped.hit(undefined, 1);
        expect(capped.shield.value).toBe(200);
        expect(capped.spell.cooldownTimer).toEqual({ cooldown: true });
    });

    it("on expiry removes only its own remaining portion and leaves other shields", () => {
        const { spell, shield, gameClock, hit } = fixture(1, 1000, 200);
        spell.effect();
        hit(undefined, 100); // spent from Rime's 330 first
        gameClock.advance(9999);
        expect(shield.value).toBe(430);
        expect(spell.cooldownTimer).toBeUndefined();
        gameClock.advance(1);
        expect(shield.value).toBe(200);
        expect(shield.listenerCount("shield:depleted")).toBe(0);
        expect(spell.cooldownTimer).toEqual({ cooldown: true });
        expect(spell.monitorSpell).toHaveBeenCalledTimes(1);
    });

    it("never touches a shield cast after it: later pools keep their own amount", () => {
        const { spell, shield, gameClock } = fixture(1);
        spell.effect();
        shield.adjustValue(100); // e.g. Barrier cast during the ward
        gameClock.advance(10000);
        expect(shield.value).toBe(100);
    });

    it("ends when its portion is spent even if another shield remains", () => {
        const { spell, shield, gameClock, hit } = fixture(1, 1000, 200);
        spell.effect();
        hit(undefined, 330);
        expect(shield.value).toBe(200);
        expect(spell.cooldownTimer).toEqual({ cooldown: true });
        expect(gameClock.pending()).toBe(0);
        gameClock.advance(20000);
        expect(spell.monitorSpell).toHaveBeenCalledTimes(1);
    });

    it("ends on full depletion, cancels the expiry and starts the cooldown once", () => {
        const { spell, shield, gameClock, hit } = fixture(1);
        spell.effect();
        hit(undefined, 330);
        expect(shield.value).toBe(0);
        expect(spell.cooldownTimer).toEqual({ cooldown: true });
        expect(gameClock.pending()).toBe(0);
        gameClock.advance(20000);
        expect(spell.monitorSpell).toHaveBeenCalledTimes(1);
    });

    it("draws a thick blue outline on the hero while up and removes it when the ward ends", () => {
        const { spell, hero, list, glow, gameClock } = fixture();
        spell.effect();
        expect(hero.enableFilters).toHaveBeenCalled();
        expect(list.addGlow).toHaveBeenCalledWith(0x2f7bff, 10, 0, 1, false, 10, 4);
        gameClock.advance(10000);
        expect(list.remove).toHaveBeenCalledWith(glow);
    });

    describe.each([
        [1, 0.3],
        [2, 0.345],
        [3, 0.39],
    ] as const)("L%s slow", (level, slow) => {
        it("slows an attacker by the level's strength for 4 s", () => {
            const { spell, gameClock, hit } = fixture(level);
            const enemy = makeEnemy(Enemy, gameClock);
            spell.effect();
            hit(enemy);
            expect(enemy.stats.speed).toBeCloseTo(100 * (1 - slow));
            expect(enemy.banes.hasSlow()).toBe(true);
            gameClock.advance(3999);
            expect(enemy.banes.hasSlow()).toBe(true);
            gameClock.advance(2);
            expect(enemy.banes.hasSlow()).toBe(false);
            expect(enemy.stats.speed).toBe(100);
            expect(enemy.monster.clearTint).toHaveBeenCalled();
        });
    });

    it("halves the attacker's attack speed (interval x2) for the same 4 s, not stacking", () => {
        const { spell, gameClock, hit } = fixture(3);
        const enemy = makeEnemy(Enemy, gameClock);
        spell.effect();
        hit(enemy);
        expect(enemy.stats.attack_speed).toBe(3);
        gameClock.advance(2000);
        hit(enemy); // refreshes, never compounds
        expect(enemy.stats.attack_speed).toBe(3);
        gameClock.advance(3999);
        expect(enemy.stats.attack_speed).toBe(3);
        gameClock.advance(2);
        expect(enemy.stats.attack_speed).toBe(1.5);
    });

    it("halves the slow's duration on bosses", () => {
        const { spell, gameClock, hit } = fixture();
        const boss = makeEnemy(Miniboss, gameClock);
        spell.effect();
        hit(boss);
        gameClock.advance(1999);
        expect(boss.banes.hasSlow()).toBe(true);
        gameClock.advance(2);
        expect(boss.banes.hasSlow()).toBe(false);
    });

    it("slows on the hit that depletes the shield, but not afterwards", () => {
        const { spell, gameClock, hit } = fixture();
        const last = makeEnemy(Enemy, gameClock);
        const late = makeEnemy(Enemy, gameClock);
        spell.effect();
        hit(last, 999);
        expect(last.banes.hasSlow()).toBe(true);
        hit(late);
        expect(late.banes.hasSlow()).toBe(false);
    });

    it("does not slow when damage has no attacker (DoT) or the attacker is dead", () => {
        const { spell, gameClock, hit, shield } = fixture();
        const dead = makeEnemy(Enemy, gameClock);
        dead.alive = false;
        spell.effect();
        hit(undefined);
        hit(dead);
        expect(dead.banes.hasSlow()).toBe(false);
        expect(shield.value).toBe(310);
    });

    it("does not slow before the ward is cast", () => {
        const { gameClock, hit } = fixture();
        const enemy = makeEnemy(Enemy, gameClock);
        hit(enemy);
        expect(enemy.banes.hasSlow()).toBe(false);
    });

    it("keeps the slow running after the ward ends", () => {
        const { spell, shield, gameClock, hit } = fixture();
        const enemy = makeEnemy(Enemy, gameClock);
        spell.effect();
        gameClock.advance(9000);
        hit(enemy);
        gameClock.advance(1000); // ward expires
        expect(shield.value).toBe(0);
        expect(enemy.banes.hasSlow()).toBe(true);
        gameClock.advance(3000);
        expect(enemy.banes.hasSlow()).toBe(false);
    });

    it("clears the chill tint when the slow is consumed early", () => {
        const { spell, gameClock, hit } = fixture();
        const enemy = makeEnemy(Enemy, gameClock);
        spell.effect();
        hit(enemy);
        enemy.banes.consumeSlows();
        expect(enemy.banes.hasSlow()).toBe(false);
        expect(enemy.monster.clearTint).toHaveBeenCalled();
    });

    describe("cleanup", () => {
        it("releases listeners, timers and the outline, and is idempotent", () => {
            const { spell, shield, events, list, gameClock, hit } = fixture();
            const enemy = makeEnemy(Enemy, gameClock);
            spell.effect();
            hit(enemy);
            expect(events.listenerCount("player:damaged")).toBe(1);
            expect(shield.listenerCount("change")).toBe(1);
            spell.cleanup();
            spell.cleanup();
            expect(events.listenerCount("player:damaged")).toBe(0);
            expect(shield.listenerCount("change")).toBe(0);
            expect(list.remove).toHaveBeenCalledTimes(1);
            expect(gameClock.pending()).toBe(1); // only the bane's own expiry
            gameClock.advance(20000);
            expect(spell.cooldownTimer).toBeUndefined();
        });

        it("a recast never stacks listeners or expiry timers", () => {
            const { spell, shield, events, list, gameClock } = fixture();
            spell.effect();
            spell.effect();
            expect(events.listenerCount("player:damaged")).toBe(1);
            expect(shield.listenerCount("change")).toBe(1);
            expect(list.remove).toHaveBeenCalledTimes(1);
            expect(gameClock.pending()).toBe(1);
        });
    });
});
