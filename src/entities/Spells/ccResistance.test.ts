import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import store from "@store";
import { loadGame } from "@store/gameReducer";
import { ENEMY_DOT_DEFS } from "@entities/UI/baneDefs";
import Enemy from "@entities/Enemy/Enemy";
import Miniboss from "@entities/Enemy/Miniboss";
import AscensionBoss from "@entities/Enemy/boss/AscensionBoss";
import Banes from "@entities/UI/Banes";
import { attachEffects } from "@entities/Effects/testEffects";
import type { EffectId } from "@entities/Effects/effectDefs";
import type { SpellOptions } from "@/types/game";
import type { PlayerName } from "@entities/Player/AssignClass";
import { SPELL_VALUES } from "@/lib/spellValues";
import { playerRootDuration } from "@helpers/playerEffectBonuses";
import Frostbolt from "./Frostbolt";
import BattleStomp from "./BattleStomp";
import Charge from "./Charge";
import SnareTrap from "./SnareTrap";
import SiphonSoul from "./SiphonSoul";
import Enfeeble from "./Enfeeble";
import Verdict from "./Verdict";
import { hittable } from "@entities/Enemy/hittable.testutil";

// Keep real spell constructors/metadata and Effects application; replace only
// the Sprite/scene UI seam. The clock executes expiry at exact game times.
vi.mock("./Spell", () => ({
    default: class {
        level = 1;
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        setValue() {
            return { amount: 20, crit: false };
        }
        cleanup() {}
        augmentParams() {
            return null;
        }
    },
}));

function clock() {
    let now = 0;
    const timers: { at: number; removed: boolean; remove: () => void; fire: () => void }[] = [];
    function delayedCall(
        delay: number,
        callback: (...args: unknown[]) => void,
        args: unknown[] = [],
        scope?: unknown
    ) {
        const timer = {
            at: now + delay,
            removed: false,
            remove: vi.fn(() => {
                timer.removed = true;
            }),
            fire: () => callback.apply(scope, args),
        };
        timers.push(timer);
        return timer;
    }
    return {
        timers,
        time: {
            delayedCall: vi.fn(delayedCall),
            addEvent: vi.fn(
                (config: {
                    delay: number;
                    callback: (...args: unknown[]) => void;
                    args?: unknown[];
                    callbackScope?: unknown;
                }) => delayedCall(config.delay, config.callback, config.args, config.callbackScope)
            ),
        },
        advance(ms: number) {
            now += ms;
            for (const timer of timers) {
                if (!timer.removed && timer.at <= now) {
                    timer.removed = true;
                    timer.fire();
                }
            }
        },
    };
}

function fixture(Entity: typeof Enemy) {
    const gameClock = clock();
    const enemy = Object.create(Entity.prototype) as Enemy;
    const banes = new Banes({ time: gameClock.time } as never, enemy);
    banes.applyDot = vi.fn();
    Object.assign(enemy, {
        banes,
        base_stats: { speed: 100, damage: 100 },
        stats: { speed: 100, damage: 100 },
        body: { setMaxVelocity: vi.fn(), checkCollision: { none: false } },
        monster: {
            anims: { pause: vi.fn(), resume: vi.fn() },
            setTint: vi.fn(),
            clearTint: vi.fn(),
        },
        ...hittable(),
    });
    const effects = attachEffects(enemy, gameClock.time as never);
    const player = {
        banes: { modify: () => ({ attack_power: 0 }) },
        body: { setMaxVelocity: vi.fn() },
        idle: vi.fn(),
        stats: { magic_power: 60 },
        centre: () => ({ x: 0, y: 0 }),
    };
    const scene = { time: gameClock.time, events: { emit: vi.fn(), on: vi.fn(), off: vi.fn() } };
    const config = (spellType: string) => ({ player, scene, spellType }) as unknown as SpellOptions;
    return { enemy, banes, effects, gameClock, config, player, scene };
}

const entities = [
    ["normal", Enemy, 1],
    ["miniboss", Miniboss, 0.5],
    ["trial boss", AscensionBoss, 0.5],
] as const;

