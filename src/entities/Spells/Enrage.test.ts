import { describe, it, expect, vi } from "vitest";
import Enrage from "./Enrage";
import { AUGMENT_PARAMS } from "@/lib/augments";
import { ENEMY_KILLED } from "@entities/Enemy/death";
import type { DeathContext } from "@entities/Enemy/death";

// The player's active augments, read live by the spell; tests set them per case.
const augments = vi.hoisted(() => ({ active: [] as string[] }));
vi.mock("@helpers/playerAugments", () => ({
    playerAugments: () => augments.active,
    watchAugments: () => () => {},
}));

// Constructor-free fake against the real prototype (no Phaser boot).
interface EnrageUnderTest {
    timer?: {
        remove: ReturnType<typeof vi.fn>;
        reset: ReturnType<typeof vi.fn>;
        getRemaining: ReturnType<typeof vi.fn>;
    };
    duration: number;
    scene: {
        time: { addEvent: ReturnType<typeof vi.fn>; delayedCall: ReturnType<typeof vi.fn> };
        events: { on: ReturnType<typeof vi.fn>; off: ReturnType<typeof vi.fn> };
    };
    player: {
        boons: {
            addEffect: ReturnType<typeof vi.fn>;
            contains: ReturnType<typeof vi.fn>;
            extendEffect: ReturnType<typeof vi.fn>;
            calculate: ReturnType<typeof vi.fn>;
        };
        health: {
            stats: { max: number };
            getValue: ReturnType<typeof vi.fn>;
            on: ReturnType<typeof vi.fn>;
            off: ReturnType<typeof vi.fn>;
        };
        hero: { setTint: ReturnType<typeof vi.fn>; clearTint: ReturnType<typeof vi.fn> };
    };
    effect(): void;
    refreshDuration(): void;
    onEnemyKilled(context: DeathContext): void;
}

function makeEnrage(): EnrageUnderTest {
    const spell = Object.create(Enrage.prototype) as EnrageUnderTest;
    spell.duration = 8;
    const timer = () => ({ remove: vi.fn(), reset: vi.fn(), getRemaining: vi.fn(() => 4000) });
    spell.scene = {
        time: { addEvent: vi.fn(timer), delayedCall: vi.fn(timer) },
        events: { on: vi.fn(), off: vi.fn() },
    };
    spell.player = {
        boons: {
            addEffect: vi.fn(),
            contains: vi.fn(() => false),
            extendEffect: vi.fn(),
            calculate: vi.fn(),
        },
        health: { stats: { max: 100 }, getValue: vi.fn(() => 100), on: vi.fn(), off: vi.fn() },
        hero: { setTint: vi.fn(), clearTint: vi.fn() },
    };
    return spell;
}

const kill = (killer: DeathContext["killer"] = "player") => ({ killer }) as DeathContext;

