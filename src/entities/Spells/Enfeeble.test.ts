import { Events } from "phaser";
import { describe, it, expect, vi, afterEach } from "vitest";
import Enfeeble, { ENFEEBLE_TINT } from "./Enfeeble";
import Banes from "@entities/UI/Banes";
import Enemy from "@entities/Enemy/Enemy";
import { attachEffects } from "@entities/Effects/testEffects";
import type { SpellOptions, PassiveType, SpellType } from "@/types/game";
import { ABILITY_SLOTS } from "@/types/game";
import { augmentParams } from "@/lib/augments";
import { playerAugments } from "@helpers/playerAugments";
import store from "@store";
import { loadGame } from "@store/gameReducer";

// Spell base (a Phaser Sprite) replaced with a plain class at the entity seam.
vi.mock("./Spell", () => ({
    default: class {
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        cleanup(): void {}
        augmentParams(id: Parameters<typeof augmentParams>[1]) {
            return augmentParams(playerAugments(), id);
        }
    },
}));

type Timer = {
    delay: number;
    callback: (...a: unknown[]) => void;
    callbackScope: unknown;
    args?: unknown[];
    remove: ReturnType<typeof vi.fn>;
};

const makeScene = () => {
    const timers: Timer[] = [];
    const scene = {
        events: new Events.EventEmitter(),
        time: {
            addEvent: vi.fn((cfg: Omit<Timer, "remove">) => {
                const t = { ...cfg, remove: vi.fn() };
                timers.push(t);
                return t;
            }),
        },
    };
    const fire = (t: Timer) => t.callback.apply(t.callbackScope, t.args ?? []);
    return { scene, timers, fire };
};

const makeEnemy = (scene: unknown) => {
    const enemy = Object.create(Enemy.prototype) as Enemy;
    Object.assign(enemy, {
        alive: true,
        base_stats: { damage: 100, speed: 50 },
        stats: { damage: 100, speed: 50 },
        monster: { setTint: vi.fn(), clearTint: vi.fn() },
    });
    enemy.banes = new Banes(scene as never, enemy);
    attachEffects(enemy, (scene as { time: never }).time);
    return enemy;
};

const setup = () => {
    const s = makeScene();
    const spell = new Enfeeble({ scene: s.scene } as unknown as SpellOptions);
    Object.assign(spell, { name: "enfeeble" });
    const enemy = makeEnemy(s.scene);
    return { ...s, spell, enemy };
};

