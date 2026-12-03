import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Events } from "phaser";
import RaiseUndead, { GRAVE_BURST_MS } from "./RaiseUndead";
import Corpses from "@entities/Enemy/Corpses";
import type { DeathContext } from "@entities/Enemy/death";
import type Minion from "@entities/Minion/Minion";
import type { MinionEnd } from "@entities/Minion/Minion";
import type { MinionSummon } from "@entities/Minion/Allies";
import { applySummonAugments } from "@entities/Minion/minionAugments";
import { AUGMENT_PARAMS } from "@/lib/augments";
import { resolvePassives } from "@/lib/passives";
import { SPELL_VALUES, graveBurstDamage, spellPreview } from "@/lib/spellValues";
import { spellDefDefaults } from "@/types/game";
import type { SpellType } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import type { AugmentId } from "@/types/augments";
import type { Scene } from "phaser";

// Grave Burst (#964, docs/specs/passives.md → Legendary): a Raise Undead
// minion whose lifespan ends explodes, dealing 50% of its max health to every
// enemy within 80 px of it. Phaser is mocked at the entity seam: a real corpse
// registry, the scene's allied group a stub handing out fake minions (stats
// through the real summon hook, as Allies does), and the active augments the
// test's, read through the real Spell hook.

let active: AugmentId[] = [];
vi.mock("@helpers/playerAugments", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@helpers/playerAugments")>()),
    playerAugments: () => active,
}));

type FakeMinion = Minion & Events.EventEmitter;
type FakeEnemy = {
    x: number;
    y: number;
    active: boolean;
    health: object;
    hit: ReturnType<typeof vi.fn>;
};

const { damagePct, radiusPx } = AUGMENT_PARAMS.graveBurst;

