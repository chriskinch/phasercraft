import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUGMENT_PARAMS, augmentParams } from "@/lib/augments";
import { spellPreview } from "@/lib/spellValues";
import type { AugmentId } from "@/types/augments";
import type Enemy from "@entities/Enemy/Enemy";
import SnareTrap, { TRAP_SPACING } from "./SnareTrap";

// Caltrops (#955, docs/specs/passives.md → Legendary): one Snare Trap cast
// places 2 traps; each trap's damage and bleed are +100%. Phaser is mocked at
// the entity seam: Spell is a stub whose augment hook reads the test's active
// augments through the real lib helper, and Trap is a recording stub.

let active: AugmentId[] = [];

vi.mock("@entities/Enemy/roots", () => ({ rootEnemy: vi.fn() }));
vi.mock("./Spell", () => ({
    default: class {
        level = 1;
        spellType = "SnareTrap";
        scene!: unknown;
        baseCleanups = 0;
        augmentParams(id: AugmentId) {
            return augmentParams(active, id);
        }
        cleanup() {
            this.baseCleanups++;
        }
    },
}));

interface FakeTrap {
    x: number;
    y: number;
    destroyed: boolean;
    handlers: Record<string, ((...args: unknown[]) => void)[]>;
    once(event: string, fn: (...args: unknown[]) => void): void;
    destroy(): void;
}
const made: FakeTrap[] = [];
vi.mock("../Weapons/Trap", () => ({
    default: class implements FakeTrap {
        destroyed = false;
        handlers: FakeTrap["handlers"] = {};
        constructor(
            _scene: unknown,
            public x: number,
            public y: number
        ) {
            made.push(this);
        }
        once(event: string, fn: (...args: unknown[]) => void) {
            (this.handlers[event] ??= []).push(fn);
        }
        emit(event: string, ...args: unknown[]) {
            this.handlers[event]?.forEach((fn) => fn(...args));
        }
        destroy() {
            if (this.destroyed) return;
            this.destroyed = true;
            this.emit("destroy");
        }
    },
}));
vi.mock("phaser", async (importOriginal) => {
    const actual = await importOriginal<typeof import("phaser")>();
    return { ...actual, GameObjects: { ...actual.GameObjects, Events: { DESTROY: "destroy" } } };
});

beforeEach(() => {
    active = [];
    made.length = 0;
});

function setup() {
    const spell = Object.create(SnareTrap.prototype) as SnareTrap & { baseCleanups: number };
    const emit = vi.fn();
    Object.assign(spell, {
        scene: { events: { emit }, input: { activePointer: { x: 0, y: 0 } } },
        lifespan: 20,
        trapDamage: 20,
        level: 1,
        spellType: "SnareTrap",
        type: "bleed",
        bleedDurationMs: 5000,
        traps: new Set(),
        player: { banes: { modify: () => ({ attack_power: 0 }) } },
    });
    return { spell, emit };
}

const enemy = () => {
    const applyDot = vi.fn();
    const hit = vi.fn();
    return { enemy: { hit, banes: { applyDot } } as unknown as Enemy, applyDot, hit };
};
const spring = (trap: FakeTrap, target: Enemy) =>
    trap.handlers["trap:collide"]!.forEach((fn) => fn(target));

describe("Caltrops", () => {
    it("places one trap per cast when inactive", () => {
        const { spell } = setup();
        spell.effect({ x: 100, y: 50 });
        expect(made).toHaveLength(1);
        expect(made[0]).toMatchObject({ x: 100, y: 50 });
    });

    it("places 2 traps from one cast, side by side, with no extra cast event", () => {
        active = ["caltrops"];
        const { spell, emit } = setup();
        spell.effect({ x: 100, y: 50 });
        expect(made.map((t) => t.x)).toEqual([100 - TRAP_SPACING / 2, 100 + TRAP_SPACING / 2]);
        expect(made.every((t) => t.y === 50)).toBe(true);
        expect(emit).not.toHaveBeenCalled();
    });

    it("doubles each trap's damage and bleed", () => {
        const base = setup();
        const b = enemy();
        base.spell.triggerTrap(b.enemy);
        active = ["caltrops"];
        const { spell } = setup();
        spell.effect({ x: 0, y: 0 });
        const on = enemy();
        spring(made[0]!, on.enemy);
        expect(on.hit.mock.calls[0]![0].power).toBe(b.hit.mock.calls[0]![0].power * 2);
        expect(on.applyDot.mock.calls[0]![0].damage).toBe(b.applyDot.mock.calls[0]![0].damage * 2);
        expect(on.applyDot.mock.calls[0]![0].damage).toBeGreaterThan(0);
    });

    it("keeps the bonus of traps laid while active even if swapped out later", () => {
        active = ["caltrops"];
        const { spell } = setup();
        spell.effect({ x: 0, y: 0 });
        active = [];
        const on = enemy();
        spring(made[1]!, on.enemy);
        expect(on.hit.mock.calls[0]![0].power).toBe(40);
    });

    it("has no effect without the augment, and stacks with Barbed Net", () => {
        active = ["barbedNet"];
        const a = setup();
        a.spell.effect({ x: 0, y: 0 });
        expect(made).toHaveLength(1);
        made.length = 0;
        active = ["barbedNet", "caltrops"];
        const b = setup();
        b.spell.effect({ x: 0, y: 0 });
        expect(made).toHaveLength(2);
        const t = enemy();
        spring(made[0]!, t.enemy);
        expect(t.hit.mock.calls[0]![0].power).toBe(40);
    });

    it("releases every unsprung trap in an idempotent cleanup()", () => {
        active = ["caltrops"];
        const { spell } = setup();
        spell.effect({ x: 0, y: 0 });
        spring(made[0]!, enemy().enemy);
        made[0]!.destroy(); // sprung trap destroys itself
        spell.cleanup();
        spell.cleanup();
        expect(made.every((t) => t.destroyed)).toBe(true);
        expect((spell as unknown as { traps: Set<unknown> }).traps.size).toBe(0);
    });
});

describe("Caltrops on the card", () => {
    const stats = { attack_power: 100, magic_power: 100 } as never;
    const row = (augments: AugmentId[], label: string) =>
        spellPreview("SnareTrap", 1, stats, stats, "mana", undefined, {}, augments).rows.find(
            (r) => r.label === label
        )?.value;

    it("doubles damage and bleed and shows the traps, as combat does", () => {
        expect(row(["caltrops"], "Damage")).toBeCloseTo(row([], "Damage")! * 2);
        expect(row(["caltrops"], "Bleed")).toBeCloseTo(row([], "Bleed")! * 2);
        expect(row(["caltrops"], "Traps")).toBe(AUGMENT_PARAMS.caltrops.traps);
        expect(row([], "Traps")).toBeUndefined();
    });

    it("is unchanged by Barbed Net alone", () => {
        expect(row(["barbedNet"], "Damage")).toBe(row([], "Damage"));
    });
});
