import { describe, expect, it, vi } from "vitest";
import Eruption from "./Eruption";
import { SPELL_VALUES } from "@/lib/spellValues";
import type Enemy from "@entities/Enemy/Enemy";
import type { SpellOptions } from "@/types/game";

// Magic power 100: base damage = 60 + 60 + 10 = 130 at L1.
vi.mock("@store", () => ({
    default: { getState: () => ({ game: { stats: { magic_power: 100 } } }), dispatch: vi.fn() },
}));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn() }));
vi.mock("./Spell", () => ({
    default: class {
        level = 1;
        spellType = "Eruption";
        scene!: unknown;
        player!: { isCritical(): boolean; banes: { modify(s: unknown): unknown } };
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        setValue(opts: { base: number }) {
            const crit = this.player.isCritical();
            const base = opts.base + opts.base + 10; // magic_power 100: base + base*1 + 10
            return { crit, amount: crit ? base * 1.5 : base };
        }
        cleanup() {}
    },
}));

interface Timer {
    delay: number;
    remove: ReturnType<typeof vi.fn>;
    fire(): void;
}

function setup(crit = false) {
    const timers: Timer[] = [];
    const graphics: {
        destroy: ReturnType<typeof vi.fn>;
        scaleY: number;
    }[] = [];
    const tweens: { remove: ReturnType<typeof vi.fn>; config: Record<string, unknown> }[] = [];
    const makeGraphics = () => {
        const g = {
            scaleY: 1,
            destroy: vi.fn(),
            setDepth: vi.fn(() => g),
            lineStyle: vi.fn(),
            strokeCircle: vi.fn(),
            fillStyle: vi.fn(),
            fillCircle: vi.fn(),
            fillEllipse: vi.fn(),
            fillTriangle: vi.fn(),
        };
        graphics.push(g);
        return g;
    };
    const enemies: Enemy[] = [];
    const scene = {
        time: {
            delayedCall: vi.fn((delay: number, callback: () => void) => {
                const timer: Timer = { delay, remove: vi.fn(), fire: callback };
                timers.push(timer);
                return timer;
            }),
        },
        events: { on: vi.fn(), off: vi.fn() },
        add: { graphics: vi.fn(makeGraphics) },
        tweens: {
            add: vi.fn((config: Record<string, unknown>) => {
                const tween = { remove: vi.fn(), config };
                tweens.push(tween);
                return tween;
            }),
        },
        enemies: { getChildren: () => enemies },
    };
    const player = { isCritical: () => crit, banes: { modify: (s: unknown) => s } };
    const spell = new Eruption({ scene, player, spellType: "Eruption" } as unknown as SpellOptions);

    let id = 0;
    const addEnemy = (x: number, y = 0, extra: Partial<Record<string, unknown>> = {}) => {
        const enemy = {
            id: id++,
            x,
            y,
            alive: true,
            active: true,
            hit: vi.fn(),
            banes: { applyDot: vi.fn() },
            isRooted: () => false,
            isStunned: () => false,
            isFrozen: () => false,
            ...extra,
        } as unknown as Enemy;
        enemies.push(enemy);
        return enemy;
    };
    return { spell, scene, timers, graphics, tweens, addEnemy };
}

const at = (x: number, y: number) => ({ x, y });
const hitOf = (enemy: Enemy) => (enemy.hit as ReturnType<typeof vi.fn>).mock.calls;

describe("Eruption telegraph", () => {
    it("is a 1.5 s scene.time delay that deals nothing until it lands", () => {
        const { spell, scene, timers, addEnemy } = setup();
        const enemy = addEnemy(10);
        spell.effect(at(0, 0));
        expect(scene.time.delayedCall).toHaveBeenCalledTimes(1);
        expect(timers[0]!.delay).toBe(1500);
        expect(hitOf(enemy)).toHaveLength(0);
        timers[0]!.fire();
        expect(hitOf(enemy)).toHaveLength(1);
    });

    it("draws a squashed warning ring at the point and ignores targets without a position", () => {
        const { spell, graphics, timers } = setup();
        spell.effect(undefined);
        expect(graphics).toHaveLength(0);
        spell.effect(at(40, 60));
        expect(graphics).toHaveLength(1);
        expect(graphics[0]!.scaleY).toBe(0.5);
        expect(timers).toHaveLength(1);
    });

    it("swaps the ring for the burst when it lands", () => {
        const { spell, graphics, timers } = setup();
        spell.effect(at(0, 0));
        timers[0]!.fire();
        expect(graphics[0]!.destroy).toHaveBeenCalled();
        expect(spell.pending).toHaveLength(0);
        expect(graphics).toHaveLength(2);
    });
});