describe("Enrage", () => {
    it("cleanup releases the kill listener and timer, idempotently", () => {
        const spell = makeEnrage();
        spell.effect();
        const timer = spell.timer!;
        const proto = Object.getPrototypeOf(Enrage.prototype) as { cleanup(): void };
        const superCleanup = vi.spyOn(proto, "cleanup").mockImplementation(() => {});

        (spell as unknown as Enrage).cleanup();
        (spell as unknown as Enrage).cleanup();

        expect(timer.remove).toHaveBeenCalledTimes(1);
        expect(spell.scene.events.off).toHaveBeenCalledWith(
            ENEMY_KILLED,
            (spell as unknown as Enrage).onEnemyKilled,
            spell
        );
        superCleanup.mockRestore();
    });

    describe("Bloodlust", () => {
        const { extendSec, maxExtendSec } = AUGMENT_PARAMS.bloodlust;
        const active = () => {
            const spell = makeEnrage();
            spell.effect();
            spell.player.boons.contains.mockReturnValue(true);
            return spell;
        };

        it("each player kill during Enrage adds extendSec to the boon and its timer", () => {
            augments.active = ["bloodlust"];
            const spell = active();
            const first = spell.timer!;

            spell.onEnemyKilled(kill());
            spell.onEnemyKilled(kill());

            expect(spell.player.boons.extendEffect).toHaveBeenCalledTimes(2);
            expect(spell.player.boons.extendEffect).toHaveBeenCalledWith(spell, extendSec * 1000);
            expect(first.remove).toHaveBeenCalledWith(false);
            expect(spell.scene.time.delayedCall.mock.calls[0]![0]).toBe(4000 + extendSec * 1000);
        });

        it("caps the total extension at maxExtendSec, then resets on recast and refresh", () => {
            augments.active = ["bloodlust"];
            const spell = active();
            const kills = Math.ceil(maxExtendSec / extendSec) + 4;

            for (let i = 0; i < kills; i++) spell.onEnemyKilled(kill());

            const total = spell.player.boons.extendEffect.mock.calls.reduce(
                (sum, [, ms]) => sum + (ms as number),
                0
            );
            expect(total).toBeCloseTo(maxExtendSec * 1000);

            spell.effect();
            spell.onEnemyKilled(kill());
            expect(spell.player.boons.extendEffect).toHaveBeenCalledTimes(
                maxExtendSec / extendSec + 1
            );

            for (let i = 0; i < kills; i++) spell.onEnemyKilled(kill());
            spell.player.boons.extendEffect.mockClear();
            spell.refreshDuration();
            spell.onEnemyKilled(kill());
            expect(spell.player.boons.extendEffect).toHaveBeenCalledTimes(1);
        });

        it("does nothing without the augment, for non-player kills or an ended Enrage", () => {
            const spell = active();
            augments.active = [];
            spell.onEnemyKilled(kill());
            augments.active = ["bloodlust"];
            spell.onEnemyKilled(kill("minion"));
            spell.onEnemyKilled(kill("enemy"));
            spell.player.boons.contains.mockReturnValue(false);
            spell.onEnemyKilled(kill());

            expect(spell.player.boons.extendEffect).not.toHaveBeenCalled();
            expect(spell.scene.time.delayedCall).not.toHaveBeenCalled();
        });

        it("stacks with Berserk: its presence does not change the extension", () => {
            augments.active = ["bloodlust", "berserk"];
            const spell = active();

            spell.onEnemyKilled(kill());

            expect(spell.player.boons.extendEffect).toHaveBeenCalledWith(spell, extendSec * 1000);
        });
    });

    describe("Berserk", () => {
        const { bonusMultiplier } = AUGMENT_PARAMS.berserk;
        const base = {
            critical_chance: 10,
            attack_power: (bs: number) => bs * 0.2,
            health_regen_value: (bs: number) => bs,
            health_regen_rate: -0.25,
        };
        const values = (hp: number) => {
            const spell = makeEnrage();
            spell.player.health.getValue.mockReturnValue(hp);
            const value = (
                spell as unknown as {
                    berserkValue(v: typeof base): typeof base;
                }
            ).berserkValue(base);
            const read = (key: string, bs = 100) => {
                const v = (value as unknown as Record<string, number | ((b: number) => number)>)[
                    key
                ]!;
                return typeof v === "function" ? v(bs) : v;
            };
            return { spell, read };
        };

        it("is unchanged without the augment (regen kept)", () => {
            augments.active = ["bloodlust"];
            const { read } = values(10);
            expect(read("critical_chance")).toBe(10);
            expect(read("attack_power")).toBe(20);
            expect(read("health_regen_value")).toBe(100);
            expect(read("health_regen_rate")).toBe(-0.25);
        });

        it("doubles the bonuses below the threshold, normal at or above it", () => {
            augments.active = ["berserk"];
            const low = values(39).read;
            expect(low("critical_chance")).toBe(10 * bonusMultiplier);
            expect(low("attack_power")).toBe(20 * bonusMultiplier);
            for (const hp of [40, 100]) {
                const { read } = values(hp);
                expect(read("critical_chance")).toBe(10);
                expect(read("attack_power")).toBe(20);
            }
        });

        it("never gives HP regen while equipped, at any HP", () => {
            augments.active = ["berserk"];
            for (const hp of [10, 40, 100]) {
                const { read } = values(hp);
                expect(read("health_regen_value")).toBe(0);
                expect(read("health_regen_rate")).toBeCloseTo(0);
            }
        });

        it("re-evaluates live as HP crosses the threshold", () => {
            augments.active = ["berserk"];
            const { spell, read } = values(100);
            expect(read("critical_chance")).toBe(10);
            spell.player.health.getValue.mockReturnValue(30);
            expect(read("critical_chance")).toBe(10 * bonusMultiplier);
        });

        it("recomputes stats only when the threshold is crossed, and unwatches at the end", () => {
            augments.active = ["berserk"];
            const spell = makeEnrage();
            spell.effect();
            spell.player.boons.contains.mockReturnValue(true);
            const recheck = spell.player.health.on.mock.calls[0]![1] as () => void;

            recheck();
            expect(spell.player.boons.calculate).not.toHaveBeenCalled();
            spell.player.health.getValue.mockReturnValue(20);
            recheck();
            recheck();
            expect(spell.player.boons.calculate).toHaveBeenCalledTimes(1);

            spell.player.boons.contains.mockReturnValue(false);
            (spell as unknown as { clearEffect(): void }).clearEffect();
            expect(spell.player.health.off).toHaveBeenCalledWith("change", recheck);
        });

        it("stacks with Bloodlust (both active: bonus doubled and kills still extend)", () => {
            augments.active = ["bloodlust", "berserk"];
            const { read } = values(10);
            expect(read("attack_power")).toBe(20 * bonusMultiplier);
        });
    });
});
