import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUGMENT_PARAMS, augmentParams } from "@/lib/augments";
import { spellPreview } from "@/lib/spellValues";
import type { AugmentId } from "@/types/augments";
import type Enemy from "@entities/Enemy/Enemy";
import { rootEnemy } from "@entities/Enemy/roots";
import SnareTrap from "./SnareTrap";

// Barbed Net (#956): the trap's root also lands on enemies within 60 px of the
// trapped one. Phaser is mocked at the entity seam; rootEnemy is a spy (boss
// resistance lives inside it, so the spread must route through it).

let active: AugmentId[] = [];

vi.mock("@entities/Enemy/roots", () => ({ rootEnemy: vi.fn() }));
vi.mock("./Spell", () => ({
    default: class {
        level = 1;
        spellType = "SnareTrap";
        augmentParams(id: AugmentId) {
            return augmentParams(active, id);
        }
        cleanup() {}
    },
}));
vi.mock("../Weapons/Trap", () => ({ default: class {} }));

beforeEach(() => {
    active = [];
    vi.mocked(rootEnemy).mockClear();
});

const mk = (x: number, y: number, alive = true) =>
    ({
        x,
        y,
        alive,
        active: true,
        hit: vi.fn(),
        banes: { applyDot: vi.fn() },
    }) as unknown as Enemy;

function setup(others: Enemy[]) {
    const spell = Object.create(SnareTrap.prototype) as SnareTrap;
    Object.assign(spell, {
        scene: { enemies: { getChildren: () => others } },
        duration: 3,
        trapDamage: 20,
        level: 1,
        spellType: "SnareTrap",
        type: "bleed",
        bleedDurationMs: 5000,
        player: { banes: { modify: () => ({ attack_power: 0 }) } },
    });
    return spell;
}
const rooted = () => vi.mocked(rootEnemy).mock.calls.map((c) => c[0]);

describe("Barbed Net", () => {
    it("roots enemies within 60 px, none beyond, for the same duration", () => {
        const target = mk(100, 100);
        const near = mk(130, 100);
        const edge = mk(160, 100);
        const far = mk(161, 100);
        const spell = setup([target, near, edge, far]);
        active = ["barbedNet"];
        spell.triggerTrap(target);
        expect(rooted()).toEqual([target, near, edge]);
        expect(vi.mocked(rootEnemy).mock.calls.every((c) => c[2] === 3)).toBe(true);
    });

    it("spreads one hop only, without damage or bleed, and skips the dead", () => {
        const target = mk(0, 0);
        const near = mk(20, 0);
        const dead = mk(10, 0, false);
        const spell = setup([target, near, dead]);
        active = ["barbedNet"];
        spell.triggerTrap(target);
        expect(rooted()).toEqual([target, near]);
        expect((near.hit as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(0);
        expect((near.banes.applyDot as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(0);
    });

    it("does nothing extra when inactive", () => {
        const target = mk(0, 0);
        setup([target, mk(10, 0)]).triggerTrap(target);
        expect(rooted()).toEqual([target]);
    });

    it("stacks with Caltrops: every trap's root spreads", () => {
        const target = mk(0, 0);
        const near = mk(30, 0);
        active = ["barbedNet", "caltrops"];
        const spell = setup([target, near]);
        spell.triggerTrap(target, 2);
        expect(rooted()).toEqual([target, near]);
        expect((target.hit as ReturnType<typeof vi.fn>).mock.calls[0]![0].power).toBe(40);
    });
});

describe("Barbed Net on the card", () => {
    const stats = { attack_power: 100, magic_power: 100 } as never;
    const row = (augments: AugmentId[]) =>
        spellPreview("SnareTrap", 1, stats, stats, "mana", undefined, {}, augments).rows.find(
            (r) => r.label === "Root spread"
        )?.value;
    it("shows the spread radius only when active", () => {
        expect(row(["barbedNet"])).toBe(AUGMENT_PARAMS.barbedNet.spreadRadius);
        expect(row([])).toBeUndefined();
    });
});
