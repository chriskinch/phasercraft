import { afterEach, describe, expect, it, vi } from "vitest";
import store from "@store";
import { loadGame } from "@store/gameReducer";
import { ABILITY_SLOTS } from "@/types/game";
import type { PassiveType, SpellType } from "@/types/game";
import { hittable } from "@entities/Enemy/hittable.testutil";
import Whirlwind from "./Whirlwind";

vi.mock("@entities/Weapons/Projectile", () => ({ default: vi.fn() }));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

// Lacerate (#934): each Whirlwind hit adds one stack of the shared enemy bleed
// (`group` stacking, cap 5). Real store; fake enemy with a small stacking
// banes seam (dots/applyDot) and a fake clock for Cyclone's spins.

const slots = <T>(...ids: (T | null)[]): (T | null)[] => [
    ...ids,
    ...Array<null>(ABILITY_SLOTS - ids.length).fill(null),
];

function setup(passives: PassiveType[], loadout: SpellType[] = ["Whirlwind"]) {
    store.dispatch(
        loadGame({
            level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 },
            character: "Warrior",
            currentArea: "forest",
            learnedSpells: { Whirlwind: 1, Enrage: 1 },
            abilityLoadout: slots<SpellType>(...loadout),
            learnedPassives: passives,
            passiveLoadout: slots<PassiveType>(...passives),
            passiveScrolls: {},
        })
    );
}

function makeEnemy(x: number) {
    let stacks = 0;
    const banes = {
        dots: vi.fn(() => (stacks ? [{ kind: "bleed", source: "player", stacks }] : [])),
        applyDot: vi.fn(() => {
            stacks = Math.min(stacks + 1, 5);
        }),
    };
    return {
        active: true,
        body: {
            position: {
                clone: () => ({
                    subtract: (p: { x: number; y: number }) => ({ x: x - p.x, y: -p.y }),
                }),
            },
        },
        banes,
        ...hittable(),
    };
}

function makeSpell(enemies: ReturnType<typeof makeEnemy>[]) {
    const timers: { delay: number; callback: () => void; repeat: number; left: number }[] = [];
    const time = {
        addEvent: vi.fn((cfg: { delay: number; repeat: number; callback: () => void }) => {
            const t = {
                ...cfg,
                left: cfg.repeat,
                getRepeatCount: () => t.left,
                remove: vi.fn(),
            };
            timers.push(t);
            return t;
        }),
    };
    const runTimers = () => {
        for (const t of timers) {
            while (t.left >= 0) {
                t.callback();
                t.left--;
            }
        }
    };
    const spell = Object.create(Whirlwind.prototype) as Whirlwind;
    Object.assign(spell, {
        spellType: "Whirlwind",
        type: "physical",
        range: 120,
        cap: 5,
        hasAnimation: false,
        spinTimers: [],
        player: { alive: true, x: 0, y: 0, body: { position: { x: 0, y: 0 } } },
        scene: { enemies: { getChildren: () => enemies }, time },
    });
    vi.spyOn(spell, "setValue").mockReturnValue({ amount: 30, crit: false });
    return { spell, runTimers };
}

afterEach(() => vi.restoreAllMocks());

describe("Whirlwind + Lacerate", () => {
    it("each hit adds one player bleed stack to every enemy hit, none out of range", () => {
        setup(["Lacerate"]);
        const near = makeEnemy(50);
        const far = makeEnemy(200);
        const { spell } = makeSpell([near, far]);

        spell.effect();

        expect(near.banes.applyDot).toHaveBeenCalledTimes(1);
        expect(near.banes.applyDot).toHaveBeenCalledWith({ kind: "bleed", source: "player" });
        expect(far.banes.applyDot).not.toHaveBeenCalled();
    });

    it("stacks cap at 5", () => {
        setup(["Lacerate"]);
        const near = makeEnemy(50);
        const { spell } = makeSpell([near]);

        for (let i = 0; i < 8; i++) spell.spin();

        expect(near.banes.applyDot).toHaveBeenCalledTimes(5);
        expect(near.banes.dots()[0]!.stacks).toBe(5);
    });

    it("does nothing without Lacerate", () => {
        setup([]);
        const near = makeEnemy(50);
        const { spell } = makeSpell([near]);

        spell.effect();

        expect(near.hit).toHaveBeenCalledTimes(1);
        expect(near.banes.applyDot).not.toHaveBeenCalled();
    });

    it("is inactive when Whirlwind is not equipped", () => {
        setup(["Lacerate"], []);
        const near = makeEnemy(50);
        const { spell } = makeSpell([near]);

        spell.effect();

        expect(near.banes.applyDot).not.toHaveBeenCalled();
    });

    it("with Cyclone, 3 spins = 3 bleed stacks per cast", () => {
        setup(["Lacerate", "Cyclone"]);
        const near = makeEnemy(50);
        const { spell, runTimers } = makeSpell([near]);

        spell.effect();
        runTimers();

        expect(near.hit).toHaveBeenCalledTimes(3);
        expect(near.banes.applyDot).toHaveBeenCalledTimes(3);
        expect(near.banes.dots()[0]!.stacks).toBe(3);
    });
});
