import { Events, GameObjects } from "phaser";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Doom, { DOOM_GRACE_MS } from "./Doom";
import Spell from "./Spell";
import Banes from "@entities/UI/Banes";
import Enemy from "@entities/Enemy/Enemy";
import { ENEMY_KILLED, diedWith } from "@entities/Enemy/death";
import { attachEffects, fakeClock } from "@entities/Effects/testEffects";
import { SPELL_DEFS, SPELL_RECIPES, type SpellOptions } from "@/types/game";
import { canLearn } from "@/lib/classKits";
import store from "@store";
import { setBaseStats, setStats } from "@store/gameReducer";

// Mock only the Sprite/HUD constructor, retaining the real paid cast path.
vi.mock("./Spell", async (importActual) => {
    const actual = await importActual<typeof import("./Spell")>();
    class SpellStub {
        level = 1;
        slotState = "primary";
        constructor(config: Record<string, unknown>) {
            Object.assign(this, config);
        }
        cleanup() {}
    }
    for (const key of ["castSpell", "stateEffect", "startCooldown"] as const)
        Object.defineProperty(SpellStub.prototype, key, {
            value: Object.getOwnPropertyDescriptor(actual.default.prototype, key)!.value,
        });
    return { default: SpellStub };
});

function fixture() {
    let hp = 10000;
    let mana = 500;
    const timers: {
        delay: number;
        removed: boolean;
        remove: ReturnType<typeof vi.fn>;
        fire(): void;
    }[] = [];
    const labels: { destroy: ReturnType<typeof vi.fn> }[] = [];
    const scene = {
        events: new Events.EventEmitter(),
        add: {
            bitmapText: vi.fn(() => {
                const label = {
                    setOrigin() {
                        return this;
                    },
                    setTint() {
                        return this;
                    },
                    destroy: vi.fn(),
                };
                labels.push(label);
                return label;
            }),
        },
        time: {
            delayedCall: vi.fn((delay: number, callback: () => void) => {
                const timer = {
                    delay,
                    removed: false,
                    remove: vi.fn(() => {
                        timer.removed = true;
                    }),
                    fire: () => {
                        if (!timer.removed) callback();
                    },
                };
                timers.push(timer);
                return timer;
            }),
        },
    };
    const events = new Events.EventEmitter();
    const enemy = Object.assign(Object.create(Enemy.prototype) as Enemy, {
        uuid: "target",
        alive: true,
        active: true,
        scene,
        base_stats: { damage: 50, speed: 50 },
        stats: { damage: 50, speed: 50 },
        health: { getValue: () => hp },
        hit: vi.fn(({ power }: { power: number }) => {
            hp = Math.max(0, hp - power);
        }),
        add: vi.fn(),
        bestiaryId: () => "baby-ghoul",
        once: events.once.bind(events),
        off: events.off.bind(events),
    });
    // Real Banes consumption, Effects, snapshots and stat recalculation; the
    // effects run on their own clock so `timers` holds only Doom's delay.
    const banes = new Banes(scene as never, enemy);
    enemy.banes = banes;
    const effectClock = fakeClock();
    attachEffects(enemy, effectClock.clock);
    const player = {
        resource: {
            name: "mana",
            adjustValue: vi.fn((amount: number) => {
                mana += amount;
            }),
        },
        banes: { modify: <T>(stats: T) => stats },
        isCritical: vi.fn(() => true),
    };
    const spell = new Doom({ scene, player } as unknown as SpellOptions);
    Object.assign(spell, { typedCost: 80, setCooldown: vi.fn() });
    const death = () => {
        const snapshot = enemy.deathContext();
        scene.events.emit(ENEMY_KILLED, snapshot);
        enemy.alive = false;
        enemy.active = false;
        return snapshot;
    };
    return {
        spell,
        enemy,
        banes,
        effectClock,
        player,
        scene,
        events,
        timers,
        labels,
        death,
        hp: () => hp,
        setHp: (value: number) => {
            hp = value;
        },
        mana: () => mana,
    };
}

beforeEach(() => {
    store.dispatch(setBaseStats({ critical_chance: 10, magic_power: 100 }));
    store.dispatch(setStats({ critical_chance: 100, magic_power: 100 }));
    vi.spyOn(Math, "random").mockReturnValue(0.5);
});
afterEach(() => vi.restoreAllMocks());