describe.each(entities)("%s CC duration", (_name, Entity, mult) => {
    it.each([
        [BattleStomp, "battle-stomp"],
        [Charge, "charge"],
        [Verdict, "verdict"],
    ] as const)("expires a real stun at the resisted duration", (SpellClass, id) => {
        const { enemy, effects, gameClock, config } = fixture(Entity);
        const spell = new SpellClass(config(SpellClass.name));
        effects.apply({ id, source: spell, durationMs: spell.duration * 1000 });
        expect(enemy.isStunned()).toBe(true);
        gameClock.advance(spell.duration * mult * 1000 - 1);
        expect(enemy.isStunned()).toBe(true);
        gameClock.advance(1);
        expect(enemy.isStunned()).toBe(false);
    });

    it("shortens Frostbolt's slow and tint together, retaining full strength", () => {
        const { enemy, effects, gameClock, config } = fixture(Entity);
        const spell = new Frostbolt(config("Frostbolt"));
        spell.target = enemy;
        spell.effect(enemy);
        const duration = spell.duration;
        expect(enemy.stats.speed).toBe(50);
        gameClock.advance(duration * mult * 1000 - 1);
        expect(enemy.stats.speed).toBe(50);
        gameClock.advance(1);
        expect(enemy.stats.speed).toBe(100);
        expect(effects.has("frostbolt")).toBe(false);
        gameClock.advance(1);
        expect(enemy.monster.clearTint).toHaveBeenCalledOnce();
        expect(spell.duration).toBe(duration);
    });

    it("shortens SnareTrap's root without changing damage or collision behavior", () => {
        const { enemy, gameClock, config } = fixture(Entity);
        const spell = new SnareTrap(config("SnareTrap"));
        spell.triggerTrap(enemy);
        expect(enemy.body.checkCollision.none).toBe(true);
        expect(enemy.health.adjustValue).toHaveBeenCalledWith(-spell.trapDamage, "bleed", false);
        gameClock.advance(spell.duration * mult * 1000 - 1);
        expect(enemy.body.checkCollision.none).toBe(true);
        gameClock.advance(1);
        expect(enemy.body.setMaxVelocity).toHaveBeenLastCalledWith(10000, 10000);
        expect(enemy.body.checkCollision.none).toBe(false);
    });

    it("expires only Siphon's enemy root while leaving channel and drain active", () => {
        const { enemy, gameClock, config, player, scene } = fixture(Entity);
        const spell = new SiphonSoul(config("SiphonSoul"));
        spell.emitter = { stop: vi.fn() } as unknown as SiphonSoul["emitter"];
        spell.effect(enemy);
        gameClock.advance(spell.duration * mult * 1000 - 1);
        expect(enemy.body.checkCollision.none).toBe(true);
        gameClock.advance(1);
        expect(enemy.body.checkCollision.none).toBe(false);
        expect(enemy.monster.anims.resume).toHaveBeenCalledOnce();
        expect(player.body.setMaxVelocity).toHaveBeenCalledExactlyOnceWith(0, 0);
        expect(spell.emitter!.stop).not.toHaveBeenCalled();
        expect(scene.events.emit).not.toHaveBeenCalled();
        expect(spell.duration).toBe(SPELL_VALUES.SiphonSoul.duration);
    });

    it("retains non-CC Enfeeble duration and strength", () => {
        const { enemy, banes, gameClock, config } = fixture(Entity);
        const spell = new Enfeeble(config("Enfeeble"));
        spell.effect(enemy);
        expect(enemy.stats.damage).toBe(10);
        expect(banes.hasKind("weaken")).toBe(true);
        gameClock.advance(spell.duration * 1000 - 1);
        expect(enemy.stats.damage).toBe(10);
        gameClock.advance(1);
        expect(enemy.stats.damage).toBe(100);
        expect(banes.hasKind("weaken")).toBe(false);
    });
});

