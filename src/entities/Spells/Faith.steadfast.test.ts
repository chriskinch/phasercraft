// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
vi.mock("./Spell", () => ({
    default: class {
        cleanup() {}
    },
}));
import Faith from "./Faith";
import { spellPreview } from "@/lib/spellValues";
import type Player from "@entities/Player/Player";
import type { PlayerStats } from "@/types/game";
import type { AugmentId } from "@/types/augments";

const STATS = {} as PlayerStats;
const PARAMS = { shieldPct: 30, shieldMaxHpPct: 10, rangePx: 200 };

// `overheal`: what the heal returns; `radianceShield`: shield Radiance adds during it.
function setup(
    augments: AugmentId[],
    hp: { value: number; max: number },
    { overheal = 0, radianceShield = 0 } = {}
) {
    let shield = 0;
    const target = {
        x: 0,
        y: 0,
        health: {
            stats: hp,
            adjustValue: vi.fn(() => {
                shield += radianceShield;
                return overheal;
            }),
        },
        boons: { registerHot: () => () => {} },
        shieldValue: () => shield,
        topUpShield: vi.fn((_pct: number, amount = Infinity) => {
            shield += amount;
        }),
    } as unknown as Player;
    const enemy = { x: 50, y: 0, alive: true, active: true, hit: vi.fn() };
    const spell = Object.assign(Object.create(Faith.prototype) as Faith, {
        spellType: "Faith",
        player: target,
        type: "heal",
        scene: { enemies: { getChildren: () => [enemy] } },
        setValue: () => ({ amount: 20, crit: false }),
        augmentParams: (id: AugmentId) => (augments.includes(id) ? PARAMS : null),
    });
    return { spell, target, enemy };
}

describe("Faith Steadfast", () => {
    it("each tick shields for 30% of its heal, capped at 10% max health", () => {
        const { spell, target } = setup(["steadfast"], { value: 10, max: 100 });
        spell.overTimeEffect(target);
        expect(target.topUpShield).toHaveBeenCalledWith(10, 6);
    });

    it("shields the rolled heal even when it overheals", () => {
        const { spell, target } = setup(["steadfast"], { value: 95, max: 100 }, { overheal: 15 });
        spell.overTimeEffect(target);
        expect(target.topUpShield).toHaveBeenCalledWith(10, 6);
    });

    it("counts Radiance's shield from the same tick, never shielding it twice", () => {
        const { spell, target } = setup(
            ["steadfast"],
            { value: 95, max: 100 },
            { overheal: 15, radianceShield: 4 }
        );
        spell.overTimeEffect(target);
        expect(target.topUpShield).toHaveBeenCalledWith(10, 2);
    });

    it("does nothing without Steadfast", () => {
        const { spell, target } = setup([], { value: 10, max: 100 });
        spell.overTimeEffect(target);
        expect(target.health.adjustValue).toHaveBeenCalledOnce();
        expect(target.topUpShield).not.toHaveBeenCalled();
    });

    it("stacks with Zeal: healing ticks shield, full-health damage ticks do not", () => {
        const hurt = setup(["zeal", "steadfast"], { value: 10, max: 100 });
        hurt.spell.overTimeEffect(hurt.target);
        expect(hurt.target.topUpShield).toHaveBeenCalledWith(10, 6);
        expect(hurt.enemy.hit).not.toHaveBeenCalled();
        const full = setup(["zeal", "steadfast"], { value: 100, max: 100 });
        full.spell.overTimeEffect(full.target);
        expect(full.enemy.hit).toHaveBeenCalledOnce();
        expect(full.target.topUpShield).not.toHaveBeenCalled();
    });
});

describe("Faith card", () => {
    it("notes Steadfast only when active", () => {
        const notes = (a: AugmentId[]) =>
            spellPreview("Faith", 1, STATS, STATS, "mana", undefined, {}, a).notes.join(" ");
        expect(notes(["steadfast"])).toMatch(/shields for 30%/);
        expect(notes([])).not.toMatch(/shields for/);
    });
});
