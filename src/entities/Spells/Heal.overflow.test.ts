import { beforeEach, describe, expect, it, vi } from "vitest";
import { augmentParams, hasAugment, AUGMENT_PARAMS } from "@/lib/augments";
import type { AugmentId } from "@/types/augments";
import Heal from "./Heal";

// Overflow (#948, docs/specs/passives.md → Legendary): Heal's overheal pulses
// as damage to nearby enemies. Phaser mocked at the entity seam.

let active: AugmentId[] = [];
let overheal = 0;
const healFromSpell = vi.fn(() => overheal);

vi.mock("@helpers/playerAugments", () => ({ playerAugments: () => active }));
vi.mock("./spellHealAugments", () => ({
    healFromSpell: () => healFromSpell(),
}));
vi.mock("@helpers/targetVector", () => ({
    default: (_from: unknown, to: { dist: number }) => ({ range: to.dist }),
}));
vi.mock("@entities/Enemy/events", () => ({ spellSource: (s: string) => s }));
vi.mock("./Spell", () => ({
    default: class {
        castTime?: number;
        spellType = "Heal";
        player = { x: 10, y: 20 };
        scene: unknown;
        constructor(config: { castTime?: number; scene: unknown }) {
            this.castTime = config.castTime;
            this.scene = config.scene;
        }
        hasAugment(id: AugmentId) {
            return hasAugment(active, id);
        }
        augmentParams(id: AugmentId) {
            return augmentParams(active, id);
        }
        setValue() {
            return { amount: 100, crit: false };
        }
        cleanup() {}
    },
}));

const enemy = (dist: number) => ({ dist, health: {}, active: true, hit: vi.fn() });

function cast(enemies: ReturnType<typeof enemy>[]) {
    const ring = {
        setStrokeStyle: vi.fn().mockReturnThis(),
        setDepth: vi.fn().mockReturnThis(),
        destroy: vi.fn(),
    };
    const scene = {
        enemies: { getChildren: () => enemies },
        add: { circle: vi.fn(() => ring) },
        tweens: { add: vi.fn(), killTweensOf: vi.fn() },
    };
    const heal = new Heal({ scene } as never);
    heal.effect({ health: {} } as never);
    return { heal, scene, ring };
}

beforeEach(() => {
    active = [];
    overheal = 0;
    healFromSpell.mockClear();
});

describe("Overflow", () => {
    const { radiusPx, damagePct } = AUGMENT_PARAMS.overflow;

    it("does nothing while inactive", () => {
        overheal = 50;
        const e = enemy(10);
        const { scene } = cast([e]);
        expect(e.hit).not.toHaveBeenCalled();
        expect(scene.add.circle).not.toHaveBeenCalled();
    });

    it("does nothing without an overheal", () => {
        active = ["overflow"];
        const e = enemy(10);
        const { scene } = cast([e]);
        expect(e.hit).not.toHaveBeenCalled();
        expect(scene.add.circle).not.toHaveBeenCalled();
    });

    it("pulses the overheal at enemies in radius only", () => {
        active = ["overflow"];
        overheal = 40;
        const near = enemy(radiusPx - 1);
        const far = enemy(radiusPx + 1);
        const { scene } = cast([near, far]);
        expect(near.hit).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({ power: (40 * damagePct) / 100, crit: false })
        );
        expect(far.hit).not.toHaveBeenCalled();
        expect(scene.tweens.add).toHaveBeenCalledOnce();
    });

    it("hits every in-range enemy even when a lethal hit removes one from the live group", () => {
        active = ["overflow"];
        overheal = 40;
        const list: ReturnType<typeof enemy>[] = [];
        const first = enemy(10);
        const second = enemy(20);
        first.hit.mockImplementation(() => {
            list.splice(list.indexOf(first), 1);
            first.active = false;
        });
        list.push(first, second);
        cast(list);
        expect(first.hit).toHaveBeenCalledOnce();
        expect(second.hit).toHaveBeenCalledOnce();
    });

    it("stacks with Swift Prayer: instant cast, still pulses", () => {
        active = ["swiftPrayer", "overflow"];
        overheal = 40;
        const near = enemy(10);
        const { heal } = cast([near]);
        expect(heal.windUpTime()).toBe(0);
        expect(near.hit).toHaveBeenCalledOnce();
    });

    it("cleanup destroys a live pulse ring", () => {
        active = ["overflow"];
        overheal = 40;
        const { heal, ring, scene } = cast([]);
        heal.cleanup();
        expect(scene.tweens.killTweensOf).toHaveBeenCalledWith(ring);
        expect(ring.destroy).toHaveBeenCalledOnce();
    });
});