describe("Eruption damage", () => {
    it("hits every living enemy in the radius once, checked when it lands (they can walk out)", () => {
        const { spell, timers, addEnemy } = setup();
        const inside = addEnemy(80);
        const walksOut = addEnemy(50);
        const outside = addEnemy(81);
        const dead = addEnemy(1, 0, { alive: false });
        spell.effect(at(0, 0));
        walksOut.x = 200;
        timers[0]!.fire();
        expect(hitOf(inside)).toHaveLength(1);
        for (const enemy of [walksOut, outside, dead]) expect(hitOf(enemy)).toHaveLength(0);
        expect(hitOf(inside)[0]![0]).toEqual({
            power: 130,
            type: "magic",
            crit: false,
            source: { kind: "spell", id: "Eruption" },
        });
    });

    it("uses the 80 px radius from the approved package", () => {
        expect(SPELL_VALUES.Eruption.radius).toBe(80);
        expect(SPELL_VALUES.Eruption.telegraph).toBe(1.5);
        expect(SPELL_VALUES.Eruption.controlledMultiplier).toBe(1.25);
    });

    it("applies the existing crit rule through setValue", () => {
        const { spell, timers, addEnemy } = setup(true);
        const enemy = addEnemy(0);
        spell.effect(at(0, 0));
        timers[0]!.fire();
        expect(hitOf(enemy)[0]![0]).toEqual({
            power: 195,
            type: "magic",
            crit: true,
            source: { kind: "spell", id: "Eruption" },
        });
    });

    it("is full damage up to 5 targets and shares five-target-equivalent above that", () => {
        const five = setup();
        const fiveEnemies = [0, 1, 2, 3, 4].map((x) => five.addEnemy(x));
        five.spell.effect(at(0, 0));
        five.timers[0]!.fire();
        fiveEnemies.forEach((e) => expect(hitOf(e)[0]![0].power).toBe(130));

        const ten = setup();
        const tenEnemies = Array.from({ length: 10 }, (_, i) => ten.addEnemy(i));
        ten.spell.effect(at(0, 0));
        ten.timers[0]!.fire();
        tenEnemies.forEach((e) => expect(hitOf(e)[0]![0].power).toBe(65));
    });

    it("counts only enemies in range toward the cap", () => {
        const { spell, timers, addEnemy } = setup();
        const near = addEnemy(0);
        for (let i = 0; i < 8; i++) addEnemy(500 + i);
        spell.effect(at(0, 0));
        timers[0]!.fire();
        expect(hitOf(near)[0]![0].power).toBe(130);
    });
});

describe("Eruption control reaction", () => {
    it.each([
        ["rooted", { isRooted: () => true }],
        ["stunned", { isStunned: () => true }],
        ["frozen", { isFrozen: () => true }],
    ])("deals +25%% to a %s enemy", (_state, extra) => {
        const { spell, timers, addEnemy } = setup();
        const controlled = addEnemy(0, 0, extra);
        const free = addEnemy(1);
        spell.effect(at(0, 0));
        timers[0]!.fire();
        expect(hitOf(controlled)[0]![0].power).toBe(162.5);
        expect(hitOf(free)[0]![0].power).toBe(130);
    });

    it("applies the bonus once when an enemy is in several control states", () => {
        const { spell, timers, addEnemy } = setup();
        const enemy = addEnemy(0, 0, {
            isRooted: () => true,
            isStunned: () => true,
            isFrozen: () => true,
        });
        spell.effect(at(0, 0));
        timers[0]!.fire();
        expect(hitOf(enemy)[0]![0].power).toBe(162.5);
    });

    it("stacks the bonus on top of the pack cap", () => {
        const { spell, timers, addEnemy } = setup();
        const controlled = addEnemy(0, 0, { isRooted: () => true });
        for (let i = 1; i < 10; i++) addEnemy(i);
        spell.effect(at(0, 0));
        timers[0]!.fire();
        expect(hitOf(controlled)[0]![0].power).toBe(81.25);
    });
});

describe("Eruption lifecycle", () => {
    it("cleanup releases a pending telegraph (timer, pulse tween, ring) so nothing lands", () => {
        const { spell, timers, graphics, tweens, addEnemy } = setup();
        const enemy = addEnemy(0);
        spell.effect(at(0, 0));
        spell.cleanup();
        expect(timers[0]!.remove).toHaveBeenCalled();
        expect(tweens[0]!.remove).toHaveBeenCalled();
        expect(graphics[0]!.destroy).toHaveBeenCalled();
        expect(spell.pending).toHaveLength(0);
        expect(hitOf(enemy)).toHaveLength(0);
    });

    it("cleanup releases a burst still fading and is idempotent", () => {
        const { spell, timers, graphics, tweens } = setup();
        spell.effect(at(0, 0));
        timers[0]!.fire();
        const burst = graphics[1];
        const burstTween = tweens[1];
        spell.cleanup();
        spell.cleanup();
        expect(burst!.destroy).toHaveBeenCalledTimes(1);
        expect(burstTween!.remove).toHaveBeenCalledTimes(1);
        expect(spell.burstVfx).toHaveLength(0);
    });

    it("destroys the burst when its fade completes", () => {
        const { spell, timers, graphics, tweens } = setup();
        spell.effect(at(0, 0));
        timers[0]!.fire();
        (tweens[1]!.config.onComplete as () => void)();
        expect(graphics[1]!.destroy).toHaveBeenCalled();
        expect(spell.burstVfx).toHaveLength(0);
    });
});