it("refreshes a boss bane from its base duration and cleans up pending expiry", () => {
    const { enemy, effects, gameClock, config } = fixture(Miniboss);
    const spell = new Frostbolt(config("Frostbolt"));
    const apply = () =>
        effects.apply({
            id: "frostbolt",
            source: spell,
            durationMs: spell.duration * 1000,
            stats: spell.value,
        });
    apply();
    const first = gameClock.timers[0];
    gameClock.advance(1000);
    apply();
    expect(first!.remove).toHaveBeenCalledOnce();
    gameClock.advance(spell.duration * 500 - 1);
    expect(enemy.stats.speed).toBe(50);
    effects.cleanup();
    effects.cleanup();
    expect(gameClock.timers[1]!.remove).toHaveBeenCalledOnce();
    gameClock.advance(1);
    expect(enemy.stats.speed).toBe(50);
    expect(spell.duration).toBe(SPELL_VALUES.Frostbolt.duration);
});

it.each([
    ["slow", "thrall-slow"],
    ["stun", "charge"],
    ["frozen", "petrify"],
] as const)("resists every %s effect centrally, by its cc tag", (_cc, id: EffectId) => {
    const { effects, gameClock } = fixture(AscensionBoss);
    effects.apply({ id, durationMs: 8000 });
    gameClock.advance(3999);
    expect(effects.has(id)).toBe(true);
    gameClock.advance(1);
    expect(effects.has(id)).toBe(false);
});

it("does not mutate a shared stun duration when applied to a mixed pack", () => {
    const normal = fixture(Enemy);
    const boss = fixture(Miniboss);
    const spell = new BattleStomp(normal.config("BattleStomp"));
    const request = {
        id: "battle-stomp",
        source: spell,
        durationMs: spell.duration * 1000,
    } as const;
    boss.effects.apply(request);
    normal.effects.apply(request);
    boss.gameClock.advance(spell.duration * 500);
    normal.gameClock.advance(spell.duration * 500);
    expect(boss.enemy.isStunned()).toBe(false);
    expect(normal.enemy.isStunned()).toBe(true);
    expect(spell.duration).toBe(SPELL_VALUES.BattleStomp.duration);
});

it.each(["interrupt", "cleanup"] as const)("cancels Siphon's root timer on %s", (action) => {
    const { enemy, gameClock, config } = fixture(Miniboss);
    const spell = new SiphonSoul(config("SiphonSoul"));
    spell.durationAnimationTimer = {
        remove: vi.fn(),
    } as unknown as SiphonSoul["durationAnimationTimer"];
    spell.setCooldown = vi.fn();
    spell.effect(enemy);
    const timer = gameClock.timers[0];
    if (action === "interrupt") spell.interruptChannel();
    else spell.cleanup();
    spell.cleanup();
    expect(timer!.remove).toHaveBeenCalledOnce();
    expect(enemy.body.checkCollision.none).toBe(false);
    expect(enemy.monster.anims.resume).toHaveBeenCalledOnce();
    gameClock.advance(5000);
    expect(enemy.monster.anims.resume).toHaveBeenCalledOnce();
});

it("keeps an enemy Snare Trap still holds rooted when Siphon's root ends (#698)", () => {
    const { enemy, gameClock, config } = fixture(Miniboss);
    const siphon = new SiphonSoul(config("SiphonSoul"));
    const snare = new SnareTrap(config("SnareTrap"));
    siphon.effect(enemy);
    gameClock.advance(1000);
    snare.triggerTrap(enemy);
    // Snare's own (resisted) 3 s ends at 4 s; Siphon's resisted 2.5 s at 2.5 s.
    gameClock.advance(1500);
    expect(enemy.isRooted()).toBe(true);
    expect(enemy.monster.anims.resume).not.toHaveBeenCalled();
    gameClock.advance(1500);
    expect(enemy.isRooted()).toBe(false);
    expect(enemy.body.checkCollision.none).toBe(false);
    expect(enemy.monster.anims.resume).toHaveBeenCalledOnce();
});

it("can expire Siphon's root after the target was destroyed", () => {
    const { enemy, gameClock, config } = fixture(Miniboss);
    const spell = new SiphonSoul(config("SiphonSoul"));
    spell.effect(enemy);
    Object.assign(enemy, { body: undefined });
    expect(() => gameClock.advance(spell.duration * 500)).not.toThrow();
});

