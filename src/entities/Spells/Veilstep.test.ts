import { Events } from "phaser";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Veilstep from "./Veilstep";
import Doom from "./Doom";
import Banes from "@entities/UI/Banes";
import Spell from "./Spell";
import CastingController from "./CastingController";
import Player from "@entities/Player/Player";
import Projectile from "@entities/Weapons/Projectile";
import Boons from "@entities/UI/Boons";
import NavigationMap from "@helpers/pathfinding";
import { PLAYER_WEAPON_ATTACK } from "@entities/Player/events";
import { PLAYER_DAMAGE_DEALT, WEAPON_SOURCE } from "@entities/Enemy/events";
import type { StatusEffect } from "@entities/UI/StatusEffects";
import type Enemy from "@entities/Enemy/Enemy";
import { SPELL_DEFS, type SpellLevel } from "@/types/game";
import store from "@store";
import { setBaseStats } from "@store/gameReducer";
import { canLearn } from "@/lib/classKits";

vi.mock("@entities/Weapons/Projectile", () => ({ default: vi.fn() }));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn() }));
beforeEach(() => vi.spyOn(Math, "random").mockReturnValue(0));
afterEach(() => vi.restoreAllMocks());

function setup(level: SpellLevel = 1, ranged = false) {
    vi.mocked(Projectile).mockClear();
    const timers: { remove: ReturnType<typeof vi.fn>; fire(): void; delay: number }[] = [];
    const timer = (delay: number, fire: () => void) => {
        const result = { delay, fire, remove: vi.fn() };
        timers.push(result);
        return result;
    };
    const graphics = () => ({
        lineStyle: vi.fn(),
        strokeEllipse: vi.fn(),
        lineBetween: vi.fn(),
        setDepth: vi.fn(),
        destroy: vi.fn(),
    });
    const scene = {
        events: new Events.EventEmitter(),
        navigation: new NavigationMap({ x: 0, y: 0, width: 600, height: 600 }, []),
        add: { graphics: vi.fn(graphics) },
        time: {
            delayedCall: vi.fn((delay: number, callback: () => void) => timer(delay, callback)),
            addEvent: vi.fn(
                (config: {
                    delay: number;
                    callback: (...args: unknown[]) => void;
                    callbackScope?: unknown;
                    args?: unknown[];
                }) =>
                    timer(config.delay, () =>
                        config.callback.apply(config.callbackScope, config.args ?? [])
                    )
            ),
        },
    };
    const children = new Set<StatusEffect>();
    const boons = Object.assign(Object.create(Boons.prototype) as Boons, {
        scene,
        timers: {},
        add: (effect: StatusEffect) => children.add(effect),
        remove: (effect: StatusEffect) => children.delete(effect),
        contains: (effect: StatusEffect) => children.has(effect),
        getChildren: () => [...children],
    });
    store.dispatch(setBaseStats({ attack_power: 100, magic_power: 100, critical_chance: 0 }));
    const player = Object.create(Player.prototype) as Player;
    Object.assign(player, {
        x: 100,
        y: 100,
        scene,
        boons,
        stats: { attack_power: 100, attack_speed: 1, critical_chance: 10 },
        banes: { modify: <T>(s: T) => s },
        resource: { name: "mana", adjustValue: vi.fn() },
        isCritical: () => false,
        idle: vi.fn(),
        add: vi.fn(),
        weapon: { swoosh: vi.fn() },
        positionWeapon: vi.fn(),
        attack_projectile: ranged ? { key: "bolt", speed: 500 } : undefined,
        destination: { x: 500, y: 500 },
    });
    Object.assign(player, {
        body: {
            x: 96,
            y: 96,
            width: 8,
            height: 8,
            updateFromGameObject: vi.fn(() => {
                player.body.x = player.x - 4;
                player.body.y = player.y - 4;
            }),
            reset: vi.fn((x: number, y: number) => {
                player.x = x;
                player.y = y;
            }),
        },
    });
    const spell = Object.assign(Object.create(Veilstep.prototype) as Veilstep, {
        name: "veilstep",
        spellType: "Veilstep",
        level,
        scene,
        player,
        minCastRange: 80,
        castRange: 200,
        value: {},
        typedCost: 45,
        hasAnimation: false,
        startCooldown: vi.fn(),
    });
    spell.applyLevel();
    const target = {
        x: 200,
        y: 100,
        alive: true,
        active: true,
        hit: vi.fn(),
        banes: { consumeAll: vi.fn(() => 3) },
    } as unknown as Enemy;
    return { spell, player, scene, target, timers, boons, children };
}

