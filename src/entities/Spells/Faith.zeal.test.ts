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
const enemy = (x: number, extra: Record<string, unknown> = {}) => ({
    x,
    y: 0,
    alive: true,
    active: true,
    hit: vi.fn(),
    ...extra,
});

function setup(augments: AugmentId[], hp: { value: number; max: number }, enemies = [enemy(50)]) {
    const target = {
        x: 0,
        y: 0,
        health: { stats: hp, adjustValue: vi.fn(() => 0) },
        boons: { registerHot: () => () => {} },
        shieldValue: () => 0,
        topUpShield: vi.fn(),
    } as unknown as Player;
    const spell = Object.assign(Object.create(Faith.prototype) as Faith, {
        spellType: "Faith",
        player: target,
        type: "heal",
        scene: { enemies: { getChildren: () => enemies } },
        setValue: () => ({ amount: 20, crit: true }),
        augmentParams: (id: AugmentId) =>
            augments.includes(id)
                ? id === "steadfast"
                    ? { shieldPct: 30, shieldMaxHpPct: 10 }
                    : { rangePx: 200 }
                : null,
    });
    return { spell, target, enemies };
}

describe("Faith with Zeal", () => {
    it("a tick at full HP damages the nearest enemy instead of healing", () => {
        const far = enemy(300);
        const near = enemy(40);
        const { spell, target } = setup(["zeal"], { value: 100, max: 100 }, [far, near]);
        spell.overTimeEffect(target);
        expect(target.health.adjustValue).not.toHaveBeenCalled();
        expect(far.hit).not.toHaveBeenCalled();
        expect(near.hit).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({ power: 20, type: "magic", crit: true })
        );
    });

    it("skips dead and inactive enemies, and does nothing with none (no heal either)", () => {
        const dead = enemy(10, { alive: false });
        const idle = enemy(20, { active: false });
        const live = enemy(90);
        const a = setup(["zeal"], { value: 100, max: 100 }, [dead, idle, live]);
        a.spell.overTimeEffect(a.target);
        expect(live.hit).toHaveBeenCalledOnce();
        expect(dead.hit).not.toHaveBeenCalled();
        expect(idle.hit).not.toHaveBeenCalled();
        const b = setup(["zeal"], { value: 100, max: 100 }, []);
        b.spell.overTimeEffect(b.target);
        expect(b.target.health.adjustValue).not.toHaveBeenCalled();
    });

    it("ignores enemies beyond the range: nothing happens", () => {
        const out = enemy(201);
        const { spell, target } = setup(["zeal"], { value: 100, max: 100 }, [out]);
        spell.overTimeEffect(target);
        expect(out.hit).not.toHaveBeenCalled();
        expect(target.health.adjustValue).not.toHaveBeenCalled();
        const edge = enemy(200);
        const b = setup(["zeal"], { value: 100, max: 100 }, [edge]);
        b.spell.overTimeEffect(b.target);
        expect(edge.hit).toHaveBeenCalledOnce();
    });

    it("below full HP the tick heals as normal", () => {
        const { spell, target, enemies } = setup(["zeal"], { value: 99, max: 100 });
        spell.overTimeEffect(target);
        expect(target.health.adjustValue).toHaveBeenCalledExactlyOnceWith(20, "heal", true);
        expect(enemies[0]!.hit).not.toHaveBeenCalled();
    });

    it("without Zeal a full-HP tick still heals and never hits", () => {
        const { spell, target, enemies } = setup([], { value: 100, max: 100 });
        spell.overTimeEffect(target);
        expect(target.health.adjustValue).toHaveBeenCalledOnce();
        expect(enemies[0]!.hit).not.toHaveBeenCalled();
    });

    it("stacks with Steadfast: Zeal's behaviour is unchanged when both are active", () => {
        const full = setup(["zeal", "steadfast"], { value: 100, max: 100 });
        full.spell.overTimeEffect(full.target);
        expect(full.enemies[0]!.hit).toHaveBeenCalledOnce();
        expect(full.target.health.adjustValue).not.toHaveBeenCalled();
        const hurt = setup(["zeal", "steadfast"], { value: 10, max: 100 });
        hurt.spell.overTimeEffect(hurt.target);
        expect(hurt.target.health.adjustValue).toHaveBeenCalledOnce();
        expect(hurt.enemies[0]!.hit).not.toHaveBeenCalled();
    });
});

describe("Faith card", () => {
    const notes = (augments: AugmentId[]) =>
        spellPreview("Faith", 1, STATS, STATS, "mana", undefined, {}, augments).notes;
    it("notes Zeal only when active", () => {
        expect(notes(["zeal"]).join(" ")).toMatch(/within 200 px/);
        expect(notes([]).join(" ")).not.toMatch(/within 200 px/);
    });
});
