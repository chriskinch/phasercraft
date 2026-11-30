import { beforeEach, describe, expect, it, vi } from "vitest";
import { Events } from "phaser";
import { augmentParams, hasAugment, AUGMENT_PARAMS } from "@/lib/augments";
import type { AugmentId } from "@/types/augments";
import Shield from "@entities/Resources/Shield";
import Player from "@entities/Player/Player";
import ManaShield from "./ManaShield";

// Shatterguard (#929, docs/specs/passives.md → Legendary): Barrier absorbs
// 40% less, and when it breaks it deals 100% of what it absorbed to nearby
// enemies. Phaser mocked at the entity seam; a real Shield and the real
// `Player.takeDamage` so "shield:absorbed" / "shield:depleted" fire as in game.

let active: AugmentId[] = [];
const ROLL = 100;

vi.mock("@helpers/playerAugments", () => ({ playerAugments: () => active }));
vi.mock("@helpers/targetVector", () => ({
    default: (_from: unknown, to: { dist: number }) => ({ range: to.dist }),
}));
vi.mock("@entities/Enemy/events", () => ({ spellSource: (s: string) => s }));
vi.mock("./Spell", () => ({
    default: class {
        spellType = "ManaShield";
        player: unknown;
        scene: unknown;
        constructor(config: { scene: unknown; player: unknown }) {
            this.scene = config.scene;
            this.player = config.player;
        }
        setTint() {
            return this;
        }
        setAlpha() {
            return this;
        }
        setVisible() {
            return this;
        }
        hasAugment(id: AugmentId) {
            return hasAugment(active, id);
        }
        augmentParams(id: AugmentId) {
            return augmentParams(active, id);
        }
        setValue() {
            return { amount: ROLL, crit: false };
        }
        setCooldown() {
            return "cooldown";
        }
        monitorSpell() {}
        cleanup() {}
    },
}));

function makeShield(value = 0): Shield {
    const bar = () => ({ setVisible: vi.fn() });
    const shield = Object.assign(
        Object.create(Shield.prototype) as Shield,
        new Events.EventEmitter(),
        {
            stats: { value, max: 1000, missing: 1000 - value },
            bars: { current: bar(), background: bar() },
            setVisible: vi.fn(),
            fillBar: vi.fn(),
        }
    );
    shield.on("change", shield.onChangeHandler, shield);
    return shield;
}

const enemy = (dist: number) => ({ dist, health: {}, active: true, hit: vi.fn() });

function setup(enemies: ReturnType<typeof enemy>[], shieldValue = 0) {
    const shield = makeShield(shieldValue);
    const player = Object.create(Player.prototype) as Player;
    Object.assign(player, {
        x: 10,
        y: 20,
        shield,
        health: { adjustValue: vi.fn() },
    });
    const ring = {
        setStrokeStyle: vi.fn().mockReturnThis(),
        setFillStyle: vi.fn().mockReturnThis(),
        setDepth: vi.fn().mockReturnThis(),
        destroy: vi.fn(),
    };
    const scene = {
        enemies: { getChildren: () => enemies },
        add: { circle: vi.fn(() => ring) },
        tweens: { add: vi.fn(), killTweensOf: vi.fn() },
    };
    const spell = new ManaShield({ scene, player } as never);
    const end = vi.spyOn(spell, "end");
    const cast = () => spell.effect(player);
    const hit = (damage: number) => player.takeDamage(damage);
    return { spell, shield, player, scene, ring, end, cast, hit };
}

beforeEach(() => {
    active = [];
});

