import { afterEach, describe, expect, it, vi } from "vitest";
import { AUGMENT_PARAMS, consecrationRadius } from "@/lib/augments";
import Consecration from "./Consecration";

vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));
const augments = vi.hoisted(() => ({ active: [] as string[] }));
vi.mock("@helpers/playerAugments", () => ({ playerAugments: () => augments.active }));
const areaEffect = vi.hoisted(() => vi.fn());
vi.mock("../Weapons/AreaEffect", () => ({
    default: class {
        on = vi.fn();
        constructor(...args: unknown[]) {
            areaEffect(...args);
        }
    },
}));

// Hallowed Trail (#935): the zone follows the player, radius -25%. Constructor-
// free fake on the real prototype; AreaEffect is mocked at the entity seam (its
// follow behaviour is covered in AreaEffect.test.ts).

function setup() {
    const spell = Object.create(Consecration.prototype) as Consecration;
    const player = { x: 10, y: 20, active: true };
    Object.assign(spell, {
        spellType: "Consecration",
        type: "magic",
        range: 80,
        lifespan: 15,
        scene: {},
        player,
    });
    return { spell, player };
}

const lastOptions = () => areaEffect.mock.calls.at(-1)![5] as Record<string, unknown>;

afterEach(() => {
    augments.active = [];
    areaEffect.mockClear();
});

describe("Consecration + Hallowed Trail", () => {
    it("has the placeholder numbers", () => {
        expect(AUGMENT_PARAMS.hallowedTrail).toEqual({ radiusReductionPct: 25 });
    });

    it("casts a x0.75 zone that follows the player when active", () => {
        const { spell, player } = setup();
        augments.active = ["hallowedTrail"];
        spell.areaEffect();
        const [, x, y, lifespan, radius] = areaEffect.mock.calls[0]!;
        expect([x, y, lifespan]).toEqual([10, 34, 15]);
        expect(radius).toBeCloseTo(60);
        expect(lastOptions().visualScale).toBeCloseTo(0.75);
        expect(lastOptions().follow).toBe(player);
    });

    it("casts the normal, static zone when inactive", () => {
        const { spell } = setup();
        spell.areaEffect();
        expect(areaEffect.mock.calls[0]![4]).toBe(80);
        expect(lastOptions().visualScale).toBe(1);
        expect(lastOptions().follow).toBeUndefined();
    });

    it("reads the augment live at each cast", () => {
        const { spell } = setup();
        augments.active = ["hallowedTrail"];
        spell.areaEffect();
        augments.active = [];
        spell.areaEffect();
        expect(areaEffect.mock.calls.map((c) => c[4])).toEqual([60, 80]);
        expect(lastOptions().follow).toBeUndefined();
    });

    it("stacks with Sanctified Ground: radius factors multiply (80 x 1.3 x 0.75)", () => {
        const { spell, player } = setup();
        augments.active = ["sanctifiedGround", "hallowedTrail"];
        expect(consecrationRadius(augments.active as never, 80)).toBeCloseTo(78);
        spell.areaEffect();
        expect(areaEffect.mock.calls[0]![4]).toBeCloseTo(78);
        expect(lastOptions().visualScale).toBeCloseTo(0.975);
        expect(lastOptions().follow).toBe(player);
    });
});