const context = (over: Partial<DeathContext> = {}): DeathContext =>
    ({
        id: "dead",
        x: 120,
        y: 80,
        key: "baby-ghoul",
        bestiaryId: "baby-ghoul",
        combat_type: "melee",
        level: 1,
        stats: {
            damage: 40,
            speed: 150,
            range: 30,
            attack_speed: 1.5,
            health_max: 200,
            health_regen_rate: 2,
            health_regen_value: 10,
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
    }) as DeathContext;

const registries: Corpses[] = [];
afterEach(() => {
    registries.splice(0).forEach((registry) => registry.cleanup());
});

beforeEach(() => {
    active = [];
});

const enemy = (x: number, y: number): FakeEnemy => ({
    x,
    y,
    active: true,
    health: {},
    hit: vi.fn(),
});

function make(enemies: FakeEnemy[] = []) {
    const events = new Events.EventEmitter();
    const rings: { destroy: ReturnType<typeof vi.fn>; x: number; y: number }[] = [];
    const scene = {
        events,
        enemies: { getChildren: () => enemies },
        time: { delayedCall: vi.fn(() => ({ remove: vi.fn() })) },
        add: {
            circle: vi.fn((x: number, y: number) => {
                const ring = {
                    x,
                    y,
                    setStrokeStyle: vi.fn().mockReturnThis(),
                    setFillStyle: vi.fn().mockReturnThis(),
                    setDepth: vi.fn().mockReturnThis(),
                    destroy: vi.fn(),
                };
                rings.push(ring);
                return ring;
            }),
        },
        tweens: { add: vi.fn(), killTweensOf: vi.fn() },
        allies: { summon: vi.fn() },
    };
    const minions: FakeMinion[] = [];
    // As Allies.summon: the summon hook (Grave Pact, Rootbound) resolves the
    // definition; the minion stands where it was summoned.
    scene.allies.summon.mockImplementation((summon: MinionSummon, at: { x: number; y: number }) => {
        const { stats, duration } = applySummonAugments(summon, () => active);
        const minion = new Events.EventEmitter();
        Object.assign(minion, {
            alive: true,
            x: at.x,
            y: at.y,
            stats,
            duration,
            monster: { setTint: vi.fn() },
        });
        minions.push(minion as FakeMinion);
        return minion;
    });
    const registry = Corpses.for(scene as unknown as Scene);
    registries.push(registry);
    const health = { getValue: () => 50, stats: { max: 100 }, adjustValue: vi.fn() };
    const resource = { name: "mana", adjustValue: vi.fn(), off: vi.fn(), getValue: () => 100 };
    const player = { x: 0, y: 0, alive: true, stats: { speed: 100 }, resource, health };
    const spell = Object.create(RaiseUndead.prototype) as RaiseUndead;
    Object.assign(spell, {
        ...spellDefDefaults("RaiseUndead"),
        spellType: "RaiseUndead",
        scene,
        player,
        slotState: "primary",
        level: 1,
        typedCost: 50,
        hasAnimation: false,
        enabled: true,
        button: {
            setEnabled: vi.fn(),
            setEvents: vi.fn(),
            out: vi.fn(),
            hideCooldown: vi.fn(),
            showCooldown: vi.fn(),
            setCooldownText: vi.fn(),
            cleanup: vi.fn(),
            primedTint: vi.fn(),
            clearPrimed: vi.fn(),
        },
    });
    spell.applyLevel();
    const corpse = (ctx = context()) => registry.add(ctx, vi.fn());
    const raise = (ctx = context()) => spell.effect(corpse(ctx));
    return { spell, scene, player, minions, rings, raise };
}

// The minion's lifespan ends (Minion.perish: not alive, then "minion:dead").
const end = (minion: FakeMinion, how: MinionEnd = "expired") => {
    minion.alive = false;
    minion.emit("minion:dead", minion, how);
};

// The corpse's health (200) x the stat share (50%) = 100 max health.
const MINION_HP = 200 * SPELL_VALUES.RaiseUndead.statShare;
const BURST = (MINION_HP * damagePct) / 100;

describe("Grave Burst", () => {
    it("has the placeholder numbers, through the shared helper", () => {
        expect(AUGMENT_PARAMS.graveBurst).toEqual({ damagePct: 50, radiusPx: 80 });
        expect(graveBurstDamage(100, AUGMENT_PARAMS.graveBurst)).toBe(50);
    });

    it("does nothing while inactive: no hit, no ring", () => {
        const near = enemy(120, 80);
        const { minions, raise, scene } = make([near]);
        raise();
        end(minions[0]!);
        expect(near.hit).not.toHaveBeenCalled();
        expect(scene.add.circle).not.toHaveBeenCalled();
    });

    it("an expiring minion hits each enemy within 80 px of it for 50% of its max health", () => {
        active = ["graveBurst"];
        // Around the minion at (120, 80), not the player at (0, 0).
        const near = enemy(120 + radiusPx - 1, 80);
        const far = enemy(120, 80 + radiusPx + 1);
        const byPlayer = enemy(0, 0);
        const { minions, raise, rings } = make([near, far, byPlayer]);
        raise();
        end(minions[0]!);
        expect(near.hit).toHaveBeenCalledExactlyOnceWith({
            power: BURST,
            type: "magic",
            crit: false,
            source: { kind: "spell", id: "RaiseUndead" },
        });
        expect(far.hit).not.toHaveBeenCalled();
        expect(byPlayer.hit).not.toHaveBeenCalled();
        expect(rings).toHaveLength(1);
        expect(rings[0]).toMatchObject({ x: 120, y: 80 });
    });

    it("scales with the minion's own max health (its stat share)", () => {
        active = ["graveBurst"];
        const near = enemy(120, 80);
        const { minions, raise } = make([near]);
        raise(context({ stats: { ...context().stats, health_max: 400 } }));
        end(minions[0]!);
        expect(near.hit).toHaveBeenCalledWith(expect.objectContaining({ power: BURST * 2 }));
    });

    it("a minion killed early or replaced at the cap does not explode", () => {
        active = ["graveBurst"];
        const near = enemy(120, 80);
        const { minions, raise, scene } = make([near]);
        raise();
        raise();
        const [killed, replaced] = minions as [FakeMinion, FakeMinion];
        end(killed, "killed");
        end(replaced, "replaced");
        expect(near.hit).not.toHaveBeenCalled();
        expect(scene.add.circle).not.toHaveBeenCalled();
    });

    it("hits every enemy in range even when a lethal hit removes one from the live group", () => {
        active = ["graveBurst"];
        const list: FakeEnemy[] = [];
        const first = enemy(120, 80);
        const second = enemy(130, 80);
        first.hit.mockImplementation(() => {
            list.splice(list.indexOf(first), 1);
            first.active = false;
        });
        list.push(first, second);
        const { minions, raise } = make(list);
        raise();
        end(minions[0]!);
        expect(first.hit).toHaveBeenCalledOnce();
        expect(second.hit).toHaveBeenCalledOnce();
    });

    it("reads the augment live at the expiry", () => {
        active = ["graveBurst"];
        const near = enemy(120, 80);
        const { minions, raise } = make([near]);
        raise();
        raise();
        active = [];
        end(minions[0]!);
        expect(near.hit).not.toHaveBeenCalled();
        active = ["graveBurst"];
        end(minions[1]!);
        expect(near.hit).toHaveBeenCalledOnce();
    });

    it("does not explode once the player is dead", () => {
        active = ["graveBurst"];
        const near = enemy(120, 80);
        const { minions, raise, player } = make([near]);
        raise();
        player.alive = false;
        end(minions[0]!);
        expect(near.hit).not.toHaveBeenCalled();
    });

    it("stacks with Legion: 8 minions expiring is 8 bursts", () => {
        active = ["legion", "graveBurst"];
        const near = enemy(120, 80);
        const { minions, raise, rings } = make([near]);
        for (let i = 0; i < 4; i++) raise();
        expect(minions).toHaveLength(AUGMENT_PARAMS.legion.minionCap);
        // Each Legion minion has the full stat share, so the same burst.
        minions.forEach((minion) => end(minion));
        expect(near.hit).toHaveBeenCalledTimes(8);
        for (const [hit] of near.hit.mock.calls) expect(hit).toMatchObject({ power: BURST });
        expect(rings).toHaveLength(8);
    });

    it("stacks with Grave Pact: a longer lifespan, still bursting when it ends", () => {
        active = ["gravePact", "graveBurst"];
        const near = enemy(120, 80);
        const { minions, raise } = make([near]);
        raise();
        const minion = minions[0]! as FakeMinion & { duration: number };
        expect(minion.duration).toBeCloseTo(SPELL_VALUES.RaiseUndead.duration * 1.25);
        end(minion);
        expect(near.hit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ power: BURST }));
    });

    it("a finished ring is destroyed", () => {
        active = ["graveBurst"];
        const { minions, raise, rings, scene } = make();
        raise();
        end(minions[0]!);
        const [tween] = scene.tweens.add.mock.calls[0] as unknown as [
            { radius: number; duration: number; onComplete: () => void },
        ];
        expect(tween).toMatchObject({ radius: radiusPx, duration: GRAVE_BURST_MS });
        tween.onComplete();
        expect(rings[0]!.destroy).toHaveBeenCalledOnce();
        expect((tween as unknown as { targets: unknown }).targets).toBe(rings[0]);
    });

    it("cleanup destroys a live ring once (idempotent) and stops later bursts", () => {
        active = ["graveBurst"];
        const near = enemy(120, 80);
        const { spell, minions, raise, rings, scene } = make([near]);
        raise();
        raise();
        end(minions[0]!);
        spell.cleanup();
        spell.cleanup();
        expect(scene.tweens.killTweensOf).toHaveBeenCalledExactlyOnceWith(rings[0]);
        expect(rings[0]!.destroy).toHaveBeenCalledOnce();
        end(minions[1]!);
        expect(near.hit).toHaveBeenCalledOnce();
        expect(rings).toHaveLength(1);
    });
});