describe("Doom", () => {
    it("pays 80 Mana once and starts its 8s cooldown without dealing immediate damage", () => {
        const f = fixture();
        f.spell.castSpell(f.enemy);
        expect(f.spell.manualTarget).toBe(true);
        expect(f.mana()).toBe(420);
        expect(f.enemy.hit).not.toHaveBeenCalled();
        expect(f.spell.setCooldown).toHaveBeenCalledOnce();
        expect(f.banes.hasKind("doom")).toBe(true);
        expect(f.timers[0]!.delay).toBe(6000);
        // The effect outlives the delay, so the hit and a lethal death still see it.
        expect(f.effectClock.live()[0]!.delay).toBe(6000 + DOOM_GRACE_MS);
        expect(f.scene.add.bitmapText).toHaveBeenCalledWith(0, -55, expect.any(String), "DOOM", 16);
    });

    it.each([1, 2, 3] as const)(
        "hits once at expiry with level %s power and no surviving-target refund",
        (level) => {
            const f = fixture();
            f.spell.level = level;
            f.spell.castSpell(f.enemy);
            f.timers[0]!.fire();
            f.timers[0]!.fire();
            expect(f.enemy.hit).toHaveBeenCalledExactlyOnceWith({
                power: expect.closeTo([370, 499.5, 666][level - 1]!),
                type: "magic",
                crit: false,
                source: { kind: "spell", id: "Doom" },
            });
            expect(f.mana()).toBe(420);
            expect(f.banes.hasKind("doom")).toBe(false);
            expect(f.labels[0]!.destroy).toHaveBeenCalledOnce();
        }
    );

    it.each([
        [0.0999, true, 555],
        [0.1, false, 370],
    ] as const)("rolls base crit only at RNG %s", (rng, crit, power) => {
        const f = fixture();
        vi.mocked(Math.random).mockReturnValue(rng);
        f.spell.castSpell(f.enemy);
        f.timers[0]!.fire();
        expect(f.enemy.hit).toHaveBeenCalledWith(expect.objectContaining({ power, crit }));
        expect(f.player.isCritical).not.toHaveBeenCalled();
    });

    it("consumption counts one bane, cancels damage and refunds 40 Mana once", () => {
        const f = fixture();
        f.spell.castSpell(f.enemy);
        expect(f.banes.consumeAll()).toBe(1);
        expect(f.banes.consumeAll()).toBe(0);
        f.timers[0]!.fire();
        f.death();
        expect(f.enemy.hit).not.toHaveBeenCalled();
        expect(f.mana()).toBe(460);
        expect(f.timers[0]!.removed).toBe(true);
        expect(f.effectClock.live()).toEqual([]);
    });

    it("refunds death while active, preserving the bane in the death snapshot", () => {
        const f = fixture();
        f.spell.castSpell(f.enemy);
        const context = f.death();
        expect(diedWith(context, "doom")).toBe(true);
        f.scene.events.emit(ENEMY_KILLED, context);
        f.timers[0]!.fire();
        expect(f.mana()).toBe(460);
        expect(f.enemy.hit).not.toHaveBeenCalled();
        expect(f.banes.hasKind("doom")).toBe(false);
    });

    it("retains lethal-expiry state until the real deferred death snapshot, without repeating damage", () => {
        const f = fixture();
        f.setHp(100);
        f.spell.castSpell(f.enemy);
        f.timers[0]!.fire();
        f.timers[0]!.fire();
        expect(f.hp()).toBe(0);
        expect(f.enemy.alive).toBe(true);
        expect(f.mana()).toBe(420);
        const context = f.death();
        expect(diedWith(context, "doom")).toBe(true);
        expect(f.enemy.hit).toHaveBeenCalledOnce();
        expect(f.mana()).toBe(460);
    });

    it("never hits an already-zero-health target awaiting death", () => {
        const f = fixture();
        f.spell.castSpell(f.enemy);
        f.setHp(0);
        f.timers[0]!.fire();
        f.death();
        expect(f.enemy.hit).not.toHaveBeenCalled();
        expect(f.mana()).toBe(460);
    });

    it("does not refund a later death after nonlethal natural expiry", () => {
        const f = fixture();
        f.spell.castSpell(f.enemy);
        f.timers[0]!.fire();
        f.death();
        expect(f.mana()).toBe(420);
    });

    it.each(["destroy", "cleanup", "inactive"])(
        "cancels pending damage on %s without refund",
        (mode) => {
            const f = fixture();
            f.spell.castSpell(f.enemy);
            if (mode === "destroy") f.events.emit(GameObjects.Events.DESTROY);
            else if (mode === "cleanup") {
                f.spell.cleanup();
                f.spell.cleanup();
            } else f.enemy.active = false;
            f.timers[0]!.fire();
            expect(f.enemy.hit).not.toHaveBeenCalled();
            expect(f.mana()).toBe(420);
            expect(f.banes.hasKind("doom")).toBe(false);
            expect(f.events.listenerCount(GameObjects.Events.DESTROY)).toBe(0);
            if (mode === "cleanup") expect(f.scene.events.listenerCount(ENEMY_KILLED)).toBe(0);
        }
    );

    it("releases external listeners and timers even if cleaned again after destruction", () => {
        const f = fixture();
        const cleanup = vi.spyOn(Spell.prototype, "cleanup");
        f.spell.castSpell(f.enemy);
        f.spell.cleanup();
        Object.assign(f.spell, { scene: undefined });
        f.spell.cleanup();
        expect(f.scene.events.listenerCount(ENEMY_KILLED)).toBe(0);
        expect(f.timers[0]!.removed).toBe(true);
        expect(f.events.listenerCount(GameObjects.Events.DESTROY)).toBe(0);
        expect(f.labels[0]!.destroy).toHaveBeenCalledOnce();
        expect(cleanup).toHaveBeenCalledTimes(2);
    });

    it("ignores unrelated deaths and safely replaces an early recast", () => {
        const f = fixture();
        f.spell.castSpell(f.enemy);
        f.scene.events.emit(ENEMY_KILLED, { id: "other" });
        expect(f.mana()).toBe(420);
        f.spell.castSpell(f.enemy);
        f.timers[0]!.fire();
        expect(f.enemy.hit).not.toHaveBeenCalled();
        expect(f.banes.consumeAll()).toBe(1);
        expect(f.mana()).toBe(380);
    });

    it("uses fixed delay/cost/cooldown and gates learning to Necromancer", () => {
        expect(SPELL_DEFS.Doom).toMatchObject({
            cost: { mana: 80 },
            cooldown: 8,
            school: "death",
            targetKind: "enemy",
        });
        expect(SPELL_RECIPES.Doom).toEqual({
            materials: { bone: 10, ichor: 6, "grave-dust": 3 },
            coins: 80,
            special: "void-pearl",
        });
        expect(canLearn("Occultist", null, "Doom")).toBe(false);
        expect(canLearn("Occultist", { class: "necromancer", second: "Occultist" }, "Doom")).toBe(
            true
        );
        expect(canLearn("Mage", { class: "warlock", second: "Occultist" }, "Doom")).toBe(false);
    });
});