describe("Veilstep landing", () => {
    it.each([
        [180, 210],
        [300, 330],
    ])("includes the range boundary at x=%s", (x, landing) => {
        const { spell, target, player } = setup();
        target.x = x;
        spell.castSpell(target);
        expect(player.body.reset).toHaveBeenCalledWith(landing, 100);
        expect(player.idle).toHaveBeenCalledOnce();
        expect(player.destination).toEqual({ x: null, y: null });
        expect(player.resource.adjustValue).toHaveBeenCalledWith(-45);
    });

    it("uses the approach vector rather than the target's facing", () => {
        const { spell, target, player } = setup();
        target.x = 160;
        target.y = 180;
        spell.effect(target);
        expect(player.body.reset).toHaveBeenCalledWith(178, 204);
    });

    it.each([179.99, 300.01, NaN, Infinity])("rejects invalid range x=%s without payment", (x) => {
        const { spell, target, player } = setup();
        target.x = x;
        spell.castSpell(target);
        expect(player.body.reset).not.toHaveBeenCalled();
        expect(player.resource.adjustValue).not.toHaveBeenCalled();
    });

    it.each([
        "dead",
        "inactive",
        "missing",
        "no-navigation",
        "wall",
        "landing-wall",
        "edge",
        "footprint",
    ])("rejects %s targets/terrain without paying or cooling down", (kind) => {
        const { spell, target, scene, player } = setup();
        if (kind === "dead") target.alive = false;
        if (kind === "inactive") target.active = false;
        if (kind === "no-navigation") Object.assign(scene, { navigation: undefined });
        if (kind === "wall")
            scene.navigation = new NavigationMap({ x: 0, y: 0, width: 600, height: 600 }, [
                { x: 150, y: 70, width: 10, height: 60 },
            ]);
        if (kind === "landing-wall")
            scene.navigation = new NavigationMap({ x: 0, y: 0, width: 600, height: 600 }, [
                { x: 232, y: 70, width: 10, height: 60 },
            ]);
        if (kind === "edge")
            scene.navigation = new NavigationMap({ x: 0, y: 0, width: 232, height: 600 }, []);
        if (kind === "footprint") Object.assign(player.body, { width: 0 });
        spell.castSpell(kind === "missing" ? undefined : target);
        expect(player.body.reset).not.toHaveBeenCalled();
        expect(player.resource.adjustValue).not.toHaveBeenCalled();
        expect(
            (spell as unknown as { startCooldown: ReturnType<typeof vi.fn> }).startCooldown
        ).not.toHaveBeenCalled();
        if (kind !== "missing") expect(spell.canAutoSelect(target)).toBe(false);
    });
});

