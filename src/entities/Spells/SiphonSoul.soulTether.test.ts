import { describe, expect, it, vi } from "vitest";
vi.mock("./Spell", () => ({
    default: class {
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
    },
}));
import SiphonSoul from "./SiphonSoul";
import Player from "@entities/Player/Player";
import { AUGMENT_PARAMS } from "@/lib/augments";
import { spellPreview } from "@/lib/spellValues";
import { effectStrengthMultiplier } from "@/lib/effectBonuses";
import { playerEffectBonuses } from "@helpers/playerEffectBonuses";
import type { PlayerStats, SpellOptions } from "@/types/game";
import type { AugmentId } from "@/types/augments";
import type Enemy from "@entities/Enemy/Enemy";

type Fn = ReturnType<typeof vi.fn>;

interface FakeEmitter {
    x: number;
    y: number;
    emit: () => void;
    die: () => void;
    startFollow: Fn;
    stopFollow: Fn;
    stop: Fn;
    destroy: Fn;
    well: { x: number; y: number; destroy: Fn };
    createGravityWell: Fn;
    onParticleEmit: Fn;
    onParticleDeath: Fn;
}

function fakeEmitter(x: number, y: number): FakeEmitter {
    const well = { x: 0, y: 0, destroy: vi.fn() };
    const emitter: FakeEmitter = {
        x,
        y,
        emit: () => {},
        die: () => {},
        startFollow: vi.fn(),
        stopFollow: vi.fn(),
        stop: vi.fn(),
        destroy: vi.fn(),
        well,
        createGravityWell: vi.fn((config: { x: number; y: number }) => Object.assign(well, config)),
        onParticleEmit: vi.fn((fn: () => void) => (emitter.emit = fn)),
        onParticleDeath: vi.fn((fn: () => void) => (emitter.die = fn)),
    };
    return emitter;
}

function enemy(x: number, y: number) {
    return { x, y, alive: true, active: true, hit: vi.fn() } as unknown as Enemy & { hit: Fn };
}

const DAMAGE = 20;

// A Siphon Soul channel on `target` among `others`, with the particle seam faked.
function cast(augments: AugmentId[], target: Enemy, others: Enemy[]) {
    const emitters: FakeEmitter[] = [];
    const listeners: Array<[string, unknown]> = [];
    const scene = {
        enemies: { getChildren: () => [target, ...others] },
        add: {
            particles: vi.fn((x: number, y: number) => {
                const e = fakeEmitter(x, y);
                emitters.push(e);
                return e;
            }),
        },
        events: {
            on: vi.fn((event: string, fn: unknown) => listeners.push([event, fn])),
            off: vi.fn(),
        },
    };
    const player = {
        centre: () => ({ x: 0, y: 0 }),
        stats: { magic_power: 0 },
        body: { setMaxVelocity: vi.fn() },
        idle: vi.fn(),
        health: { adjustValue: vi.fn<(amount: number) => number>(() => 0) },
    };
    const spell = new SiphonSoul({ player, scene } as unknown as SpellOptions);
    spell.spellType = "SiphonSoul";
    spell.type = "magic";
    spell.setValue = vi.fn(() => ({ amount: DAMAGE, crit: false }));
    Object.assign(spell, {
        augmentParams: (id: AugmentId) =>
            augments.includes(id) ? AUGMENT_PARAMS[id as keyof typeof AUGMENT_PARAMS] : null,
    });
    // Root is real enemy CC; this suite is about the drain, so skip it.
    Object.assign(spell, { clearRoot: vi.fn() });
    (spell as unknown as { channelActive: boolean }).channelActive = true;
    spell.target = target;
    spell.setParticles();
    spell.startTether();
    return { spell, scene, player, emitters, listeners };
}

const healingMult = () => effectStrengthMultiplier("healing", playerEffectBonuses());