describe("Eruption burn", () => {
    it("burns every surviving target in range only when the burst lands", () => {
        const { spell, timers, addEnemy } = setup();
        const hit = addEnemy(80);
        const outside = addEnemy(81);
        const inactive = addEnemy(10, 0, { active: false });
        const dead = addEnemy(5, 0, { alive: false });
        spell.effect(at(0, 0));
        expect(hit.banes.applyDot).not.toHaveBeenCalled();
        timers[0]!.fire();
        expect(hit.banes.applyDot).toHaveBeenCalledExactlyOnceWith({
            kind: "burn",
            source: "player",
            damage: 5,
            durationMs: 2000,
        });
        for (const e of [outside, inactive, dead]) expect(e.banes.applyDot).not.toHaveBeenCalled();
    });

    it("does not burn a target killed by the direct hit", () => {
        const { spell, timers, addEnemy } = setup();
        const enemy = addEnemy(0);
        (enemy.hit as ReturnType<typeof vi.fn>).mockImplementation(() => {
            enemy.alive = false;
        });
        spell.effect(at(0, 0));
        timers[0]!.fire();
        expect(enemy.banes.applyDot).not.toHaveBeenCalled();
    });

    it("keeps burn separate from critical hits, the pack cap and control bonus", () => {
        const { spell, timers, addEnemy } = setup(true);
        const enemies = Array.from({ length: 10 }, (_, i) =>
            addEnemy(i, 0, { isRooted: () => true })
        );
        spell.effect(at(0, 0));
        timers[0]!.fire();
        for (const e of enemies) {
            expect(hitOf(e)[0]![0].power).toBe(121.875); // 130 × 1.5 crit × 0.5 cap × 1.25 control
            expect(e.banes.applyDot).toHaveBeenCalledWith({
                kind: "burn",
                source: "player",
                damage: 5,
                durationMs: 2000,
            });
        }
    });

    it("scales burn damage with level, keeping duration fixed", () => {
        const { spell, timers, addEnemy } = setup();
        const enemy = addEnemy(0);
        spell.level = 3;
        spell.applyLevel();
        spell.applyLevel();
        spell.effect(at(0, 0));
        timers[0]!.fire();
        expect(enemy.banes.applyDot).toHaveBeenCalledWith({
            kind: "burn",
            source: "player",
            damage: 9,
            durationMs: 2000,
        });
    });

    it("replaces a stronger player burn and exposes its remaining damage for quenching", async () => {
        const { default: Banes } = await import("@entities/UI/Banes");
        const { spell, scene, timers, addEnemy } = setup();
        const enemy = addEnemy(0);
        Object.assign(scene.events, { emit: vi.fn() });
        const dotTimers: {
            delay: number;
            loop?: boolean;
            callback: () => void;
            removed: boolean;
            remove(): void;
            getRemaining(): number;
        }[] = [];
        Object.assign(scene.time, {
            addEvent: (config: { delay: number; loop?: boolean; callback: () => void }) => {
                const timer = {
                    ...config,
                    removed: false,
                    remove() {
                        this.removed = true;
                    },
                    getRemaining() {
                        return this.delay;
                    },
                };
                dotTimers.push(timer);
                return timer;
            },
        });
        const { default: Effects } = await import("@entities/Effects/Effects");
        const { default: Enemy } = await import("@entities/Enemy/Enemy");
        const banes = new Banes({} as never, enemy);
        const effects = new Effects(scene.time as never, () => {}, {
            onTick: (effect, damage) => Enemy.prototype.dotTick.call(enemy, effect, damage),
        });
        Object.assign(enemy, {
            banes,
            effects,
            scene_events: scene.events,
            health: { getValue: () => 1000 },
        });
        banes.applyDot({ kind: "burn", source: "player", damage: 20, durationMs: 5000 });
        expect(banes.remainingDotDamage("burn")).toBe(200);
        spell.effect(at(0, 0));
        timers[0]!.fire();
        expect(banes.dots()).toEqual([
            expect.objectContaining({
                kind: "burn",
                damagePerTick: 5,
                intervalMs: 500,
                remainingMs: 2000,
                remainingDamage: 20,
            }),
        ]);
        const tick = dotTimers.find((t) => t.loop)!;
        tick.callback();
        expect(hitOf(enemy).at(-1)?.[0]).toMatchObject({ power: 5, type: "burn" });
        banes.clearDots("burn");
        expect(banes.remainingDotDamage("burn")).toBe(0);
        expect(tick.removed).toBe(true);
    });
});
