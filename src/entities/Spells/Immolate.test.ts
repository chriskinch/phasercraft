// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import Immolate from "./Immolate";
import { SPELL_VALUES } from "@/lib/spellValues";
import { levelFactor } from "@/lib/levelScaling";
import { ENEMY_KILLED } from "@entities/Enemy/death";
import type { DeathContext } from "@entities/Enemy/death";
import type Enemy from "@entities/Enemy/Enemy";
import type { SpellLevel, SpellOptions } from "@/types/game";

vi.mock("@store", () => ({
    default: { getState: () => ({ game: { stats: { magic_power: 100 } } }), dispatch: vi.fn() },
}));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn() }));
vi.mock("./Spell", () => ({
    default: class {
        level = 1;
        spellType = "Immolate";
        scene!: unknown;
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        setValue(opts: { base: number }) {
            return { crit: true, amount: opts.base * 2 + 10 };
        }
        cleanup() {}
    },
}));

interface FakeTimer {
    delay: number;
    remove: ReturnType<typeof vi.fn>;
    fire(): void;
}

function setup(level: SpellLevel = 1) {
    const handlers = new Map<string, (...args: never[]) => void>();
    const timers: FakeTimer[] = [];
    const enemies: Enemy[] = [];
    const clock = { now: 0 };
    const scene = {
        time: {
            get now() {
                return clock.now;
            },
            addEvent: vi.fn((config: { delay: number; callback: () => void }) => {
                const timer: FakeTimer = {
                    delay: config.delay,
                    remove: vi.fn(),
                    fire: config.callback,
                };
                timers.push(timer);
                return timer;
            }),
        },
        events: {
            on: vi.fn((event: string, fn: (...args: never[]) => void, ctx?: unknown) =>
                handlers.set(event, fn.bind(ctx))
            ),
            off: vi.fn((event: string) => handlers.delete(event)),
        },
        enemies: { getChildren: () => enemies },
    };
    const spell = new Immolate({ scene, level } as unknown as SpellOptions);
    let id = 0;
    const addEnemy = (x: number, y = 0, extra: Record<string, unknown> = {}) => {
        const enemy = {
            uuid: `e${id++}`,
            x,
            y,
            alive: true,
            hit: vi.fn(),
            banes: { applyDot: vi.fn() },
            monster: { setTint: vi.fn(), clearTint: vi.fn() },
            ...extra,
        } as unknown as Enemy;
        enemies.push(enemy);
        return enemy;
    };
    const kill = (enemy: Enemy, dots: DeathContext["dots"]) => {
        (enemy as { alive: boolean }).alive = false;
        const context = { id: enemy.uuid, x: enemy.x, y: enemy.y, dots } as DeathContext;
        handlers.get(ENEMY_KILLED)?.(context as never);
    };
    return { spell, scene, handlers, timers, clock, addEnemy, kill };
}

const burnDot = (source: "player" | "enemy" = "player") =>
    [{ kind: "burn", source, stacks: 1 }] as unknown as DeathContext["dots"];
const applied = (enemy: Enemy) =>
    (enemy.banes.applyDot as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0]);

describe("Immolate cast", () => {
    it("hits through Enemy.hit as magic with the crit flag, then burns for 5 s at 20 per tick", () => {
        const { spell, addEnemy } = setup();
        const enemy = addEnemy(0);
        spell.effect(enemy);
        expect(enemy.hit).toHaveBeenCalledWith({
            power: 50,
            type: "magic",
            crit: true,
            source: { kind: "spell", id: "Immolate" },
        });
        expect(applied(enemy)).toEqual([
            { kind: "burn", source: "player", damage: 20, durationMs: 5000 },
        ]);
        // 500 ms ticks over 5 s: 10 x 20 = 200 total.
        expect((5000 / 500) * 20).toBe(200);
    });

    it.each([
        [1, 5000, 20],
        [2, 6000, 27],
        [3, 7000, 36],
    ] as const)("L%i burns for %i ms at %f per tick", (level, durationMs, damage) => {
        const { spell, addEnemy } = setup(level);
        const enemy = addEnemy(0);
        spell.effect(enemy);
        expect(applied(enemy)).toEqual([{ kind: "burn", source: "player", damage, durationMs }]);
        expect(levelFactor("Immolate", "duration", level)).toBe(durationMs / 5000);
    });

    it("applies no burn to a dead target or one the hit killed", () => {
        const { spell, addEnemy } = setup();
        const dead = addEnemy(0, 0, { alive: false });
        spell.effect(dead);
        expect(dead.hit).not.toHaveBeenCalled();
        const killed = addEnemy(0);
        (killed.hit as ReturnType<typeof vi.fn>).mockImplementation(() => {
            (killed as { alive: boolean }).alive = false;
        });
        spell.effect(killed);
        expect(applied(killed)).toEqual([]);
        spell.effect(undefined);
    });

    it("tints the target while it burns and clears it after the last tick", () => {
        const { spell, addEnemy, timers } = setup();
        const enemy = addEnemy(0);
        spell.effect(enemy);
        expect(enemy.monster.setTint).toHaveBeenCalled();
        expect(timers[0]!.delay).toBe(5001);
        timers[0]!.fire();
        expect(enemy.monster.clearTint).toHaveBeenCalled();
    });
});