describe("Enfeeble", () => {
    it("consumption removes the bane, its source tint and pending tint timer", () => {
        const { spell, enemy, timers } = setup();
        spell.effect(enemy);
        expect(enemy.banes.consumeAll()).toBe(1);
        expect(enemy.effects.has("enfeeble")).toBe(false);
        expect(timers[0]!.remove).toHaveBeenCalledOnce();
        expect(timers[1]!.remove).toHaveBeenCalledOnce();
        expect(spell.timers.size).toBe(0);
        expect(enemy.monster.clearTint).toHaveBeenCalledOnce();
        expect(enemy.banes.consumeAll()).toBe(0);
        expect(enemy.monster.clearTint).toHaveBeenCalledOnce();
    });

    it("cuts enemy damage by 90% for the duration and tints it", () => {
        const { spell, enemy, timers } = setup();
        spell.effect(enemy);
        expect(enemy.stats.damage).toBeCloseTo(10);
        expect(enemy.stats.speed).toBe(50);
        expect(enemy.monster.setTint).toHaveBeenCalledWith(ENFEEBLE_TINT);
        expect(timers[0]!.delay).toBe(10000);
        expect(spell.cooldown).toBe(5);
    });

    it("reverts damage and tint on expiry", () => {
        const { spell, enemy, timers, fire } = setup();
        spell.effect(enemy);
        fire(timers[0]!); // bane expiry
        expect(enemy.stats.damage).toBe(100);
        fire(timers[1]!); // spell clearEffect
        expect(enemy.monster.clearTint).toHaveBeenCalled();
        expect(spell.timers.size).toBe(0);
    });

    it("does not touch an enemy that died mid-debuff", () => {
        const { spell, enemy, timers, fire } = setup();
        spell.effect(enemy);
        enemy.alive = false;
        fire(timers[1]!);
        expect(enemy.monster.clearTint).not.toHaveBeenCalled();
    });

    it("cleanup releases the pending clear timer (idempotent)", () => {
        const { spell, enemy, timers } = setup();
        spell.effect(enemy);
        spell.cleanup();
        spell.cleanup();
        expect(timers[1]!.remove).toHaveBeenCalledTimes(1);
        expect(spell.timers.size).toBe(0);
    });

    it("casting on a second enemy does not strand the first one's tint", () => {
        const { spell, enemy, scene, timers, fire } = setup();
        const other = makeEnemy(scene);
        spell.effect(enemy);
        spell.effect(other);
        timers.forEach(fire);
        expect(enemy.monster.clearTint).toHaveBeenCalled();
        expect(other.monster.clearTint).toHaveBeenCalled();
        expect(enemy.stats.damage).toBe(100);
        expect(other.stats.damage).toBe(100);
    });

    it("repeat casts on the same enemy fully revert and never corrupt base damage", () => {
        const { spell, enemy, timers, fire } = setup();
        for (let i = 0; i < 3; i++) {
            const start = timers.length;
            spell.effect(enemy);
            expect(enemy.stats.damage).toBeCloseTo(10);
            timers.slice(start).forEach(fire);
            expect(enemy.stats.damage).toBe(100);
            expect(enemy.base_stats.damage).toBe(100);
        }
        expect(enemy.monster.clearTint).toHaveBeenCalledTimes(3);
    });

    describe("Withering (legendary)", () => {
        const equip = (passives: PassiveType[], loadout: SpellType[]) =>
            store.dispatch(
                loadGame({
                    level: { currentLevel: 50, xpRemaining: 0, toNextLevel: 0 },
                    character: "Occultist",
                    currentArea: "forest",
                    learnedSpells: Object.fromEntries(loadout.map((id) => [id, 1])),
                    abilityLoadout: [
                        ...loadout,
                        ...Array<null>(ABILITY_SLOTS - loadout.length).fill(null),
                    ],
                    learnedPassives: passives,
                    passiveLoadout: [
                        ...passives,
                        ...Array<null>(ABILITY_SLOTS - passives.length).fill(null),
                    ],
                })
            );
        const hit = (enemy: Enemy) => {
            const health = { getValue: () => 1000, adjustValue: vi.fn() };
            Object.assign(enemy, { health, scene_events: { emit: vi.fn() } });
            enemy.hit({ power: 100, type: "magic", source: { kind: "spell", id: "Frostbolt" } });
            return -(health.adjustValue.mock.calls[0]![0] as number);
        };
        afterEach(() => equip([], []));

        it("Enfeebled enemies take x1.15 damage; others are unchanged", () => {
            equip(["Withering"], ["Enfeeble"]);
            const { spell, enemy, scene } = setup();
            const other = makeEnemy(scene);
            spell.effect(enemy);
            const power = (e: Enemy) => {
                const health = { getValue: () => 1000, adjustValue: vi.fn() };
                Object.assign(e, { health, scene_events: { emit: vi.fn() } });
                e.hit({ power: 100, type: "magic", source: { kind: "spell", id: "Frostbolt" } });
                return -(health.adjustValue.mock.calls[0]![0] as number);
            };
            expect(power(enemy)).toBeCloseTo(115);
            expect(power(other)).toBe(100);
        });

        it("reverts when the Enfeeble expires", () => {
            equip(["Withering"], ["Enfeeble"]);
            const { spell, enemy, timers, fire } = setup();
            spell.effect(enemy);
            fire(timers[0]!);
            expect(enemy.effects.damageTakenMultiplier()).toBe(1);
        });

        it("does nothing without the passive, or when Enfeeble is not equipped", () => {
            equip([], ["Enfeeble"]);
            const a = setup();
            a.spell.effect(a.enemy);
            expect(a.enemy.effects.damageTakenMultiplier()).toBe(1);
            equip(["Withering"], ["Frostbolt"]);
            const b = setup();
            b.spell.effect(b.enemy);
            expect(b.enemy.effects.damageTakenMultiplier()).toBe(1);
            expect(hit(b.enemy)).toBe(100);
        });

        it("stacks with Contagion (both can be equipped; Withering still applies)", () => {
            equip(["Withering", "Contagion"], ["Enfeeble"]);
            const { spell, enemy } = setup();
            spell.effect(enemy);
            expect(enemy.effects.damageTakenMultiplier()).toBeCloseTo(1.15);
        });
    });
});
