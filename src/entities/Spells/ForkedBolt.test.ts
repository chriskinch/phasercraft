// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import ForkedBolt from "./ForkedBolt";
import { spellSource } from "@entities/Enemy/events";
import type Enemy from "@entities/Enemy/Enemy";
import type { SpellOptions } from "@/types/game";

vi.mock("@store", () => ({
    default: { getState: () => ({ game: { stats: { magic_power: 100 } } }), dispatch: vi.fn() },
}));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn() }));
vi.mock("./Spell", () => ({
    default: class {
        level = 1;
        spellType = "ForkedBolt";
        scene!: unknown;
        player!: { centre(): { x: number; y: number } };
        target: unknown;
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        setValue() {
            return { crit: false, amount: 100 };
        }
        cleanup() {}
    },
}));

type Fake = Enemy & { hit: ReturnType<typeof vi.fn> };
const enemy = (x: number, slowed = false): Fake =>
    ({
        x,
        y: 0,
        alive: true,
        active: true,
        isSlowed: () => slowed,
        hit: vi.fn(),
    }) as unknown as Fake;
const power = (e: Fake) => e.hit.mock.calls[0]?.[0].power;

function setup(enemies: Fake[], minions: { x: number; y: number }[] = [], level = 1) {
    const graphics: { destroy: ReturnType<typeof vi.fn> }[] = [];
    const tweens: { remove: ReturnType<typeof vi.fn> }[] = [];
    const makeGraphics = () => {
        const g = {
            destroy: vi.fn(),
            setDepth: vi.fn(() => g),
            lineStyle: vi.fn(),
            beginPath: vi.fn(),
            moveTo: vi.fn(),
            lineTo: vi.fn(),
            strokePath: vi.fn(),
        };
        graphics.push(g);
        return g;
    };
    const scene = {
        add: { graphics: vi.fn(makeGraphics) },
        tweens: {
            add: vi.fn(() => {
                const t = { remove: vi.fn() };
                tweens.push(t);
                return t;
            }),
        },
        enemies: { getChildren: () => enemies },
        allies: {
            within: (from: { x: number; y: number }, r: number) =>
                minions.filter((m) => Math.hypot(m.x - from.x, m.y - from.y) <= r),
        },
    };
    const player = { centre: () => ({ x: -50, y: 0 }) };
    const spell = new ForkedBolt({
        scene,
        player,
        spellType: "ForkedBolt",
        level,
    } as unknown as SpellOptions);
    return { spell, graphics, tweens, scene, player };
}