describe("SiphonSoul Soul Tether", () => {
    it("drains a second, distinct enemy at 50% damage and healing", () => {
        const target = enemy(100, 100);
        const near = enemy(160, 100);
        const far = enemy(220, 100);
        const { spell, player, emitters } = cast(["soulTether"], target, [far, near]);

        expect(emitters).toHaveLength(2);
        const [primary, tether] = emitters;
        expect(spell.tetherTarget).toBe(near);
        expect([tether!.x, tether!.y]).toEqual([160, 100]);
        expect(tether!.startFollow).toHaveBeenCalledWith(near, -160, -100);

        tether!.emit();
        expect(near.hit).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({ power: DAMAGE * 0.5, crit: false })
        );
        expect(target.hit).not.toHaveBeenCalled();
        expect(far.hit).not.toHaveBeenCalled();

        primary!.emit();
        expect(target.hit).toHaveBeenCalledWith(expect.objectContaining({ power: DAMAGE }));

        tether!.die();
        primary!.die();
        const heals = player.health.adjustValue.mock.calls.map((c) => c[0] as number);
        expect(heals[0]).toBeCloseTo(DAMAGE * 0.5 * healingMult());
        expect(heals[1]).toBeCloseTo(DAMAGE * healingMult());
    });

    it("skips the target, dead or despawned enemies and those out of range", () => {
        const target = enemy(0, 0);
        const dead = Object.assign(enemy(10, 0), { alive: false });
        const gone = Object.assign(enemy(20, 0), { active: false });
        const outOfRange = enemy(AUGMENT_PARAMS.soulTether.rangePx + 1, 0);
        const { spell, emitters } = cast(["soulTether"], target, [dead, gone, outOfRange]);

        expect(spell.tetherTarget).toBeUndefined();
        expect(emitters).toHaveLength(1);
    });

    it("does nothing when inactive", () => {
        const target = enemy(0, 0);
        const near = enemy(10, 0);
        const { spell, emitters, listeners } = cast([], target, [near]);

        expect(emitters).toHaveLength(1);
        expect(spell.tetherTarget).toBeUndefined();
        expect(
            listeners.map(([event, fn]) => [event, fn === spell.updateTether])
        ).not.toContainEqual(["update", true]);
        emitters[0]!.emit();
        expect(near.hit).not.toHaveBeenCalled();
    });

    it("stacks with Glutton: the tether's overheal also becomes a shield", () => {
        const target = enemy(0, 0);
        const near = enemy(10, 0);
        const { spell, emitters } = cast(["glutton", "soulTether"], target, [near]);
        // A player at full health (100/100) with a real shield top-up.
        const pool = { value: 0 };
        Object.assign(spell.player, {
            health: { stats: { value: 100, max: 100 }, adjustValue: vi.fn((n: number) => n) },
            shield: { getValue: () => pool.value, setValue: (v: number) => (pool.value = v) },
            hasShield: () => pool.value > 0,
            shieldValue: () => pool.value,
            topUpShield: Player.prototype.topUpShield,
        });

        emitters[1]!.emit();
        expect(near.hit).toHaveBeenCalledWith(expect.objectContaining({ power: DAMAGE * 0.5 }));
        emitters[1]!.die(); // tether particle: all overheal
        const tetherHeal = DAMAGE * 0.5 * healingMult();
        expect(pool.value).toBeCloseTo(tetherHeal);
        emitters[0]!.die(); // primary particle stacks on top, to the 20% cap
        expect(pool.value).toBeCloseTo(
            Math.min(tetherHeal + DAMAGE * healingMult(), AUGMENT_PARAMS.glutton.shieldMaxHpPct)
        );
    });

    it.each([
        ["the tethered enemy dies", (_t: Enemy, n: Enemy) => (n.alive = false)],
        ["the tethered enemy despawns", (_t: Enemy, n: Enemy) => (n.active = false)],
        ["the target dies", (t: Enemy) => (t.alive = false)],
    ])("breaks cleanly when %s", (_label, kill) => {
        const target = enemy(0, 0);
        const near = enemy(10, 0);
        const { spell, emitters, player } = cast(["soulTether"], target, [near]);
        const tether = emitters[1]!;

        kill(target, near);
        spell.updateTether();
        spell.updateTether();
        expect(tether.stop).toHaveBeenCalledOnce();
        expect(tether.stopFollow).toHaveBeenCalledOnce();
        expect(spell.tetherTarget).toBeUndefined();

        // No more hits; a particle already drained still returns and heals.
        tether.emit();
        expect(near.hit).not.toHaveBeenCalled();
        tether.die();
        expect(player.health.adjustValue).toHaveBeenCalledOnce();
    });

    it("breaks when the channel ends", () => {
        const target = enemy(0, 0);
        const near = enemy(10, 0);
        const { spell, emitters } = cast(["soulTether"], target, [near]);
        spell.durationAnimationTimer = { remove: vi.fn() } as never;
        spell.setCooldown = vi.fn();
        (spell.scene.events as unknown as { emit: Fn }).emit = vi.fn();
        spell.player.body.setMaxVelocity = vi.fn();

        spell.clearEffect();
        expect(emitters[1]!.stop).toHaveBeenCalledOnce();
        emitters[1]!.emit();
        expect(near.hit).not.toHaveBeenCalled();
    });

    it("keeps the tether well on the player", () => {
        const target = enemy(0, 0);
        const near = enemy(40, 30);
        const { spell, emitters } = cast(["soulTether"], target, [near]);
        const centre = { x: 5, y: 7 };
        spell.player.centre = () => centre as never;

        spell.updateTether();
        const tether = emitters[1]!;
        expect([tether.x + tether.well.x, tether.y + tether.well.y]).toEqual([5, 7]);
    });

    it("releases its emitter, well and update listener once", () => {
        const target = enemy(0, 0);
        const near = enemy(10, 0);
        const { spell, scene, emitters } = cast(["soulTether"], target, [near]);
        const tether = emitters[1]!;

        spell.releaseTether();
        spell.releaseTether();
        expect(scene.events.off).toHaveBeenCalledWith("update", spell.updateTether, spell);
        expect(tether.destroy).toHaveBeenCalledOnce();
        expect(tether.well.destroy).toHaveBeenCalledOnce();
        expect(spell.tetherEmitter).toBeUndefined();
    });
});

describe("SiphonSoul card with Soul Tether", () => {
    const preview = (augments: AugmentId[]) =>
        spellPreview(
            "SiphonSoul",
            1,
            { magic_power: 100 } as PlayerStats,
            undefined,
            "mana",
            undefined,
            {},
            augments
        );

    it("adds the tether row at 50% of the drain's healing and a note", () => {
        const on = preview(["soulTether"]);
        const healing = on.rows.find((r) => r.label === "Healing")!.value;
        expect(on.rows.find((r) => r.label === "Tether healing")!.value).toBeCloseTo(healing * 0.5);
        expect(on.notes.join(" ")).toContain(
            `nearest other enemy within ${AUGMENT_PARAMS.soulTether.rangePx} px at 50%`
        );
    });

    it("shows nothing extra when inactive", () => {
        const off = preview([]);
        expect(off.rows.some((r) => r.label === "Tether healing")).toBe(false);
        expect(off.notes.join(" ")).not.toContain("nearest other enemy");
    });
});