// Passives S2 (docs/specs/passives.md → Rules): the player's effect-duration
// bonus extends the CC they apply, and boss resistance still applies after it.
describe.each(entities)(
    "%s CC duration with Patience (+15%% effect duration)",
    (_name, Entity, mult) => {
        beforeEach(() => {
            store.dispatch(
                loadGame({
                    level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 }, // all passive slots open
                    character: "Warrior",
                    currentArea: "forest",
                    learnedPassives: ["Patience"],
                    passiveLoadout: ["Patience", null, null, null, null],
                })
            );
        });
        afterEach(() => {
            store.dispatch(
                loadGame({ learnedPassives: [], passiveLoadout: [null, null, null, null, null] })
            );
        });

        it.each([
            [BattleStomp, "battle-stomp", SPELL_VALUES.BattleStomp.duration],
            [Charge, "charge", SPELL_VALUES.Charge.duration],
            [Verdict, "verdict", SPELL_VALUES.Verdict.duration],
        ] as const)("stuns for the extended, then resisted, duration", (SpellClass, id, base) => {
            const { enemy, effects, gameClock, config } = fixture(Entity);
            const spell = new SpellClass(config(SpellClass.name));
            expect(spell.duration).toBeCloseTo(base * 1.15);
            effects.apply({ id, source: spell, durationMs: spell.duration * 1000 });
            gameClock.advance(base * 1.15 * mult * 1000 - 1);
            expect(enemy.isStunned()).toBe(true);
            gameClock.advance(1);
            expect(enemy.isStunned()).toBe(false);
        });

        it("slows for Frostbolt's extended, then resisted, duration", () => {
            const { enemy, gameClock, config } = fixture(Entity);
            const spell = new Frostbolt(config("Frostbolt"));
            spell.target = enemy;
            spell.effect(enemy);
            const extendedMs = SPELL_VALUES.Frostbolt.duration * 1.15 * 1000;
            gameClock.advance(extendedMs * mult - 1);
            expect(enemy.stats.speed).toBe(50);
            gameClock.advance(1);
            expect(enemy.stats.speed).toBe(100);
        });

        it("roots with Snare Trap for longer and bleeds in whole extra ticks", () => {
            const { enemy, banes, gameClock, config } = fixture(Entity);
            const spell = new SnareTrap(config("SnareTrap"));
            spell.triggerTrap(enemy);
            gameClock.advance(SPELL_VALUES.SnareTrap.duration * 1.15 * mult * 1000 - 1);
            expect(enemy.isRooted()).toBe(true);
            gameClock.advance(1);
            expect(enemy.isRooted()).toBe(false);
            // 5 s / 1 s bleed at +15% = 5.75 → 6 s (whole ticks); a DoT, not CC.
            expect(ENEMY_DOT_DEFS.bleed.durationMs).toBe(5000);
            expect(banes.applyDot).toHaveBeenCalledWith(
                expect.objectContaining({ kind: "bleed", source: "player", durationMs: 6000 })
            );
        });
    }
);

