import { describe, expect, it, vi } from "vitest";
import { Events, GameObjects } from "phaser";
import Miasma from "./Miasma";
import { SPELL_VALUES } from "@/lib/spellValues";
import { ENEMY_DOT_TICK } from "@entities/Enemy/events";
import type Enemy from "@entities/Enemy/Enemy";
import type { SpellOptions } from "@/types/game";

vi.mock("@store", () => ({
    default: { getState: () => ({ game: { stats: { magic_power: 100 } } }), dispatch: vi.fn() },
}));

// A real emitter so DESTROY and overlap events behave as in Phaser; the real
// AreaEffect is covered by AreaEffect.test.ts.
const areas: FakeArea[] = [];
class FakeArea extends Events.EventEmitter {
    active = true;
    destroy = vi.fn(() => {
        this.active = false;
        this.emit(GameObjects.Events.DESTROY, this);
        this.removeAllListeners();
    });
    constructor(
        public scene: unknown,
        public x: number,
        public y: number,
        public lifespan: number,
        public range: number,
        public options: unknown
    ) {
        super();
        areas.push(this);
    }
}
vi.mock("../Weapons/AreaEffect", () => ({ default: FakeAreaProxy }));
function FakeAreaProxy(...args: ConstructorParameters<typeof FakeArea>) {
    return new FakeArea(...args);
}

vi.mock("./Spell", () => ({
    default: class {
        level = 1;
        spellType = "Miasma";
        scene!: { events: Events.EventEmitter; time: { now: number } };
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        cleanup() {}
    },
}));

function setup(level: 1 | 2 | 3 = 1) {
    areas.length = 0;
    const scene = { events: new Events.EventEmitter(), time: { now: 0 } };
    const spell = new Miasma({ scene, level, spellType: "Miasma" } as unknown as SpellOptions);
    let id = 0;
    const addEnemy = (x: number, y = 0, extra: Partial<Record<string, unknown>> = {}) =>
        ({
            uuid: `e${id++}`,
            x,
            y,
            alive: true,
            health: { getValue: () => 100 },
            hit: vi.fn(),
            banes: { applyDot: vi.fn(), refreshDots: vi.fn() },
            ...extra,
        }) as unknown as Enemy & {
            hit: ReturnType<typeof vi.fn>;
            banes: { applyDot: ReturnType<typeof vi.fn>; refreshDots: ReturnType<typeof vi.fn> };
        };
    const tick = (target: Enemy, damage = 10, kind = "poison", source = "player") =>
        scene.events.emit(ENEMY_DOT_TICK, { target, kind, source, damage });
    return { spell, scene, addEnemy, tick };
}

const at = (x: number, y: number) => ({ x, y });

describe("Miasma values", () => {
    it("uses the approved package", () => {
        expect(SPELL_VALUES.Miasma).toMatchObject({
            poisonPerTick: 12,
            duration: 4,
            lifespan: 6,
            radius: 90,
            dotBonus: 0.2,
        });
    });

    it.each([
        [1, 6, 12],
        [2, 7.2, 16.2],
        [3, 8.4, 21.6],
    ] as const)(
        "L%i: cloud %s s, poison %s per second, bane duration unscaled",
        (level, life, dps) => {
            const { spell } = setup(level);
            expect(spell.lifespan).toBeCloseTo(life);
            expect(spell.poisonPerTick).toBeCloseTo(dps);
            expect(spell.duration).toBe(4);
        }
    );

    it("re-derives the aspects on a live level change", () => {
        const { spell } = setup(1);
        spell.level = 3;
        spell.applyLevel();
        expect(spell.lifespan).toBeCloseTo(8.4);
        expect(spell.poisonPerTick).toBeCloseTo(21.6);
    });
});

describe("Miasma cloud", () => {
    it("places an enemy-only miasma cloud for the level lifespan at the ground point", () => {
        const { spell } = setup(2);
        spell.effect(at(40, 60));
        expect(areas).toHaveLength(1);
        expect(areas[0]).toMatchObject({ x: 40, y: 60, lifespan: expect.closeTo(7.2), range: 90 });
        expect(areas[0]!.options).toEqual({
            texture: "miasma",
            targets: "enemies",
            interval: SPELL_VALUES.Miasma.interval,
        });
    });

    it("hides the primed area ring; the cloud appears only on cast", () => {
        const { spell } = setup();
        expect(spell.hidePrimeRing).toBe(true);
        expect(areas).toHaveLength(0);
    });

    it("ignores a target without a position", () => {
        const { spell } = setup();
        spell.effect(undefined);
        expect(areas).toHaveLength(0);
    });

    it("forgets a cloud when it is destroyed", () => {
        const { spell } = setup();
        spell.effect(at(0, 0));
        areas[0]!.destroy();
        expect(spell.clouds).toHaveLength(0);
    });
});