describe("Veilstep automatic movement cone", () => {
    function moving(vx: number, vy: number) {
        const state = setup();
        Object.assign(state.player, { x: 300, y: 300 });
        Object.assign(state.player.body, { velocity: { x: vx, y: vy } });
        const enemy = (dx: number, dy: number, hp = 100) =>
            Object.assign({}, state.target, {
                x: 300 + dx,
                y: 300 + dy,
                health: { getValue: () => hp },
                select: vi.fn(),
            }) as unknown as Enemy;
        return { ...state, enemy };
    }

    it.each([
        [0, 0],
        [9.99, 0],
        [0, -9.99],
    ])("uses the full circle at velocity (%s,%s)", (vx, vy) => {
        const { spell, enemy } = moving(vx, vy);
        for (const [x, y] of [
            [100, 0],
            [-100, 0],
            [0, 100],
            [0, -100],
        ])
            expect(spell.canAutoSelect(enemy(x!, y!))).toBe(true);
    });

    it("uses the spawn movement threshold and includes both 45-degree edges", () => {
        const { spell, enemy } = moving(10, 0);
        expect(spell.canAutoSelect(enemy(100, 100))).toBe(true);
        expect(spell.canAutoSelect(enemy(100, -100))).toBe(true);
        expect(spell.canAutoSelect(enemy(100, 100.01))).toBe(false);
        expect(spell.canAutoSelect(enemy(100, -100.01))).toBe(false);
        expect(spell.canAutoSelect(enemy(-100, 0))).toBe(false);
    });

    it("tracks actual diagonal/reversed velocity, not facing or destination", () => {
        const { spell, player, enemy } = moving(-20, -20);
        expect(spell.canAutoSelect(enemy(-100, -100))).toBe(true);
        expect(spell.canAutoSelect(enemy(100, 100))).toBe(false);
        Object.assign(player.body, { velocity: { x: 20, y: 20 } });
        expect(spell.canAutoSelect(enemy(-100, -100))).toBe(false);
        expect(spell.canAutoSelect(enemy(100, 100))).toBe(true);
    });

    it("can manually cast behind while moving, with landing checks still enforced", () => {
        const { spell, player, enemy } = moving(20, 0);
        const behind = enemy(-100, 0);
        expect(spell.canAutoSelect(behind)).toBe(false);
        spell.castSpell(behind);
        expect(player.body.reset).toHaveBeenCalledWith(170, 300);
    });

    it("chooses lowest HP within the movement cone; stopping admits a weaker enemy behind", () => {
        const { spell, player, scene, enemy } = moving(20, 0);
        const behind = enemy(-100, 0, 1);
        const near = enemy(90, 0, 100);
        const weak = enemy(150, 0, 10);
        Object.assign(scene, {
            enemies: { getChildren: () => [behind, near, weak] },
            selected: null,
        });
        Object.assign(spell, {
            targetKind: "enemy",
            checkReady: () => true,
            autoTargetPriority: "lowest-health",
            onPrimeCleared: vi.fn(),
        });
        const cast = vi.spyOn(spell, "castSpell").mockImplementation(() => {});
        const controller = Object.create(CastingController.prototype) as CastingController;
        Object.assign(controller, { scene, player, primed: null, pending: null, casting: null });
        controller.request(spell);
        expect(cast).toHaveBeenLastCalledWith(weak);
        Object.assign(player.body, { velocity: { x: 0, y: 0 } });
        controller.request(spell);
        expect(cast).toHaveBeenLastCalledWith(behind);
    });
});