describe("ForkedBolt", () => {
    it("hops to nearest unhit enemies with 80% falloff, 2 jumps at L1", () => {
        const [a, b, c, d] = [enemy(0), enemy(100), enemy(200), enemy(300)];
        const { spell, graphics } = setup([a, b, c, d]);
        spell.effect(a);
        expect([a, b, c].map(power)).toEqual([100, 80, 64]);
        expect(d.hit).not.toHaveBeenCalled();
        expect(graphics).toHaveLength(3); // player->a, a->b, b->c
    });

    it("tags every hit as coming from the spell", () => {
        const [a, b, c] = [enemy(0), enemy(100), enemy(200)];
        setup([a, b, c]).spell.effect(a);
        [a, b, c].forEach((e) =>
            expect(e.hit.mock.calls[0]![0].source).toEqual(spellSource("ForkedBolt"))
        );
    });

    it("gets a third jump at L3 and never hits an enemy twice", () => {
        const [a, b, c, d] = [enemy(0), enemy(100), enemy(200), enemy(300)];
        setup([a, b, c, d], [], 3).spell.effect(a);
        [a, b, c, d].forEach((e) => expect(e.hit).toHaveBeenCalledTimes(1));
        expect(power(d)).toBeCloseTo(51.2);
    });

    it("stops when no enemy is within hop range", () => {
        const [a, b] = [enemy(0), enemy(121)];
        setup([a, b]).spell.effect(a);
        expect(b.hit).not.toHaveBeenCalled();
    });

    it("loses no damage on a hop to or from a slowed enemy", () => {
        const [a, b, c] = [enemy(0), enemy(100, true), enemy(200)];
        setup([a, b, c]).spell.effect(a);
        expect([b, c].map(power)).toEqual([100, 100]);
    });

    it("falls off normally when nothing is slowed", () => {
        const [a, b] = [enemy(0), enemy(100)];
        setup([a, b]).spell.effect(a);
        expect(power(b)).toBe(80);
    });

    it("relays through a minion to an enemy beyond hop range, using no jump", () => {
        const [a, b, c] = [enemy(0), enemy(200), enemy(300)];
        const { spell, graphics } = setup([a, b, c], [{ x: 100, y: 0 }]);
        spell.effect(a);
        expect([b, c].map(power)).toEqual([80, 64]);
        expect(graphics).toHaveLength(4); // player->a, a->minion, minion->b, b->c
    });

    it("relays through an owned construct without damage or an extra jump", () => {
        const [a, b, c] = [enemy(0), enemy(200), enemy(300)];
        const { spell, scene, player, graphics } = setup([a, b, c]);
        const construct = {
            x: 100,
            y: 0,
            active: true,
            owner: player,
            hasTag: (tag: string) => tag === "construct",
            hit: vi.fn(),
        };
        Object.assign(scene, { constructs: { getChildren: () => [construct] } });
        spell.effect(a);
        expect([b, c].map(power)).toEqual([80, 64]);
        expect(construct.hit).not.toHaveBeenCalled();
        expect(graphics).toHaveLength(4);
    });

    it.each(["inactive", "foreign", "untagged", "out of range"])(
        "ignores %s constructs",
        (kind) => {
            const [a, b] = [enemy(0), enemy(200)];
            const { spell, scene, player } = setup([a, b]);
            const construct = {
                x: kind === "out of range" ? 121 : 100,
                y: 0,
                active: kind !== "inactive",
                owner: kind === "foreign" ? {} : player,
                hasTag: () => kind !== "untagged",
            };
            Object.assign(scene, { constructs: { getChildren: () => [construct] } });
            spell.effect(a);
            expect(b.hit).not.toHaveBeenCalled();
        }
    );

    it("chains through minions and constructs without revisiting a relay", () => {
        const [a, b] = [enemy(0), enemy(300)];
        const { spell, scene, player, graphics } = setup([a, b], [{ x: 100, y: 0 }]);
        Object.assign(scene, {
            constructs: {
                getChildren: () => [
                    {
                        x: 200,
                        y: 0,
                        active: true,
                        owner: player,
                        hasTag: () => true,
                    },
                ],
            },
        });
        spell.effect(a);
        expect(power(b)).toBe(80);
        expect(b.hit).toHaveBeenCalledTimes(1);
        expect(graphics).toHaveLength(4);
    });

    it("does not relay when nothing lies beyond the minion", () => {
        const [a] = [enemy(0)];
        const { spell, graphics } = setup([a], [{ x: 100, y: 0 }]);
        spell.effect(a);
        expect(graphics).toHaveLength(1);
    });

    it("ignores a dead target", () => {
        const a = enemy(0);
        (a as unknown as { alive: boolean }).alive = false;
        setup([a]).spell.effect(a);
        expect(a.hit).not.toHaveBeenCalled();
    });

    it("cleanup releases bolts and tweens and is idempotent", () => {
        const [a, b] = [enemy(0), enemy(100)];
        const { spell, graphics, tweens } = setup([a, b]);
        spell.effect(a);
        spell.cleanup();
        spell.cleanup();
        graphics.forEach((g) => expect(g.destroy).toHaveBeenCalledTimes(1));
        tweens.forEach((t) => expect(t.remove).toHaveBeenCalledTimes(1));
    });
});