describe("Miasma poison", () => {
    it("poisons an enemy that enters: flat damage, 4 s, no direct hit", () => {
        const { spell, addEnemy } = setup(2);
        const enemy = addEnemy(10);
        spell.effect(at(0, 0));
        areas[0]!.emit("enemy:area:overlap", enemy);
        expect(enemy.banes.applyDot).toHaveBeenCalledWith({
            kind: "poison",
            source: "player",
            damage: expect.closeTo(16.2),
            durationMs: 4000,
        });
        expect(enemy.hit).not.toHaveBeenCalled();
    });

    it("refreshes instead of stacking while the enemy stays", () => {
        const { spell, scene, addEnemy } = setup();
        const enemy = addEnemy(10);
        spell.effect(at(0, 0));
        for (const now of [0, 500, 1000, 1500, 2000]) {
            scene.time.now = now;
            areas[0]!.emit("enemy:area:overlap", enemy);
        }
        expect(enemy.banes.applyDot).toHaveBeenCalledTimes(1);
        expect(enemy.banes.refreshDots).toHaveBeenCalledTimes(4);
        expect(enemy.banes.refreshDots).toHaveBeenCalledWith("poison", "player");
    });

    it("shares one poison between overlapping clouds", () => {
        const { spell, scene, addEnemy } = setup();
        const enemy = addEnemy(10);
        spell.effect(at(0, 0));
        spell.effect(at(20, 0));
        areas[0]!.emit("enemy:area:overlap", enemy);
        scene.time.now = 100;
        areas[1]!.emit("enemy:area:overlap", enemy);
        expect(enemy.banes.applyDot).toHaveBeenCalledTimes(1);
    });

    it("applies a fresh poison when it has lapsed since the enemy left", () => {
        const { spell, scene, addEnemy } = setup();
        const enemy = addEnemy(10);
        spell.effect(at(0, 0));
        areas[0]!.emit("enemy:area:overlap", enemy);
        scene.time.now = 4000;
        areas[0]!.emit("enemy:area:overlap", enemy);
        expect(enemy.banes.applyDot).toHaveBeenCalledTimes(2);
        expect(enemy.banes.refreshDots).not.toHaveBeenCalled();
    });

    it("keeps one poison per enemy and ignores the dead", () => {
        const { spell, addEnemy } = setup();
        const a = addEnemy(0);
        const b = addEnemy(5);
        const dead = addEnemy(1, 0, { alive: false });
        spell.effect(at(0, 0));
        for (const e of [a, b, dead]) areas[0]!.emit("enemy:area:overlap", e);
        expect(a.banes.applyDot).toHaveBeenCalledTimes(1);
        expect(b.banes.applyDot).toHaveBeenCalledTimes(1);
        expect(dead.banes.applyDot).not.toHaveBeenCalled();
    });
});

describe("Miasma DoT bonus", () => {
    it("adds 20% to a DoT tick on an enemy inside a cloud, any kind and source", () => {
        const { spell, addEnemy, tick } = setup();
        const enemy = addEnemy(80);
        spell.effect(at(0, 0));
        tick(enemy, 10, "poison", "player");
        tick(enemy, 20, "burn", "player");
        tick(enemy, 8, "bleed", "enemy");
        expect(enemy.hit.mock.calls.map(([params]) => params)).toEqual([
            {
                power: 2,
                type: "poison",
                by: { killer: "player", tags: ["poison"] },
                source: { kind: "spell", id: "Miasma" },
            },
            {
                power: 4,
                type: "burn",
                by: { killer: "player", tags: ["burn"] },
                source: { kind: "spell", id: "Miasma" },
            },
            {
                power: 1.6,
                type: "bleed",
                by: { killer: "enemy", tags: ["bleed"] },
                source: { kind: "spell", id: "Miasma" },
            },
        ]);
    });

    it("does nothing for an enemy outside every cloud", () => {
        const { spell, addEnemy, tick } = setup();
        const outside = addEnemy(91);
        spell.effect(at(0, 0));
        tick(outside);
        expect(outside.hit).not.toHaveBeenCalled();
    });

    it("does nothing with no cloud placed, or once the cloud is gone", () => {
        const { spell, addEnemy, tick } = setup();
        const enemy = addEnemy(0);
        tick(enemy);
        spell.effect(at(0, 0));
        areas[0]!.destroy();
        tick(enemy);
        expect(enemy.hit).not.toHaveBeenCalled();
    });

    it("skips a target that is already dead", () => {
        const { spell, addEnemy, tick } = setup();
        const dead = addEnemy(0, 0, { alive: false });
        const empty = addEnemy(0, 0, { health: { getValue: () => 0 } });
        spell.effect(at(0, 0));
        tick(dead);
        tick(empty);
        expect(dead.hit).not.toHaveBeenCalled();
        expect(empty.hit).not.toHaveBeenCalled();
    });
});

describe("Miasma lifecycle", () => {
    it("cleanup removes the DoT listener, destroys live clouds and is idempotent", () => {
        const { spell, scene, addEnemy, tick } = setup();
        const enemy = addEnemy(0);
        spell.effect(at(0, 0));
        spell.effect(at(10, 0));
        expect(scene.events.listenerCount(ENEMY_DOT_TICK)).toBe(1);
        spell.cleanup();
        spell.cleanup();
        expect(scene.events.listenerCount(ENEMY_DOT_TICK)).toBe(0);
        expect(areas[0]!.destroy).toHaveBeenCalledTimes(1);
        expect(areas[1]!.destroy).toHaveBeenCalledTimes(1);
        expect(spell.clouds).toHaveLength(0);
        expect(spell.lastSeen.size).toBe(0);
        tick(enemy);
        expect(enemy.hit).not.toHaveBeenCalled();
    });

    it("registers the DoT listener once however many clouds are cast", () => {
        const { spell, scene } = setup();
        spell.effect(at(0, 0));
        spell.effect(at(10, 0));
        spell.effect(at(20, 0));
        expect(scene.events.listenerCount(ENEMY_DOT_TICK)).toBe(1);
    });

    it("tolerates a destroy-first pass where the scene is already gone", () => {
        const { spell } = setup();
        spell.effect(at(0, 0));
        (spell as unknown as { scene: unknown }).scene = undefined;
        expect(() => spell.cleanup()).not.toThrow();
    });
});