describe("Veilstep empowerment", () => {
    it.each([false, true])(
        "empowers one weapon launch (ranged=%s), not spells or DoTs",
        (ranged) => {
            const { spell, target, player, scene, boons } = setup(1, ranged);
            spell.effect(target);
            const stats = store.getState().game.stats;
            const otherSpell = Object.assign(Object.create(Spell.prototype) as Spell, {
                player,
                level: 1,
            });
            const baseline = otherSpell.setValue({ base: 40, key: "magic_power" });
            expect(baseline).toEqual({ amount: 90, crit: false });
            scene.events.emit(PLAYER_DAMAGE_DEALT, { source: { kind: "dot" }, amount: 10 });
            expect(boons.contains(spell)).toBe(true);
            player.attack(target);
            expect(boons.contains(spell)).toBe(false);
            if (ranged) {
                expect(target.hit).not.toHaveBeenCalled();
                vi.mocked(Projectile).mock.calls[0]![0].onImpact(target);
            }
            expect(vi.mocked(target.hit).mock.calls[0]![0].power).toBeCloseTo(759.375);
            expect(vi.mocked(target.hit).mock.calls[0]![0].crit).toBe(true);
            expect(store.getState().game.stats).toEqual(stats);
            expect(otherSpell.setValue({ base: 40, key: "magic_power" })).toEqual(baseline);
            player.attack(target);
            if (ranged) vi.mocked(Projectile).mock.calls[1]![0].onImpact(target);
            expect(target.hit).toHaveBeenLastCalledWith({
                power: 100,
                crit: false,
                source: WEAPON_SOURCE,
            });
        }
    );

    it.each([
        [1, 3],
        [2, 4.05],
        [3, 5.4],
    ] as const)("scales only the L%s window to %ss", (level, duration) => {
        const { spell, target, timers, player } = setup(level);
        spell.effect(target);
        expect(spell.duration).toBeCloseTo(duration);
        expect(timers).toHaveLength(2);
        timers.forEach((timer) => expect(timer.delay).toBeCloseTo(duration * 1000));
        player.attack(target);
        expect(vi.mocked(target.hit).mock.calls[0]![0].power).toBeCloseTo(759.375);
    });

    it("recasting refreshes without stacking and ignores stale expiry callbacks", () => {
        const { spell, player, target, timers, scene } = setup();
        spell.effect(target);
        const stale = timers[1];
        player.x = 100;
        player.y = 100;
        spell.effect(target);
        expect(stale!.remove).toHaveBeenCalled();
        stale!.fire();
        expect(scene.events.listenerCount(PLAYER_WEAPON_ATTACK)).toBe(1);
        player.attack(target);
        expect(vi.mocked(target.hit).mock.calls[0]![0].power).toBeCloseTo(759.375);
    });

    it("retains an empowered projectile across recast and expiry before impact", () => {
        const { spell, target, player, timers } = setup(1, true);
        spell.effect(target);
        player.attack(target);
        const impact = vi.mocked(Projectile).mock.calls[0]![0].onImpact;
        player.x = 100;
        player.y = 100;
        spell.effect(target);
        timers[timers.length - 1]!.fire();
        player.attack(target);
        vi.mocked(Projectile).mock.calls[1]![0].onImpact(target);
        impact(target);
        expect(vi.mocked(target.hit).mock.calls[0]![0].power).toBe(100);
        expect(vi.mocked(target.hit).mock.calls[1]![0].power).toBeCloseTo(759.375);
        expect(vi.mocked(target.hit).mock.calls[1]![0].crit).toBe(true);
    });

    it("ignores weapon events belonging to another player", () => {
        const { spell, target, scene, boons } = setup();
        spell.effect(target);
        const attack = { player: {}, target, crit: false, damageMultiplier: 1 };
        scene.events.emit(PLAYER_WEAPON_ATTACK, attack);
        scene.events.emit("player:attack", attack.player);
        expect(attack).toMatchObject({ crit: false, damageMultiplier: 1 });
        expect(boons.contains(spell)).toBe(true);
    });

    it.each(["expiry", "death", "cleanup"])(
        "releases only its boon, timers, listeners and visual on %s",
        (kind) => {
            const { spell, target, scene, timers, boons, children, player } = setup();
            const other = { name: "other", value: {} } as StatusEffect;
            children.add(other);
            spell.effect(target);
            const rune = scene.add.graphics.mock.results[0]!.value;
            if (kind === "expiry") timers[1]!.fire();
            if (kind === "death") scene.events.emit("player:dead", player);
            if (kind === "cleanup") {
                vi.spyOn(Spell.prototype, "cleanup").mockImplementation(() => {});
                spell.cleanup();
                spell.cleanup();
            }
            expect(timers.every((timer) => vi.mocked(timer.remove).mock.calls.length > 0)).toBe(
                true
            );
            expect(boons.contains(spell)).toBe(false);
            expect(boons.contains(other)).toBe(true);
            expect(rune.destroy).toHaveBeenCalledOnce();
            for (const event of [PLAYER_WEAPON_ATTACK, "player:attack", "player:dead"])
                expect(scene.events.listenerCount(event)).toBe(0);
            player.attack(target);
            expect(target.hit).toHaveBeenLastCalledWith({
                power: 100,
                crit: false,
                source: WEAPON_SOURCE,
            });
        }
    );

    it("is available only to shadow schools and uses fixed resource budgets", () => {
        expect(canLearn("Mage", null, "Veilstep")).toBe(false);
        expect(canLearn("Mage", { class: "warlock", second: "Occultist" }, "Veilstep")).toBe(true);
        expect(SPELL_DEFS.Veilstep).toMatchObject({
            school: "shadow",
            cost: { rage: 20, mana: 45, energy: 25 },
            cooldown: 8,
            energyCooldown: 0,
        });
    });
});

