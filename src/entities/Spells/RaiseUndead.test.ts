import { afterEach, describe, expect, it, vi } from "vitest";
import { Events } from "phaser";
import RaiseUndead, { UNDEAD_TAG, UNDEAD_TINT, undeadDefinition } from "./RaiseUndead";
import CastingController from "./CastingController";
import type { CastableSpell } from "./CastingController";
import { spriteScale } from "@config/creatureSize";
import Corpses from "@entities/Enemy/Corpses";
import type { Corpse } from "@entities/Enemy/Corpses";
import type { DeathContext, KillerKind } from "@entities/Enemy/death";
import Minion from "@entities/Minion/Minion";
import type { MinionEnd } from "@entities/Minion/Minion";
import { SPELL_ASPECTS, SPELL_DEFS, SPELL_RECIPES, spellDefDefaults } from "@/types/game";
import type { SpellLevel } from "@/types/game";
import type { Scene } from "phaser";

// Raise Undead (#82) at the entity seam: constructor-free fakes on the real
// prototype, a real corpse registry, and a stubbed allied group.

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

function make(level: SpellLevel = 1) {
    const events = new Events.EventEmitter();
    const monster = { setTint: vi.fn() };
    const minion = Object.assign(new Events.EventEmitter(), { monster });
    const scene = {
        events,
        time: { delayedCall: vi.fn() },
        tweens: { addCounter: vi.fn(() => ({ getValue: () => 0, stop: vi.fn() })) },
        allies: { summon: vi.fn(() => minion) },
    };
    const registry = Corpses.for(scene as unknown as Scene);
    registries.push(registry);
    const resource = { name: "mana", adjustValue: vi.fn(), off: vi.fn(), getValue: () => 100 };
    const spell = Object.create(RaiseUndead.prototype) as RaiseUndead;
    Object.assign(spell, {
        ...spellDefDefaults("RaiseUndead"),
        spellType: "RaiseUndead",
        scene,
        player: { x: 0, y: 0, stats: { speed: 100, attack_power: 999 }, resource },
        slotState: "primary",
        level,
        typedCost: 40,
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
    const corpse = (ctx = context(), release = vi.fn()): Corpse => registry.add(ctx, release);
    return { spell, scene, registry, resource, minion, corpse };
}

describe("RaiseUndead definition", () => {
    it("is a dark Occultist-school corpse spell: 50 mana, 1 s cooldown, 200 px", () => {
        const def = SPELL_DEFS.RaiseUndead;
        expect(def).toMatchObject({
            name: "Raise Undead",
            school: "dark",
            cooldown: 1,
            castRange: 200,
            targetKind: "corpse",
            icon_name: "icon_0035_raise-corpse",
        });
        expect(def.cost).toEqual({ rage: 20, mana: 50, energy: 30 });
        expect(SPELL_ASPECTS.RaiseUndead).toEqual(["stat_share"]);
        expect(def.scaling).toEqual({ stat_share: { 1: 1, 2: 1.2, 3: 1.4 } });
        expect(SPELL_RECIPES.RaiseUndead).toEqual({
            materials: { bone: 8, scrap: 4 },
            coins: 30,
            special: "lich-phylactery",
        });
    });

    it.each([
        [1, 0.5],
        [2, 0.6],
        [3, 0.7],
    ] as const)("shares %i-level stats: L%i is %f of the corpse", (level, share) => {
        expect(make(level).spell.statShare).toBeCloseTo(share);
    });
});

describe("undeadDefinition", () => {
    it("builds the minion from the corpse's sprite, size and scaled stats", () => {
        expect(undeadDefinition(context(), { speed: 100 }, 0.5)).toEqual({
            source: "RaiseUndead",
            key: "baby-ghoul",
            cap: 5,
            duration: 30,
            mode: "aggressive",
            tags: [UNDEAD_TAG],
            combat_type: "melee",
            projectile: { key: "enemy-bolt", frame: 0, speed: 400 },
            sprite_scale: 1,
            stats: {
                attack_power: 20,
                health_max: 100,
                health_regen_rate: 2,
                health_regen_value: 5,
                attack_speed: 1.5,
                speed: 100,
                range: 40,
            },
        });
    });

    it.each([
        ["melee", "baby-ghoul", "melee", 40],
        ["ranged", "imp", "ranged", 120],
        ["healer", "egbert", "ranged", 120],
    ] as const)(
        "a %s corpse always raises the same %s template (%s, range %s) whatever its species",
        (type, key, combat, range) => {
            const raised = undeadDefinition(
                context({ combat_type: type, key: "bandit", sprite_scale: 3 }),
                { speed: 100 },
                0.5
            );
            expect(raised.key).toBe(key);
            expect(raised.combat_type).toBe(combat);
            expect(raised.sprite_scale).toBe(spriteScale(key));
            expect(raised.stats.range).toBe(range);
            // Stats still scale from the source corpse.
            expect(raised.stats.attack_power).toBe(20);
            expect(raised.stats.health_max).toBe(100);
        }
    );

    it.each(["melee", "ranged", "healer"] as const)(
        "gives a raised %s the player's speed regardless of corpse speed",
        (combat_type) => {
            for (const speed of [60, 150, 300]) {
                const corpse = context({ combat_type, stats: { ...context().stats, speed } });
                for (const playerSpeed of [0, 100, 160]) {
                    expect(undeadDefinition(corpse, { speed: playerSpeed }, 0.5).stats.speed).toBe(
                        playerSpeed
                    );
                }
            }
        }
    );

    it("uses the player's fallback speed when speed is absent", () => {
        expect(undeadDefinition(context(), {}, 0.5).stats.speed).toBe(60);
    });

    it("uses the default minion collision: no special collision tags", () => {
        expect(undeadDefinition(context(), {}, 0.5).tags).toEqual([UNDEAD_TAG]);
    });
});

describe("RaiseUndead cast", () => {
    it.each([
        ["rage", 20],
        ["mana", 50],
        ["energy", 30],
    ] as const)("charges %s cost of %i at every spell level", (name, cost) => {
        for (const level of [1, 2, 3] as const) {
            const { spell, resource, corpse } = make(level);
            resource.name = name;
            spell.rebindResource(resource);
            spell.castSpell(corpse() as never);
            expect(resource.adjustValue).toHaveBeenCalledExactlyOnceWith(-cost);
        }
    });

    it("consumes the corpse and summons an undead-tinted minion where it lay", () => {
        const { spell, scene, registry, minion, corpse, resource } = make(2);
        const release = vi.fn();
        const target = corpse(context(), release);
        spell.castSpell(target as never);
        expect(release).toHaveBeenCalledTimes(1);
        expect(registry.has(target)).toBe(false);
        expect(scene.allies.summon).toHaveBeenCalledWith(
            expect.objectContaining({
                source: "RaiseUndead",
                key: "baby-ghoul",
                stats: expect.objectContaining({ attack_power: 24, health_max: 120 }),
            }),
            { x: 120, y: 80 }
        );
        expect(minion.monster.setTint).toHaveBeenCalledWith(UNDEAD_TINT);
        expect(resource.adjustValue).toHaveBeenCalledWith(-40);
        expect(scene.tweens.addCounter).toHaveBeenCalledTimes(1);
    });

    it("raises a corpse whoever killed it", () => {
        const { spell, scene, corpse } = make();
        const killers: [KillerKind, string[]][] = [
            ["player", []],
            ["enemy", []],
            ["minion", []],
            ["player", ["death-blast"]],
            ["enemy", ["death-blast"]],
        ];
        for (const [killer, killedBy] of killers) {
            const target = corpse(context({ killer, killedBy }));
            expect(spell.canTargetCorpse(target)).toBe(true);
            spell.castSpell(target as never);
        }
        expect(scene.allies.summon).toHaveBeenCalledTimes(killers.length);
    });

    it("never raises a boss", () => {
        const { spell, scene, registry, corpse } = make();
        const boss = corpse(context({ boss: true }));
        expect(spell.canTargetCorpse(boss)).toBe(false);
        spell.castSpell(boss as never);
        expect(scene.allies.summon).not.toHaveBeenCalled();
        expect(registry.has(boss)).toBe(true);
    });

    it("raises a corpse once only", () => {
        const { spell, scene, corpse } = make();
        const target = corpse();
        spell.castSpell(target as never);
        spell.castSpell(target as never);
        expect(scene.allies.summon).toHaveBeenCalledTimes(1);
    });

    it("ignores a cast with no corpse", () => {
        const { spell, scene } = make();
        spell.castSpell({ x: 1, y: 2 } as never);
        spell.castSpell(undefined);
        expect(scene.allies.summon).not.toHaveBeenCalled();
    });

    it("registers no timers, and cleans up idempotently", () => {
        const { spell, scene, corpse } = make();
        spell.castSpell(corpse() as never);
        expect(scene.time.delayedCall).not.toHaveBeenCalled();
        const off = vi.spyOn(scene.events, "off");
        spell.cleanup();
        spell.cleanup();
        expect(off).toHaveBeenCalled();
    });

    it("releases its per-frame availability listener on cleanup", () => {
        const { spell, scene } = make();
        scene.events.on("update", spell.syncAvailability, spell);
        spell.cleanup();
        spell.cleanup();
        expect(scene.events.listenerCount("update")).toBe(0);
    });
});

describe("no cast without a corpse in range", () => {
    function controllerFor(spell: RaiseUndead, scene: object) {
        const controller = Object.create(CastingController.prototype) as unknown as {
            scene: object;
            player: object;
            primed: unknown;
            pending: unknown;
            casting: unknown;
            request(spell: CastableSpell): void;
        };
        controller.scene = { ...scene, selected: null };
        controller.player = { x: 0, y: 0, alive: true, idle: vi.fn(), moveToWorldPoint: vi.fn() };
        controller.primed = null;
        controller.pending = null;
        controller.casting = null;
        return controller;
    }

    it("charges no mana, starts no cooldown and primes nothing with only far or boss corpses", () => {
        const { spell, scene, resource } = make();
        const emit = vi.fn();
        const full = { ...scene, events: { on: vi.fn(), off: vi.fn(), once: vi.fn(), emit } };
        const controller = controllerFor(spell, full);
        Corpses.for(full as unknown as Scene);
        // Far corpse (out of the 200 px range) and a boss's corpse next to the player.
        Corpses.for(controller.scene as unknown as Scene).add(context({ x: 500, y: 0 }), vi.fn());
        Corpses.for(controller.scene as unknown as Scene).add(
            context({ x: 10, y: 0, boss: true }),
            vi.fn()
        );
        const castSpell = vi.spyOn(spell, "castSpell");
        controller.request(spell as unknown as CastableSpell);
        expect(castSpell).not.toHaveBeenCalled();
        expect(resource.adjustValue).not.toHaveBeenCalled();
        expect(scene.tweens.addCounter).not.toHaveBeenCalled();
        // Not castable (like out of mana): no prime either.
        expect(controller.primed).toBeNull();
        Corpses.peek(controller.scene as unknown as Scene)?.cleanup();
    });

    it("casts at the nearest raisable corpse within 200 px", () => {
        const { spell, scene, resource } = make();
        const full = {
            ...scene,
            events: { on: vi.fn(), off: vi.fn(), once: vi.fn(), emit: vi.fn() },
        };
        const controller = controllerFor(spell, full);
        const registry = Corpses.for(controller.scene as unknown as Scene);
        registries.push(registry);
        registry.add(context({ x: 10, y: 0, boss: true }), vi.fn());
        const near = registry.add(context({ x: 150, y: 0 }), vi.fn());
        spell.scene = controller.scene as never;
        const castSpell = vi.spyOn(spell, "castSpell");
        controller.request(spell as unknown as CastableSpell);
        expect(castSpell).toHaveBeenCalledWith(near);
        expect(resource.adjustValue).toHaveBeenCalledWith(-40);
    });
});

describe("slot availability follows raisable corpses in range", () => {
    function watched() {
        const made = make();
        // resource is mana 100 >= 40 and no cooldown: only the corpse gates it.
        Object.assign(made.spell, { watchingResource: true, enabled: false });
        (made.spell as unknown as { casting: unknown }).casting = undefined;
        Object.assign(made.spell.player, { casting: { notifyDisabled: vi.fn() } });
        return made;
    }

    it("is not castable with no corpse, and castable once one is in range", () => {
        const { spell, corpse } = watched();
        expect(spell.checkReady()).toBe(false);
        spell.syncAvailability();
        expect(spell.button.setEnabled).not.toHaveBeenCalled();
        corpse(context({ x: 150, y: 0 }));
        expect(spell.checkReady()).toBe(true);
        spell.syncAvailability();
        expect(spell.button.setEnabled).toHaveBeenLastCalledWith(true);
    });

    it("ignores boss and out-of-range (200 px) corpses", () => {
        const { spell, corpse } = watched();
        corpse(context({ x: 201, y: 0 }));
        corpse(context({ x: 10, y: 0, boss: true }));
        expect(spell.checkReady()).toBe(false);
    });

    it("greys out again when the player walks out of range, and back in", () => {
        const { spell, corpse } = watched();
        corpse(context({ x: 150, y: 0 }));
        spell.syncAvailability();
        spell.enabled = true;
        spell.player.x = 400;
        spell.syncAvailability();
        expect(spell.button.setEnabled).toHaveBeenLastCalledWith(false);
        expect(spell.player.casting?.notifyDisabled).toHaveBeenCalledWith(spell);
        spell.enabled = false;
        spell.player.x = 100;
        spell.syncAvailability();
        expect(spell.button.setEnabled).toHaveBeenLastCalledWith(true);
    });

    it("greys out when the corpse is consumed or decomposes", () => {
        const { spell, corpse, registry } = watched();
        const c = corpse(context({ x: 100, y: 0 }));
        spell.enabled = true;
        registry.consume(c);
        spell.syncAvailability();
        expect(spell.button.setEnabled).toHaveBeenLastCalledWith(false);
        const d = corpse(context({ x: 100, y: 0 }));
        spell.enabled = true;
        registry.remove(d);
        spell.syncAvailability();
        expect(spell.checkReady()).toBe(false);
    });

    it("does nothing to a spell that is not being monitored", () => {
        const { spell, corpse } = watched();
        Object.assign(spell, { watchingResource: false });
        corpse(context({ x: 100, y: 0 }));
        spell.syncAvailability();
        expect(spell.button.setEnabled).not.toHaveBeenCalled();
    });
});

describe("a raised healer heals the player once", () => {
    function healerRaise(hp: number) {
        const made = make(1); // statShare 0.5
        const health = { stats: { max: 200 }, getValue: () => hp, adjustValue: vi.fn() };
        Object.assign(made.spell.player, { health });
        (made.minion as { alive?: boolean }).alive = true;
        (made.spell.player as { alive: boolean }).alive = true;
        (made.scene.time as { delayedCall: unknown }).delayedCall = vi.fn((_ms, fn) => {
            fn();
            return { remove: vi.fn() };
        });
        const c = made.corpse(context({ combat_type: "healer", key: "egbert" }));
        return { ...made, health, c };
    }

    it("heals now (25% of max x statShare) when the player is damaged", () => {
        const { spell, health, c } = healerRaise(100);
        spell.castSpell(c as never);
        expect(health.adjustValue).toHaveBeenCalledTimes(1);
        expect(health.adjustValue).toHaveBeenCalledWith(25, "heal", false);
    });

    it("waits for the first hit at full health, heals once, then never again", () => {
        const { spell, scene, health, c } = healerRaise(200);
        spell.castSpell(c as never);
        expect(health.adjustValue).not.toHaveBeenCalled();
        (health as { getValue: () => number }).getValue = () => 150;
        scene.events.emit("player:hit");
        scene.events.emit("player:hit");
        expect(health.adjustValue).toHaveBeenCalledTimes(1);
        expect(health.adjustValue).toHaveBeenCalledWith(25, "heal", false);
    });

    it("never heals a player the pending hit killed", () => {
        const { spell, scene, health, c } = healerRaise(200);
        spell.castSpell(c as never);
        (spell.player as { alive: boolean }).alive = false;
        (health as { getValue: () => number }).getValue = () => 0;
        scene.events.emit("player:hit");
        expect(health.adjustValue).not.toHaveBeenCalled();
    });

    it("never heals for melee or ranged corpses, and releases its hit listener on cleanup", () => {
        const { spell, scene, health, corpse } = healerRaise(200);
        spell.castSpell(corpse(context({ combat_type: "ranged" })) as never);
        scene.events.emit("player:hit");
        expect(health.adjustValue).not.toHaveBeenCalled();
        spell.castSpell(corpse(context({ combat_type: "healer" })) as never);
        expect(scene.events.listenerCount("player:hit")).toBe(1);
        spell.cleanup();
        spell.cleanup();
        expect(scene.events.listenerCount("player:hit")).toBe(0);
    });
});

describe("a raised minion never leaves a raisable corpse", () => {
    function perishing(end: MinionEnd) {
        const scene = {
            events: new Events.EventEmitter(),
            time: { delayedCall: vi.fn(() => ({ remove: vi.fn() })) },
            tweens: { add: vi.fn(() => ({ remove: vi.fn() })) },
            physics: { world: { disable: vi.fn() } },
        };
        const registry = Corpses.for(scene as unknown as Scene);
        registries.push(registry);
        const minion = Object.create(Minion.prototype) as Minion;
        Object.assign(minion, {
            scene,
            scene_events: scene.events,
            source: "RaiseUndead",
            alive: true,
            cleaned: false,
            lifespan_timer: null,
            attack_timer: null,
            hold_timer: null,
            death_timer: null,
            fade: null,
            banes: { cleanup: vi.fn() },
            health: { remove: vi.fn() },
            monster: {
                key: "baby-ghoul",
                death: vi.fn(),
                anims: { isPlaying: false },
                off: vi.fn(),
                once: vi.fn(),
            },
            body: { setVelocity: vi.fn() },
            emit: vi.fn(),
        });
        const finish = {
            killed: () => minion.die(),
            expired: () => minion.expire(),
            replaced: () => minion.dismiss(),
        }[end];
        return { registry, minion, finish };
    }

    it.each(["killed", "expired", "replaced"] as const)("%s leaves no corpse", (end) => {
        const { registry, minion, finish } = perishing(end);
        finish();
        expect(minion.alive).toBe(false);
        expect(registry.list()).toEqual([]);
    });

    it("does not announce itself as a killed enemy", () => {
        const { minion, finish } = perishing("killed");
        const scene = minion.scene as unknown as { events: Events.EventEmitter };
        const killed = vi.fn();
        scene.events.on("enemy:killed", killed);
        scene.events.on("enemy:dead", killed);
        finish();
        expect(killed).not.toHaveBeenCalled();
    });
});
