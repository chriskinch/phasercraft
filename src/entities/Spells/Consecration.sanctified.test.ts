import { afterEach, describe, expect, it, vi } from "vitest";
import { AUGMENT_PARAMS, composeRadius, consecrationRadius } from "@/lib/augments";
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

// Sanctified Ground (#936): radius +30% and enemies inside burn. Constructor-free
// fake on the real prototype; the enemy is a fake at the Enemy seam.

function makeEnemy(burning = false) {
    return {
        body: {},
        alive: true,
        hit: vi.fn(),
        banes: { hasDot: vi.fn(() => burning), applyDot: vi.fn() },
    };
}

function setup() {
    const spell = Object.create(Consecration.prototype) as Consecration;
    Object.assign(spell, {
        spellType: "Consecration",
        type: "magic",
        range: 80,
        lifespan: 15,
        scene: {},
        player: { x: 0, y: 0 },
    });
    vi.spyOn(spell, "setValue").mockReturnValue({ amount: 10, crit: false });
    return spell;
}

afterEach(() => {
    augments.active = [];
    areaEffect.mockClear();
    vi.restoreAllMocks();
});

describe("Consecration + Sanctified Ground", () => {
    it("has the placeholder numbers", () => {
        expect(AUGMENT_PARAMS.sanctifiedGround).toEqual({
            radiusPct: 30,
            burnDurationSec: 2,
            burnTickDamage: 10,
        });
    });

    it("widens the zone x1.3 when active, and not otherwise", () => {
        const spell = setup();
        expect(spell.zoneRadius()).toBe(80);
        augments.active = ["sanctifiedGround"];
        expect(spell.zoneRadius()).toBeCloseTo(104);
        spell.areaEffect();
        expect(areaEffect.mock.calls[0]![4]).toBeCloseTo(104);
        expect(areaEffect.mock.calls[0]![5]).toEqual({ visualScale: expect.closeTo(1.3) });
    });

    it("burns an enemy inside the zone", () => {
        augments.active = ["sanctifiedGround"];
        const enemy = makeEnemy();
        setup().effect(enemy as never);
        expect(enemy.hit).toHaveBeenCalledOnce();
        expect(enemy.banes.applyDot).toHaveBeenCalledWith({
            kind: "burn",
            source: "player",
            damage: 10,
            durationMs: 2000,
        });
    });

    it("leaves an already-burning enemy's burn unchanged", () => {
        augments.active = ["sanctifiedGround"];
        const enemy = makeEnemy(true);
        setup().effect(enemy as never);
        expect(enemy.banes.applyDot).not.toHaveBeenCalled();
    });

    it("does nothing extra when inactive", () => {
        const enemy = makeEnemy();
        const spell = setup();
        spell.effect(enemy as never);
        expect(enemy.hit).toHaveBeenCalledOnce();
        expect(enemy.banes.applyDot).not.toHaveBeenCalled();
        expect(spell.zoneRadius()).toBe(80);
    });

    it("composes with a Hallowed Trail style radius cut through the shared helper", () => {
        expect(consecrationRadius(["sanctifiedGround"], 80)).toBeCloseTo(104);
        const hallowed = 1 - AUGMENT_PARAMS.hallowedTrail.radiusReductionPct / 100;
        expect(composeRadius(80, [1.3, hallowed])).toBeCloseTo(78);
    });
});
