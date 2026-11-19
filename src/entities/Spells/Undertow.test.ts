import { describe, expect, it, vi } from "vitest";
import Undertow from "./Undertow";
import Enemy from "@entities/Enemy/Enemy";
import { attachEffects } from "@entities/Effects/testEffects";
import type { SpellOptions, SpellLevel } from "@/types/game";
import { SPELL_DEFS, SPELL_RECIPES } from "@/types/game";
import { canLearn } from "@/lib/classKits";

vi.mock("./Spell", () => ({
    default: class {
        level: SpellLevel = 1;
        spellType = "Undertow";
        constructor(config: object) {
            Object.assign(this, config);
        }
        setValue({ base }: { base: number }) {
            return { amount: base, crit: false };
        }
        cleanup() {}
    },
}));

interface AnimationConfig {
    duration: number;
    to: number;
    onComplete(): void;
    onUpdate(animation: { getValue(): number }): void;
}

function setup() {
    const enemies: Enemy[] = [];
    const graphics: ReturnType<typeof graphic>[] = [];
    function graphic() {
        const g = {
            setDepth: () => g,
            clear: vi.fn(),
            fillRect: vi.fn(),
            lineStyle: vi.fn(),
            strokeEllipse: vi.fn(),
            fillStyle: vi.fn(),
            fillEllipse: vi.fn(),
            destroy: vi.fn(),
        };
        return g;
    }
    const tweens: { remove: ReturnType<typeof vi.fn>; config: AnimationConfig }[] = [];
    const scene = {
        enemies: { getChildren: () => enemies },
        add: {
            graphics: () => {
                const g = graphic();
                graphics.push(g);
                return g;
            },
        },
        tweens: {
            addCounter: (config: AnimationConfig) => {
                const t = { config, remove: vi.fn() };
                tweens.push(t);
                return t;
            },
        },
    };
    const spell = new Undertow({ scene, spellType: "Undertow" } as unknown as SpellOptions);
    const add = (x: number, burn = 0) => {
        const e = {
            x,
            y: 0,
            alive: true,
            active: true,
            hit: vi.fn(),
            displaceTo: vi.fn(),
            banes: {
                hasDot: vi.fn((kind: string) => kind === "burn" && burn > 0),
                remainingDotDamage: vi.fn(() => burn),
                clearDots: vi.fn(),
            },
            effects: { apply: vi.fn() },
        };
        enemies.push(e as unknown as Enemy);
        return e;
    };
    return { spell, add, graphics, tweens };
}