describe("Shatterguard", () => {
    const { absorbReductionPct, blastPct, radiusPx } = AUGMENT_PARAMS.shatterguard;
    const reduced = ROLL * (1 - absorbReductionPct / 100);

    it("absorbs ×0.6 while active", () => {
        active = ["shatterguard"];
        const { shield, cast } = setup([]);
        cast();
        expect(shield.getValue()).toBe(reduced);
    });

    it("on break, every enemy within the radius takes 100% of the absorbed damage", () => {
        active = ["shatterguard"];
        const near = enemy(radiusPx - 1);
        const far = enemy(radiusPx + 1);
        const { cast, hit, end, scene } = setup([near, far]);
        cast();
        hit(25);
        expect(near.hit).not.toHaveBeenCalled(); // not broken yet
        hit(500); // breaks: only the layer's 60 was absorbed
        expect(near.hit).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({
                power: (reduced * blastPct) / 100,
                type: "magic",
                crit: false,
                source: "ManaShield",
            })
        );
        expect(far.hit).not.toHaveBeenCalled();
        expect(end).toHaveBeenCalledOnce();
        expect(scene.add.circle).toHaveBeenCalledOnce();
    });

    it("counts only Barrier's own absorb, never another source's shield", () => {
        active = ["shatterguard"];
        const near = enemy(10);
        // 40 of shield already up (e.g. Stonehide); a Radiance-style top-up of
        // 30 lands mid-barrier: neither counts toward the blast.
        const { cast, hit, shield } = setup([near], 40);
        cast();
        shield.adjustValue(30);
        hit(40 + reduced + 30);
        expect(near.hit).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({ power: (reduced * blastPct) / 100 })
        );
    });

    it("hits every in-range enemy even when a lethal hit removes one from the live group", () => {
        active = ["shatterguard"];
        const list: ReturnType<typeof enemy>[] = [];
        const first = enemy(10);
        const second = enemy(20);
        first.hit.mockImplementation(() => {
            list.splice(list.indexOf(first), 1);
            first.active = false;
        });
        list.push(first, second);
        const { cast, hit } = setup(list);
        cast();
        hit(reduced);
        expect(first.hit).toHaveBeenCalledOnce();
        expect(second.hit).toHaveBeenCalledOnce();
    });

    it("no change when inactive: full absorb, no blast, the barrier still ends", () => {
        const near = enemy(10);
        const { shield, cast, hit, end, scene } = setup([near]);
        cast();
        expect(shield.getValue()).toBe(ROLL);
        hit(ROLL);
        expect(near.hit).not.toHaveBeenCalled();
        expect(scene.add.circle).not.toHaveBeenCalled();
        expect(end).toHaveBeenCalledOnce();
    });

    it("uses the augments read at the cast (a swap applies on the next cast)", () => {
        const near = enemy(10);
        const { shield, cast, hit } = setup([near]);
        cast(); // cast without it: full layer, no blast armed
        active = ["shatterguard"];
        hit(ROLL);
        expect(near.hit).not.toHaveBeenCalled();
        cast(); // next cast reads it
        expect(shield.getValue()).toBe(reduced);
        hit(reduced);
        expect(near.hit).toHaveBeenCalledOnce();
    });

    it("stacks with Layered Ward: two shields, two blasts, cooldown after the last", () => {
        active = ["shatterguard", "layeredWard"];
        const near = enemy(10);
        const { spell, cast, hit, shield, end } = setup([near]);
        const cooldown = vi.spyOn(spell as unknown as { setCooldown(): unknown }, "setCooldown");
        cast();
        expect(shield.getValue()).toBe(reduced); // each charge is a ×0.6 layer
        hit(reduced); // first charge breaks and blasts; the second rises
        expect(near.hit).toHaveBeenCalledOnce();
        expect(shield.getValue()).toBe(reduced);
        expect(end).not.toHaveBeenCalled();
        expect(cooldown).not.toHaveBeenCalled();
        hit(500); // second charge breaks and blasts; the barrier ends
        expect(near.hit).toHaveBeenCalledTimes(2);
        for (const [event] of near.hit.mock.calls)
            expect(event).toMatchObject({ power: (reduced * blastPct) / 100 });
        expect(end).toHaveBeenCalledOnce();
        expect(cooldown).toHaveBeenCalledOnce();
        expect(shield.listenerCount("shield:absorbed")).toBe(0);
    });

    it("cleanup() detaches the layer and destroys live blast rings (idempotent)", () => {
        active = ["shatterguard"];
        const near = enemy(10);
        const { spell, cast, hit, shield, ring, scene, end } = setup([near]);
        cast();
        hit(reduced); // blast ring playing
        cast(); // a layer up
        spell.cleanup();
        spell.cleanup();
        expect(scene.tweens.killTweensOf).toHaveBeenCalledExactlyOnceWith(ring);
        expect(ring.destroy).toHaveBeenCalledOnce();
        expect(shield.listenerCount("shield:absorbed")).toBe(0);
        expect(shield.listenerCount("shield:depleted")).toBe(0);
        end.mockClear();
        shield.setValue(0);
        expect(end).not.toHaveBeenCalled();
    });
});