describe("Veilstep bane consumption", () => {
    it.each([false, true])(
        "counts and consumes a real Doom bane without triggering its damage (ranged=%s)",
        (ranged) => {
            const { spell, player, target, scene, timers } = setup(1, ranged);
            const children = new Set<StatusEffect>();
            const banes = Object.assign(Object.create(Banes.prototype) as Banes, {
                scene,
                entity: target,
                timers: {},
                add: (effect: StatusEffect) => children.add(effect),
                remove: (effect: StatusEffect) => children.delete(effect),
                contains: (effect: StatusEffect) => children.has(effect),
                getChildren: () => [...children],
            });
            const destroyEvents = new Events.EventEmitter();
            Object.assign(target, {
                banes,
                add: vi.fn(),
                health: { getValue: () => 10000 },
                once: destroyEvents.once.bind(destroyEvents),
                off: destroyEvents.off.bind(destroyEvents),
            });
            Object.assign(scene.add, {
                bitmapText: () => ({
                    setOrigin() {
                        return this;
                    },
                    setTint() {
                        return this;
                    },
                    destroy: vi.fn(),
                }),
            });
            const doom = Object.create(Doom.prototype) as Doom;
            Object.assign(doom, {
                scene,
                player,
                typedCost: 80,
                pending: new Map(),
            });
            doom.effect(target);
            const doomTimer = timers[0];
            vi.mocked(Math.random).mockReturnValue(0.1999);
            spell.effect(target);
            player.attack(target);
            if (ranged) {
                expect(banes.hasKind("doom")).toBe(true);
                expect(player.resource.adjustValue).not.toHaveBeenCalled();
                vi.mocked(Projectile).mock.calls[0]![0].onImpact(target);
            }
            // Base 10% crit + one bane's 10pp: this roll crits, with 1.5 x 1.5 damage.
            expect(target.hit).toHaveBeenCalledExactlyOnceWith({
                power: expect.closeTo(337.5),
                crit: true,
                source: WEAPON_SOURCE,
            });
            expect(player.resource.adjustValue).toHaveBeenCalledExactlyOnceWith(40);
            expect(banes.hasKind("doom")).toBe(false);
            expect(doomTimer!.remove).toHaveBeenCalled();
            doomTimer!.fire(); // A stale/queued callback still cannot hit after consumption.
            expect(target.hit).toHaveBeenCalledOnce();
        }
    );
    it.each([false, true])("consumes on a non-critical landed hit (ranged=%s)", (ranged) => {
        const { spell, player, target } = setup(1, ranged);
        vi.mocked(Math.random).mockReturnValue(0.5);
        spell.effect(target);
        player.attack(target);
        if (ranged) {
            expect(target.banes.consumeAll).not.toHaveBeenCalled();
            vi.mocked(Projectile).mock.calls[0]![0].onImpact(target);
        }
        expect(target.banes.consumeAll).toHaveBeenCalledOnce();
        expect(target.hit).toHaveBeenCalledWith({
            power: expect.closeTo(506.25),
            crit: false,
            source: WEAPON_SOURCE,
        });
    });

    it("uses additive crit points, not a guaranteed crit or compounded crit chance", () => {
        const { spell, player, target } = setup();
        vi.mocked(Math.random).mockReturnValue(0.3999);
        spell.effect(target);
        player.attack(target);
        expect(target.hit).toHaveBeenCalledWith(expect.objectContaining({ crit: true }));
        player.x = 100;
        player.y = 100;
        vi.mocked(Math.random).mockReturnValue(0.4);
        spell.effect(target);
        player.attack(target);
        expect(target.hit).toHaveBeenLastCalledWith(expect.objectContaining({ crit: false }));
    });

    it("uses the banes present on impact and resolves a projectile only once", () => {
        const { spell, player, target } = setup(1, true);
        vi.mocked(Math.random).mockReturnValue(0.9);
        spell.effect(target);
        player.attack(target);
        vi.mocked(target.banes.consumeAll).mockReturnValue(1);
        const impact = vi.mocked(Projectile).mock.calls[0]![0].onImpact;
        impact(target);
        impact(target);
        expect(target.banes.consumeAll).toHaveBeenCalledOnce();
        expect(target.hit).toHaveBeenCalledExactlyOnceWith({
            power: expect.closeTo(225),
            crit: false,
            source: WEAPON_SOURCE,
        });
    });

    it.each(["dead", "inactive", "zero-health"])(
        "does not consume banes from a %s target",
        (state) => {
            const { spell, player, target } = setup(1, true);
            spell.effect(target);
            player.attack(target);
            if (state === "dead") target.alive = false;
            else if (state === "inactive") target.active = false;
            else Object.assign(target, { health: { getValue: () => 0 } });
            vi.mocked(Projectile).mock.calls[0]![0].onImpact(target);
            expect(target.banes.consumeAll).not.toHaveBeenCalled();
            expect(target.hit).not.toHaveBeenCalled();
        }
    );

    it("deals 1.5 times attack power when the target has no banes", () => {
        const { spell, player, target } = setup();
        vi.mocked(target.banes.consumeAll).mockReturnValue(0);
        vi.mocked(Math.random).mockReturnValue(0.5);
        spell.effect(target);
        player.attack(target);
        expect(target.hit).toHaveBeenCalledWith({ power: 150, crit: false, source: WEAPON_SOURCE });
    });
});
