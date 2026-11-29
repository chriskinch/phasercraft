import { afterEach, describe, expect, it, vi } from "vitest";
import { AUGMENT_PARAMS } from "@/lib/augments";
import { hittable } from "@entities/Enemy/hittable.testutil";
import BattleStomp from "./BattleStomp";

vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

const augments = vi.hoisted(() => ({ active: [] as string[] }));
vi.mock("@helpers/playerAugments", () => ({ playerAugments: () => augments.active }));
vi.mock("@store", () => ({
    default: { getState: () => ({ game: { stats: { attack_power: 0 } } }) },
}));

// Aftershock (docs/specs/passives.md → Legendary): a second stomp 1 s later at
// 50% damage that stuns again. Constructor-free fake on the real prototype and
// a fake `scene.time` that fires delayed calls on demand.

function makeEnemy(x: number, ccMult = 1) {
    return {
        active: true,
        body: {
            position: {
                clone: () => ({
                    subtract: (p: { x: number; y: number }) => ({ x: x - p.x, y: -p.y }),
                }),
            },
        },
        ...hittable(),
        // Boss CC resistance lives in the effects layer: it scales the duration.
        effects: {
            apply: vi.fn((cfg: { durationMs: number }) => {
                enemyStuns.push(cfg.durationMs * ccMult);
            }),
        },
    };
}
let enemyStuns: number[] = [];

function setup(enemies: ReturnType<typeof makeEnemy>[]) {
    const timers: { delay: number; callback: () => void; remove: ReturnType<typeof vi.fn> }[] = [];
    const spell = Object.create(BattleStomp.prototype) as BattleStomp;
    Object.assign(spell, {
        spellType: "BattleStomp",
        type: "physical",
        range: 100,
        cap: 5,
        duration: 2,
        hasAnimation: true,
        aftershockTimers: [],
        emitters: [],
        vfxTimers: [],
        player: { alive: true, x: 0, y: 0, body: { position: { x: 0, y: 0 } } },
        scene: {
            enemies: { getChildren: () => enemies },
            time: {
                delayedCall: vi.fn((delay: number, callback: () => void) => {
                    const timer = { delay, callback, remove: vi.fn() };
                    timers.push(timer);
                    return timer;
                }),
            },
        },
    });
    vi.spyOn(spell, "setValue").mockReturnValue({ amount: 40, crit: false });
    const startAnimation = vi.spyOn(spell, "startAnimation").mockImplementation(() => {});
    return { spell, timers, startAnimation };
}

afterEach(() => {
    augments.active = [];
    enemyStuns = [];
    vi.restoreAllMocks();
});

describe("BattleStomp + Aftershock", () => {
    it("has the catalogue's placeholder numbers", () => {
        expect(AUGMENT_PARAMS.aftershock).toEqual({ delaySec: 1, damagePct: 50 });
    });

    it("stomps again 1 s later at 50% damage and stuns again", () => {
        augments.active = ["aftershock"];
        const near = makeEnemy(50);
        const { spell, timers, startAnimation } = setup([near]);

        spell.effect();
        expect(near.health.adjustValue).toHaveBeenCalledTimes(1);
        expect(near.health.adjustValue).toHaveBeenLastCalledWith(-40, "physical", false);
        expect(timers).toHaveLength(1);
        expect(timers[0]!.delay).toBe(1000);

        timers[0]!.callback();
        expect(near.health.adjustValue).toHaveBeenCalledTimes(2);
        expect(near.health.adjustValue).toHaveBeenLastCalledWith(-20, "physical", false);
        expect(near.effects.apply).toHaveBeenCalledTimes(2);
        expect(near.effects.apply).toHaveBeenLastCalledWith(
            expect.objectContaining({ id: "battle-stomp", durationMs: 2000 })
        );
        expect(startAnimation).toHaveBeenCalledTimes(1);
    });

    it("applies boss CC resistance to the re-stun", () => {
        augments.active = ["aftershock"];
        const boss = makeEnemy(50, 0.5);
        const { spell, timers } = setup([boss]);

        spell.effect();
        timers[0]!.callback();

        expect(enemyStuns).toEqual([1000, 1000]);
    });

    it("changes nothing when inactive", () => {
        const near = makeEnemy(50);
        const { spell, timers } = setup([near]);

        spell.effect();

        expect(timers).toHaveLength(0);
        expect(near.health.adjustValue).toHaveBeenCalledTimes(1);
    });

    it("stacks with Fault Line: the second stomp uses the widened radius and cap", () => {
        augments.active = ["aftershock", "faultLine"];
        const edge = makeEnemy(130); // outside 100, inside 140
        const pack = Array.from({ length: 8 }, (_, i) => makeEnemy(10 + i));
        const { spell, timers } = setup([edge, ...pack]);

        spell.effect();
        timers[0]!.callback();

        // 9 targets, cap 5 + 3 = 8: per-target 8/9 of the damage, halved again.
        expect(edge.health.adjustValue).toHaveBeenCalledTimes(2);
        expect(edge.health.adjustValue.mock.calls[1]![0]).toBeCloseTo(-40 * (8 / 9) * 0.5);
        expect(edge.effects.apply).toHaveBeenCalledTimes(2);
    });

    it("is not a cast: the second stomp spends nothing and emits nothing", () => {
        augments.active = ["aftershock"];
        const { spell, timers } = setup([makeEnemy(50)]);
        const emit = vi.fn();
        (spell.scene as unknown as { events: { emit: typeof emit } }).events = { emit };

        spell.effect();
        timers[0]!.callback();

        expect(emit).not.toHaveBeenCalled();
    });

    it("skips the second stomp once the player is dead, and cleanup removes the timer", () => {
        augments.active = ["aftershock"];
        const near = makeEnemy(50);
        const { spell, timers } = setup([near]);
        vi.spyOn(Object.getPrototypeOf(BattleStomp.prototype), "cleanup").mockImplementation(
            () => {}
        );

        spell.effect();
        spell.cleanup();
        spell.cleanup(); // idempotent
        expect(timers[0]!.remove).toHaveBeenCalledTimes(1);

        const dead = setup([near]);
        dead.spell.effect();
        (dead.spell.player as unknown as { alive: boolean }).alive = false;
        dead.timers[0]!.callback();
        expect(near.health.adjustValue).toHaveBeenCalledTimes(2); // 1 + 1 first stomps only
    });
});