describe("Undertow", () => {
    it("hits, slows and pulls every live active enemy within the radius", () => {
        const { spell, add } = setup();
        const edge = add(120),
            outside = add(121),
            dead = add(10),
            inactive = add(15);
        dead.alive = false;
        inactive.active = false;
        spell.effect({ x: 0, y: 0 });
        expect(edge.hit).toHaveBeenCalledWith(
            expect.objectContaining({ power: 20, type: "magic" })
        );
        expect(edge.effects.apply).toHaveBeenCalledWith({
            id: "undertow",
            source: spell,
            durationMs: spell.duration * 1000,
            stats: spell.value,
        });
        expect(edge.displaceTo).toHaveBeenCalledWith({ x: 0, y: 0 }, 400);
        for (const e of [outside, dead, inactive]) expect(e.hit).not.toHaveBeenCalled();
        const enemy = Object.create(Enemy.prototype) as Enemy;
        Object.assign(enemy, { base_stats: { speed: 100 }, stats: { speed: 100 } });
        attachEffects(enemy).apply(edge.effects.apply.mock.calls[0]![0]);
        expect(enemy.stats.speed).toBe(60);
    });
    it("quenches burn before a lethal direct hit and bursts its unscaled remaining damage", () => {
        const { spell, add } = setup();
        const burning = add(100, 137),
            neighbour = add(150),
            far = add(170);
        burning.hit.mockImplementation(() => {
            burning.alive = false;
        });
        spell.effect({ x: 0, y: 0 });
        expect(burning.banes.clearDots).toHaveBeenCalledExactlyOnceWith("burn");
        expect(burning.banes.remainingDotDamage).toHaveBeenCalledWith("burn");
        expect(neighbour.hit).toHaveBeenCalledWith(
            expect.objectContaining({ power: 137, crit: false })
        );
        expect(far.hit).not.toHaveBeenCalled();
        expect(burning.displaceTo).not.toHaveBeenCalled();
    });
    it("does not consume other tags or create steam without burn", () => {
        const { spell, add, graphics } = setup();
        const e = add(0);
        spell.effect({ x: 0, y: 0 });
        expect(e.banes.clearDots).not.toHaveBeenCalled();
        expect(e.hit).toHaveBeenCalledOnce();
        expect(graphics).toHaveLength(1);
    });
    it("snapshots all burns before any hit and supports overlapping bursts", () => {
        const { spell, add } = setup();
        const a = add(0, 10),
            b = add(20, 25);
        a.hit.mockImplementation(() => expect(b.banes.clearDots).toHaveBeenCalledWith("burn"));
        spell.effect({ x: 0, y: 0 });
        expect(a.hit.mock.calls.map(([h]) => h.power)).toEqual([20, 10, 25]);
        expect(b.hit.mock.calls.map(([h]) => h.power)).toEqual([20, 10, 25]);
    });
    it.each([
        [1, 3, 120],
        [2, 4.05, 138],
        [3, 5.4, 156],
    ])("scales duration and targeting radius at level %s", (level, duration, radius) => {
        const { spell } = setup();
        spell.level = level as SpellLevel;
        spell.applyLevel();
        expect(spell.duration).toBeCloseTo(duration);
        expect(spell.radius).toBe(radius);
        expect(spell.aoeRadius).toBe(radius);
        spell.applyLevel();
        expect(spell.radius).toBe(radius);
    });
    it("rejects invalid targeting and releases all VFX idempotently", () => {
        const { spell, graphics, tweens } = setup();
        spell.effect(undefined);
        spell.effect({ x: NaN, y: 0 });
        expect(graphics).toHaveLength(0);
        spell.effect({ x: 0, y: 0 });
        spell.cleanup();
        spell.cleanup();
        graphics.forEach((g) => expect(g.destroy).toHaveBeenCalledOnce());
        tweens.forEach((t) => expect(t.remove).toHaveBeenCalledOnce());
        expect(spell.vfx).toEqual([]);
        expect(spell.vfxTweens).toEqual([]);
    });
    it("retires VFX on completion", () => {
        const { spell, graphics, tweens } = setup();
        spell.effect({ x: 0, y: 0 });
        tweens[0]!.config.onComplete();
        spell.cleanup();
        expect(graphics[0]!.destroy).toHaveBeenCalledOnce();
        expect(spell.vfxTweens).toEqual([]);
    });
    it("renders five discrete frames over the pull duration and ignores removed callbacks", () => {
        const { spell, graphics, tweens } = setup();
        spell.showTide(0, 0, 120);
        const { config } = tweens[0]!;
        expect(config.duration).toBe(400);
        expect(config.to).toBe(5);
        expect(graphics[0]!.clear).toHaveBeenCalledTimes(1);
        config.onUpdate({ getValue: () => 0.5 });
        expect(graphics[0]!.clear).toHaveBeenCalledTimes(1);
        for (const value of [1, 2, 3, 4]) config.onUpdate({ getValue: () => value });
        expect(graphics[0]!.clear).toHaveBeenCalledTimes(5);
        spell.cleanup();
        config.onUpdate({ getValue: () => 5 });
        config.onComplete();
        expect(graphics[0]!.clear).toHaveBeenCalledTimes(5);
        expect(graphics[0]!.destroy).toHaveBeenCalledOnce();
    });
    it("registers water-only access and the proposed recipe and resource budget", () => {
        expect(canLearn("Mage", null, "Undertow")).toBe(false);
        expect(canLearn("Mage", { class: "enchanter", second: "Warrior" }, "Undertow")).toBe(true);
        expect(SPELL_DEFS.Undertow.cost).toEqual({ rage: 35, mana: 85, energy: 45 });
        expect(SPELL_DEFS.Undertow.energyCooldown).toBe(12);
        expect(SPELL_RECIPES.Undertow).toEqual({
            materials: { cloth: 8, ichor: 6, "gel-core": 2 },
            coins: 70,
            special: "frost-shard",
        });
    });
});