// Deep Chill (#913): frost slows are 40% stronger and last 50% longer (the
// shared slow seam, read live per cast); boss resistance still applies after it.
describe.each(entities)("%s Frostbolt slow with Deep Chill", (_name, Entity, mult) => {
    const equip = (character: PlayerName, ...passives: ("DeepChill" | "Patience")[]) =>
        store.dispatch(
            loadGame({
                level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 }, // all passive slots open
                character,
                currentArea: "forest",
                learnedPassives: passives,
                passiveLoadout: [...passives, ...Array<null>(5 - passives.length).fill(null)],
            })
        );
    afterEach(() => {
        store.dispatch(
            loadGame({ learnedPassives: [], passiveLoadout: [null, null, null, null, null] })
        );
    });

    function cast() {
        const { enemy, gameClock, config } = fixture(Entity);
        const spell = new Frostbolt(config("Frostbolt"));
        spell.target = enemy;
        spell.effect(enemy);
        return { enemy, gameClock, spell };
    }

    it("slows 40% harder (50% → 70%) for 50% longer, then resisted", () => {
        equip("Mage", "DeepChill");
        const { enemy, gameClock } = cast();
        expect(enemy.stats.speed).toBeCloseTo(30);
        gameClock.advance(SPELL_VALUES.Frostbolt.duration * 1.5 * mult * 1000 - 1);
        expect(enemy.stats.speed).toBeCloseTo(30);
        gameClock.advance(1);
        expect(enemy.stats.speed).toBe(100);
        // The tint timer follows the same chilled, resisted duration.
        expect(enemy.monster.clearTint).not.toHaveBeenCalled();
        gameClock.advance(1);
        expect(enemy.monster.clearTint).toHaveBeenCalledOnce();
    });

    it("adds its duration bonus to effect duration (Patience: × 1.65)", () => {
        equip("Mage", "DeepChill", "Patience");
        const { enemy, gameClock } = cast();
        gameClock.advance(SPELL_VALUES.Frostbolt.duration * 1.65 * mult * 1000 - 1);
        expect(enemy.stats.speed).toBeCloseTo(30);
        gameClock.advance(1);
        expect(enemy.stats.speed).toBe(100);
    });

    it("is off when inactive: a Warrior has no frost school", () => {
        equip("Warrior", "DeepChill");
        const { enemy, gameClock } = cast();
        expect(enemy.stats.speed).toBe(50);
        gameClock.advance(SPELL_VALUES.Frostbolt.duration * mult * 1000);
        expect(enemy.stats.speed).toBe(100);
    });

    it("applies to the next cast after it is equipped mid-run", () => {
        equip("Mage");
        const { enemy, spell } = cast();
        expect(enemy.stats.speed).toBe(50);
        equip("Mage", "DeepChill");
        spell.effect(enemy);
        expect(enemy.stats.speed).toBeCloseTo(30);
    });
});

// Rootbound (#915): earth roots last 30% longer (the shared root seam, added to
// the effect-duration bonus); boss resistance still applies after it.
describe.each(entities)("%s Snare Trap root with Rootbound", (_name, Entity, mult) => {
    const equip = (character: PlayerName, ...passives: ("Rootbound" | "Patience")[]) =>
        store.dispatch(
            loadGame({
                level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 }, // all passive slots open
                character,
                currentArea: "forest",
                learnedPassives: passives,
                passiveLoadout: [...passives, ...Array<null>(5 - passives.length).fill(null)],
            })
        );
    afterEach(() => {
        store.dispatch(
            loadGame({ learnedPassives: [], passiveLoadout: [null, null, null, null, null] })
        );
    });

    function rootedFor(seconds: number) {
        const { enemy, banes, gameClock, config } = fixture(Entity);
        new SnareTrap(config("SnareTrap")).triggerTrap(enemy);
        gameClock.advance(seconds * mult * 1000 - 1);
        expect(enemy.isRooted()).toBe(true);
        gameClock.advance(1);
        expect(enemy.isRooted()).toBe(false);
        return { banes };
    }

    it("roots 30% longer (× 1.3), then resisted; the bleed is not a root", () => {
        equip("Ranger", "Rootbound");
        const { banes } = rootedFor(SPELL_VALUES.SnareTrap.duration * 1.3);
        expect(banes.applyDot).toHaveBeenCalledWith(
            expect.objectContaining({ kind: "bleed", durationMs: ENEMY_DOT_DEFS.bleed.durationMs })
        );
    });

    it("adds its bonus to effect duration (Patience: × 1.45)", () => {
        equip("Ranger", "Rootbound", "Patience");
        rootedFor(SPELL_VALUES.SnareTrap.duration * 1.45);
    });

    it("is off when inactive: a Warrior has no earth school", () => {
        equip("Warrior", "Rootbound");
        rootedFor(SPELL_VALUES.SnareTrap.duration);
    });

    it("extends only exact-earth roots: not a combo-school (nature) or dark one", () => {
        equip("Mage", "Rootbound");
        expect(playerRootDuration("SnareTrap", 6, 1)).toBeCloseTo(7.8);
        expect(playerRootDuration("Entangle", 3, 1)).toBe(3);
        expect(playerRootDuration("SiphonSoul", 5, 1)).toBe(5);
    });
});
