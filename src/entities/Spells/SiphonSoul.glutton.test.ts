import { describe, expect, it, vi } from "vitest";
vi.mock("./Spell", () => ({ default: class {} }));
import SiphonSoul from "./SiphonSoul";
import Player from "@entities/Player/Player";
import { spellPreview } from "@/lib/spellValues";
import type { PlayerStats } from "@/types/game";
import type { AugmentId } from "@/types/augments";

const PARAMS = { shieldMaxHpPct: 20 };

// A player at `value`/100 HP whose heal overflows past max, with a real shield seam.
function setup(augments: AugmentId[], value: number, shield = 0) {
    const pool = { value: shield };
    const max = 100;
    const player = {
        health: {
            stats: { value, max },
            adjustValue: vi.fn((amount: number) => Math.max(0, value + amount - max)),
        },
        shield: { getValue: () => pool.value, setValue: (v: number) => (pool.value = v) },
        hasShield: () => pool.value > 0,
        shieldValue: () => pool.value,
        topUpShield: Player.prototype.topUpShield,
    };
    const spell = Object.assign(Object.create(SiphonSoul.prototype) as SiphonSoul, {
        spellType: "SiphonSoul",
        player,
        augmentParams: (id: AugmentId) => (augments.includes(id) ? PARAMS : null),
    });
    return { spell, pool };
}

describe("SiphonSoul Glutton", () => {
    it("turns a particle's overheal into a shield", () => {
        const { spell, pool } = setup(["glutton"], 95);
        spell.healParticle(15); // 10 overheal
        expect(pool.value).toBe(10);
    });

    it("caps the shield at 20% max health across particles", () => {
        const { spell, pool } = setup(["glutton"], 100);
        for (let i = 0; i < 5; i++) spell.healParticle(8);
        expect(pool.value).toBe(20);
    });

    it("never lowers a bigger shield", () => {
        const { spell, pool } = setup(["glutton"], 100, 35);
        spell.healParticle(10);
        expect(pool.value).toBe(35);
    });

    it("adds no shield without an overheal", () => {
        const { spell, pool } = setup(["glutton"], 50);
        spell.healParticle(10);
        expect(pool.value).toBe(0);
    });

    it("does nothing when inactive", () => {
        const { spell, pool } = setup([], 100);
        spell.healParticle(10);
        expect(pool.value).toBe(0);
    });

    it("stacks with Soul Tether: Tether does not disturb the shield conversion", () => {
        const { spell, pool } = setup(["glutton", "soulTether"], 100);
        spell.healParticle(10);
        expect(pool.value).toBe(10);
    });

    it("counts shield an earlier overheal hook made, so one overheal converts once", () => {
        const { spell, pool } = setup(["glutton"], 100);
        const adjust = spell.player.health.adjustValue as ReturnType<typeof vi.fn>;
        adjust.mockImplementation(() => {
            pool.value += 6; // an earlier hook shielded 6 of the 10 overheal
            return 10;
        });
        spell.healParticle(10);
        expect(pool.value).toBe(10);
    });
});

describe("SiphonSoul card", () => {
    it("notes Glutton only when active", () => {
        const on = spellPreview(
            "SiphonSoul",
            1,
            {} as PlayerStats,
            undefined,
            "mana",
            undefined,
            {},
            ["glutton"]
        );
        const off = spellPreview("SiphonSoul", 1, {} as PlayerStats);
        expect(on.notes.join(" ")).toContain("Overheal becomes a shield, up to 20% max health");
        expect(off.notes.join(" ")).not.toContain("shield");
    });
});