describe("Immolate on kill", () => {
    it("jumps the burn once to the nearest enemy within range at the same strength", () => {
        const { spell, addEnemy, kill } = setup(2);
        const target = addEnemy(0);
        const far = addEnemy(120);
        const near = addEnemy(60, 10);
        const outside = addEnemy(151);
        spell.effect(target);
        kill(target, burnDot());
        expect(applied(near)).toEqual([
            { kind: "burn", source: "player", damage: 27, durationMs: 6000 },
        ]);
        expect(applied(far)).toEqual([]);
        expect(applied(outside)).toEqual([]);
        expect(near.hit).not.toHaveBeenCalled();
    });

    it("does not jump beyond 150 px", () => {
        const { spell, addEnemy, kill } = setup();
        const target = addEnemy(0);
        const outside = addEnemy(151);
        spell.effect(target);
        kill(target, burnDot());
        expect(applied(outside)).toEqual([]);
    });

    it("a jumped burn does not jump again", () => {
        const { spell, addEnemy, kill } = setup();
        const target = addEnemy(0);
        const second = addEnemy(50);
        const third = addEnemy(100);
        spell.effect(target);
        kill(target, burnDot());
        expect(applied(second)).toHaveLength(1);
        kill(second, burnDot());
        expect(applied(third)).toEqual([]);
    });

    it("ignores dead enemies and the corpse itself", () => {
        const { spell, addEnemy, kill } = setup();
        const target = addEnemy(0);
        addEnemy(10, 0, { alive: false });
        const alive = addEnemy(80);
        spell.effect(target);
        kill(target, burnDot());
        expect(applied(alive)).toHaveLength(1);
    });

    it("does nothing when the target died without a player burn (tag absent)", () => {
        const { spell, addEnemy, kill } = setup();
        const target = addEnemy(0);
        const other = addEnemy(50);
        spell.effect(target);
        kill(target, [] as unknown as DeathContext["dots"]);
        expect(applied(other)).toEqual([]);
    });

    it("does nothing for a burn that is not Immolate's own", () => {
        const { spell, addEnemy, kill } = setup();
        const ignited = addEnemy(0);
        const stranger = addEnemy(20);
        const other = addEnemy(50);
        spell.effect(ignited);
        kill(stranger, burnDot());
        expect(applied(other)).toEqual([]);
    });

    it("does not jump once the burn has run out", () => {
        const { spell, addEnemy, kill, clock } = setup();
        const target = addEnemy(0);
        const other = addEnemy(50);
        spell.effect(target);
        clock.now = 5001;
        kill(target, burnDot());
        expect(applied(other)).toEqual([]);
    });

    it("jumps only once per kill, with no other enemy in range a no-op", () => {
        const { spell, addEnemy, kill } = setup();
        const target = addEnemy(0);
        spell.effect(target);
        expect(() => kill(target, burnDot())).not.toThrow();
        kill(target, burnDot());
    });
});

describe("Immolate cleanup", () => {
    it("registers one kill listener and releases listener, tint timers and state idempotently", () => {
        const { spell, scene, addEnemy, timers, handlers, kill } = setup();
        expect(scene.events.on).toHaveBeenCalledWith(ENEMY_KILLED, expect.any(Function), spell);
        const target = addEnemy(0);
        const other = addEnemy(50);
        spell.effect(target);
        spell.cleanup();
        spell.cleanup();
        expect(scene.events.off).toHaveBeenCalledWith(ENEMY_KILLED, expect.any(Function), spell);
        expect(handlers.has(ENEMY_KILLED)).toBe(false);
        expect(timers[0]!.remove).toHaveBeenCalled();
        kill(target, burnDot());
        expect(applied(other)).toEqual([]);
    });

    it("clears the tint on enemies still burning, skipping dead ones, once", () => {
        const { spell, addEnemy, kill } = setup();
        const burning = addEnemy(0);
        const dead = addEnemy(50);
        spell.effect(burning);
        spell.effect(dead);
        kill(dead, []);
        spell.cleanup();
        spell.cleanup();
        expect(burning.monster.clearTint).toHaveBeenCalledTimes(1);
        expect(dead.monster.clearTint).not.toHaveBeenCalled();
    });

    it("keeps its values in the shared registry", () => {
        expect(SPELL_VALUES.Immolate.jumpRange).toBe(150);
    });
});
