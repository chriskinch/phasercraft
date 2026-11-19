// @vitest-environment node
import { describe, it, expect } from "vitest";
import { KillLedger, PLAYER_CREDIT, diedWith, snapshotBane } from "./death";
import type { DeathContext } from "./death";
import type { EffectDefinition } from "@entities/Effects/effectDefs";
import type { ActiveDot } from "@entities/UI/Banes";

const dot = (kind: ActiveDot["kind"], source: ActiveDot["source"] = "player"): ActiveDot => ({
    kind,
    source,
    stacks: 1,
    damagePerTick: 10,
    intervalMs: 500,
    remainingMs: 1000,
    remainingDamage: 20,
});

const context = (over: Partial<DeathContext> = {}): DeathContext => ({
    id: "id",
    x: 0,
    y: 0,
    key: "fungant",
    bestiaryId: "fungant",
    combat_type: "melee",
    level: 1,
    stats: {
        damage: 1,
        speed: 1,
        range: 1,
        attack_speed: 1,
        health_max: 1,
        health_regen_rate: 1,
    },
    sprite_scale: 2,
    scale: 1,
    boss: false,
    minion: false,
    banes: [],
    dots: [],
    marks: [],
    killer: "player",
    killedBy: [],
    ...over,
});

describe("KillLedger (#701)", () => {
    it("credits the player when no hit named its source", () => {
        expect(new KillLedger().creditAt(0)).toBe(PLAYER_CREDIT);
    });

    it("credits the last named hit while health is unchanged since", () => {
        const ledger = new KillLedger();
        const burn = { killer: "player" as const, tags: ["burn"] };
        ledger.record(burn, 0);
        expect(ledger.creditAt(0)).toBe(burn);
    });

    it("falls back to the player once later unnamed damage moved health", () => {
        const ledger = new KillLedger();
        ledger.record({ killer: "enemy", tags: ["death-blast"] }, 40);
        expect(ledger.creditAt(0)).toBe(PLAYER_CREDIT);
    });

    it("an unnamed hit clears the previous credit", () => {
        const ledger = new KillLedger();
        ledger.record({ killer: "minion", tags: [] }, 0);
        ledger.record(undefined, 0);
        expect(ledger.creditAt(0)).toBe(PLAYER_CREDIT);
    });
});

describe("diedWith (#701)", () => {
    it("reads DoTs and banes from the snapshot by kind", () => {
        const ctx = context({
            dots: [dot("burn", "enemy")],
            banes: [{ name: "frostbolt", kind: "slow", stun: false, frozen: false }],
        });
        expect(diedWith(ctx, "burn")).toBe(true);
        expect(diedWith(ctx, "slow")).toBe(true);
        expect(diedWith(ctx, "poison")).toBe(false);
    });
});

describe("snapshotBane", () => {
    it("copies the tags, not the live effect", () => {
        const def: EffectDefinition = { id: "battle-stomp", polarity: "debuff", cc: "stun" };
        expect(snapshotBane({ def, source: {} })).toEqual({
            name: "battle-stomp",
            kind: undefined,
            cc: "stun",
            stun: true,
            frozen: false,
        });
    });

    it("counts a frozen effect as stunned", () => {
        const def: EffectDefinition = { id: "petrify", polarity: "debuff", cc: "frozen" };
        expect(snapshotBane({ def, source: undefined })).toMatchObject({
            stun: true,
            frozen: true,
        });
    });
});
