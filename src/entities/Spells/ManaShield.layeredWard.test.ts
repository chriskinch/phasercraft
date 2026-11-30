// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
vi.mock("./Spell", () => ({
    default: class {
        cleanup() {}
    },
}));
import { EventEmitter } from "node:events";
import ManaShield from "./ManaShield";
import { spellPreview } from "@/lib/spellValues";
import { resolvePassives } from "@/lib/passives";
import { ABILITY_SLOTS } from "@/types/game";
import type { PassiveType, PlayerStats, SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import type Player from "@entities/Player/Player";
import type { AugmentId } from "@/types/augments";

const AMOUNT = 100;

// A shield that breaks (emits shield:depleted) the way Shield does at 0.
function setup(augments: AugmentId[]) {
    const emitter = new EventEmitter();
    let value = 0;
    const shield = {
        getValue: () => value,
        on: vi.fn(),
        off: vi.fn(),
        once: (event: string, fn: () => void, ctx: object) => emitter.once(event, fn.bind(ctx)),
        adjustValue: vi.fn((adj: number) => {
            value += adj;
            if (value <= 0) emitter.emit("shield:depleted");
        }),
    };
    const hit = (damage: number) => shield.adjustValue(-Math.min(damage, value));
    const target = { shield } as unknown as Player;
    const end = vi.fn();
    const spell = Object.assign(Object.create(ManaShield.prototype) as ManaShield, {
        setVisible: vi.fn(),
        setValue: () => ({ amount: AMOUNT, crit: false }),
        augmentParams: (id: AugmentId) =>
            augments.includes(id) ? { charges: 2, absorbReductionPct: 40, blastPct: 100 } : null,
        end,
    });
    return { spell, target, hit, end, value: () => value };
}

describe("ManaShield Layered Ward", () => {
    it("holds 2 charges: the second shield rises when the first breaks", () => {
        const { spell, target, hit, end, value } = setup(["layeredWard"]);
        spell.effect(target);
        expect(value()).toBe(AMOUNT);
        hit(AMOUNT);
        expect(value()).toBe(AMOUNT);
        expect(end).not.toHaveBeenCalled();
        hit(AMOUNT);
        expect(value()).toBe(0);
        expect(end).toHaveBeenCalledOnce();
    });

    it("only one layer is up at a time (no double count)", () => {
        const { spell, target, value } = setup(["layeredWard"]);
        spell.effect(target);
        expect(value()).toBe(AMOUNT);
        expect(target.shield.adjustValue).toHaveBeenCalledTimes(1);
    });

    it("is a single shield without the augment", () => {
        const { spell, target, hit, end, value } = setup([]);
        spell.effect(target);
        hit(AMOUNT);
        expect(value()).toBe(0);
        expect(end).toHaveBeenCalledOnce();
    });

    it("stacks with Shatterguard: both augments read independently", () => {
        const { spell, target, hit, end } = setup(["layeredWard", "shatterguard"]);
        spell.effect(target);
        hit(AMOUNT);
        expect(end).not.toHaveBeenCalled();
        hit(AMOUNT);
        expect(end).toHaveBeenCalledOnce();
    });
});

const slots = (...ids: SpellType[]): (SpellType | null)[] => [
    ...ids,
    ...Array<null>(ABILITY_SLOTS - ids.length).fill(null),
];
const input = (spells: SpellType[], passives: PassiveType[]) => ({
    character: "Mage" as PlayerName,
    ascension: null,
    abilityLoadout: slots(...spells),
    passiveLoadout: passives,
    learnedPassives: passives,
});

describe("Layered Ward gating and card", () => {
    const stats = {} as PlayerStats;
    const row = (p: ReturnType<typeof spellPreview>, label: string) =>
        p.rows.find((r) => r.label === label)?.value;

    it("is active with Barrier equipped and Shatterguard alongside", () => {
        const { augments } = resolvePassives(
            input(["ManaShield"], ["LayeredWard", "Shatterguard"])
        );
        expect(augments).toContain("layeredWard");
        expect(augments).toContain("shatterguard");
    });

    it("is inactive without Barrier in the loadout", () => {
        const { augments } = resolvePassives(input(["Fireball"], ["LayeredWard"]));
        expect(augments).not.toContain("layeredWard");
    });

    it("the card shows the charges only when active (card == combat)", () => {
        const on = resolvePassives(input(["ManaShield"], ["LayeredWard"])).augments;
        expect(
            row(
                spellPreview("ManaShield", 1, stats, stats, "mana", undefined, undefined, on),
                "Charges"
            )
        ).toBe(2);
        expect(row(spellPreview("ManaShield", 1, stats), "Charges")).toBeUndefined();
    });
});