describe("Grave Burst gating", () => {
    const slots = <T>(...ids: (T | null)[]): (T | null)[] => [
        ...ids,
        ...Array<null>(5 - ids.length).fill(null),
    ];
    const occultist = (abilities: SpellType[]) =>
        resolvePassives({
            character: "Occultist" as PlayerName,
            ascension: null,
            abilityLoadout: slots(...abilities),
            passiveLoadout: slots("GraveBurst"),
            learnedPassives: ["GraveBurst"],
        });

    it("is active with Raise Undead equipped, inactive (no augment, no HP) without it", () => {
        expect(occultist(["RaiseUndead"]).augments).toEqual(["graveBurst"]);
        expect(occultist(["RaiseUndead"]).stats).toEqual({ health_max: 6 });
        const off = occultist(["SiphonSoul"]);
        expect(off.inactive).toEqual(["GraveBurst"]);
        expect(off.augments).toEqual([]);
        expect(off.stats).toEqual({});
    });

    it("an inactive Grave Burst leaves expiry unchanged", () => {
        active = occultist(["SiphonSoul"]).augments;
        const near = enemy(120, 80);
        const { minions, raise } = make([near]);
        raise();
        end(minions[0]!);
        expect(near.hit).not.toHaveBeenCalled();
    });
});

describe("Grave Burst on the card", () => {
    const stats = {} as never;
    const card = (augments: AugmentId[]) =>
        spellPreview("RaiseUndead", 1, stats, stats, "mana", undefined, {}, augments);
    const row = (augments: AugmentId[], label: string) =>
        card(augments).rows.find((r) => r.label === label)?.value;

    it("shows the burst as combat deals it: 50% of the minion's max health (25% of the corpse's)", () => {
        const minionStats = row([], "Minion stats")!;
        expect(row(["graveBurst"], "Expiry burst")).toBe(
            graveBurstDamage(minionStats, AUGMENT_PARAMS.graveBurst)
        );
        expect(row(["graveBurst"], "Expiry burst")).toBe(25);
        expect(row(["graveBurst"], "Burst radius")).toBe(radiusPx);
        expect(card(["graveBurst"]).notes.join(" ")).toMatch(
            /explodes when its lifespan ends \(not when killed or replaced\): 50% of its max health as magic damage to enemies within 80 px/
        );
    });

    it("adds no burst rows without the augment", () => {
        expect(row([], "Expiry burst")).toBeUndefined();
        expect(row([], "Burst radius")).toBeUndefined();
        expect(card([]).notes.join(" ")).not.toMatch(/explodes/);
    });

    it("with Legion, each of the 2 minions per corpse bursts at the full share", () => {
        expect(row(["legion", "graveBurst"], "Minions")).toBe(2);
        expect(row(["legion", "graveBurst"], "Expiry burst")).toBe(25);
    });
});
