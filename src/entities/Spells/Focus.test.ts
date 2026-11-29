import { describe, it, expect, vi } from "vitest";
import Focus from "./Focus";
import { AUGMENT_PARAMS } from "@/lib/augments";
import { PLAYER_DAMAGE_DEALT } from "@entities/Enemy/events";
import type { PlayerDamageEvent } from "@entities/Enemy/events";

// The player's active augments, read live by the spell; tests set them per case.
const augments = vi.hoisted(() => ({ active: [] as string[] }));
vi.mock("@helpers/playerAugments", () => ({ playerAugments: () => augments.active }));

// Constructor-free fake against the real prototype (no Phaser boot), matching
// the other Spell lifecycle tests.
interface FocusUnderTest {
    duration: number;
    value: Focus["value"];
    timer?: {
        remove: ReturnType<typeof vi.fn>;
        reset: ReturnType<typeof vi.fn>;
        getRemaining: ReturnType<typeof vi.fn>;
    };
    scene: {
        time: { addEvent: ReturnType<typeof vi.fn>; delayedCall: ReturnType<typeof vi.fn> };
        events: { on: ReturnType<typeof vi.fn>; off: ReturnType<typeof vi.fn> };
    };
    player: {
        boons: {
            addEffect: ReturnType<typeof vi.fn>;
            contains: ReturnType<typeof vi.fn>;
            extendEffect: ReturnType<typeof vi.fn>;
            removeEffect: ReturnType<typeof vi.fn>;
        };
        hero: { setTint: ReturnType<typeof vi.fn>; clearTint: ReturnType<typeof vi.fn> };
    };
    icon_name: string;
    effect(): void;
    clearEffect(): void;
    refreshDuration(): void;
    onDamageDealt(event: PlayerDamageEvent): void;
}

function makeFocus(): FocusUnderTest {
    const spell = Object.create(Focus.prototype) as FocusUnderTest;
    spell.duration = 6;
    spell.icon_name = "focus";
    spell.value = {
        critical_chance: 15,
        attack_speed: (bs: number) => bs * -0.25,
    };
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
            removeEffect: vi.fn(),
        },
        hero: { setTint: vi.fn(), clearTint: vi.fn() },
    };
    return spell;
}

describe("Focus", () => {
    it("adds itself as a boon, tints the hero and schedules expiry after duration", () => {
        const spell = makeFocus();

        spell.effect();

        expect(spell.player.boons.addEffect).toHaveBeenCalledWith(spell);
        expect(spell.player.hero.setTint).toHaveBeenCalledTimes(1);
        const cfg = spell.scene.time.addEvent.mock.calls[0]![0];
        expect(cfg.delay).toBe(6001);
        expect(cfg.callback).toBe(spell.clearEffect);
        expect(spell.timer).toBeDefined();
    });

    it("grants +crit and a shorter (faster) attack interval", () => {
        const spell = makeFocus();
        expect(spell.value.critical_chance).toBe(15);
        expect(spell.value.attack_speed(0.9)).toBeCloseTo(-0.225);
    });

    it("clears the tint on expiry once the boon is gone", () => {
        const spell = makeFocus();
        spell.effect();

        spell.clearEffect();

        expect(spell.player.hero.clearTint).toHaveBeenCalledTimes(1);
        expect(spell.timer).toBeUndefined();
    });

    it("keeps the tint if the boon was re-applied", () => {
        const spell = makeFocus();
        spell.player.boons.contains.mockReturnValue(true);

        spell.clearEffect();

        expect(spell.player.hero.clearTint).not.toHaveBeenCalled();
    });

    it("cleanup removes a pending timer and is idempotent", () => {
        const spell = makeFocus();
        spell.effect();
        const timer = spell.timer!;
        // Bypass Spell.cleanup (needs a full scene); assert Focus's own release.
        const proto = Object.getPrototypeOf(Focus.prototype) as { cleanup(): void };
        const superCleanup = vi.spyOn(proto, "cleanup").mockImplementation(() => {});

        (spell as unknown as Focus).cleanup();
        (spell as unknown as Focus).cleanup();

        expect(timer.remove).toHaveBeenCalledTimes(1);
        expect(spell.timer).toBeUndefined();
        superCleanup.mockRestore();
    });

    it("cleanup releases the damage listener", () => {
        const spell = makeFocus();
        const proto = Object.getPrototypeOf(Focus.prototype) as { cleanup(): void };
        const superCleanup = vi.spyOn(proto, "cleanup").mockImplementation(() => {});

        (spell as unknown as Focus).cleanup();

        expect(spell.scene.events.off).toHaveBeenCalledWith(
            PLAYER_DAMAGE_DEALT,
            (spell as unknown as Focus).onDamageDealt,
            spell
        );
        superCleanup.mockRestore();
    });

    describe("Tunnel Vision", () => {
        const { extendSec, maxExtendSec } = AUGMENT_PARAMS.tunnelVision;
        const crit = (source: PlayerDamageEvent["source"] = { kind: "weapon" }) =>
            ({ crit: true, source }) as PlayerDamageEvent;
        const active = () => {
            const spell = makeFocus();
            spell.effect();
            spell.player.boons.contains.mockReturnValue(true);
            return spell;
        };

        it("each crit while active adds extendSec to the boon and its timer", () => {
            augments.active = ["tunnelVision"];
            const spell = active();
            const first = spell.timer!;

            spell.onDamageDealt(crit());
            spell.onDamageDealt(crit({ kind: "spell", id: "Fireball" }));

            expect(spell.player.boons.extendEffect).toHaveBeenCalledTimes(2);
            expect(spell.player.boons.extendEffect).toHaveBeenCalledWith(spell, extendSec * 1000);
            expect(first.remove).toHaveBeenCalledWith(false);
            expect(spell.scene.time.delayedCall.mock.calls[0]![0]).toBe(4000 + extendSec * 1000);
        });

        it("caps the total extension at maxExtendSec, then resets on recast", () => {
            augments.active = ["tunnelVision"];
            const spell = active();
            const hits = Math.ceil(maxExtendSec / extendSec) + 4;

            for (let i = 0; i < hits; i++) spell.onDamageDealt(crit());

            const total = spell.player.boons.extendEffect.mock.calls.reduce(
                (sum, [, ms]) => sum + (ms as number),
                0
            );
            expect(total).toBeCloseTo(maxExtendSec * 1000);
            expect(spell.player.boons.extendEffect).toHaveBeenCalledTimes(maxExtendSec / extendSec);

            spell.effect();
            spell.onDamageDealt(crit());
            expect(spell.player.boons.extendEffect).toHaveBeenCalledTimes(
                maxExtendSec / extendSec + 1
            );
        });

        it("a refresh restarts the cap", () => {
            augments.active = ["tunnelVision"];
            const spell = active();
            for (let i = 0; i < maxExtendSec / extendSec; i++) spell.onDamageDealt(crit());
            spell.player.boons.extendEffect.mockClear();

            spell.refreshDuration();
            spell.onDamageDealt(crit());

            expect(spell.player.boons.extendEffect).toHaveBeenCalledTimes(1);
        });

        it("does nothing without the augment, for non-crits, minion crits or an ended Focus", () => {
            const spell = active();
            augments.active = [];
            spell.onDamageDealt(crit());
            augments.active = ["tunnelVision"];
            spell.onDamageDealt({ crit: false, source: { kind: "weapon" } } as PlayerDamageEvent);
            spell.onDamageDealt(crit({ kind: "minion" }));
            spell.player.boons.contains.mockReturnValue(false);
            spell.onDamageDealt(crit());

            expect(spell.player.boons.extendEffect).not.toHaveBeenCalled();
            expect(spell.scene.time.delayedCall).not.toHaveBeenCalled();
        });

        it("stacks with Afterimage: its presence does not change the extension", () => {
            augments.active = ["tunnelVision", "afterimage"];
            const spell = active();

            spell.onDamageDealt(crit());

            expect(spell.player.boons.extendEffect).toHaveBeenCalledWith(spell, extendSec * 1000);
        });
    });

    describe("Afterimage", () => {
        const { bonusSharePct, durationSec } = AUGMENT_PARAMS.afterimage;
        const share = bonusSharePct / 100;
        const ended = () => {
            const spell = makeFocus();
            spell.effect();
            spell.player.boons.addEffect.mockClear();
            spell.clearEffect();
            return spell;
        };
        const lingering = (spell: FocusUnderTest) =>
            spell.player.boons.addEffect.mock.calls[0]?.[0] as
                | { duration: number; value: Focus["value"] }
                | undefined;

        it("keeps its share of the bonus for its duration when Focus ends", () => {
            augments.active = ["afterimage"];
            const spell = ended();

            const kept = lingering(spell)!;
            expect(kept.duration).toBe(durationSec);
            expect(kept.value.critical_chance).toBeCloseTo(15 * share);
            expect(kept.value.attack_speed(0.9)).toBeCloseTo(-0.225 * share);
        });

        it("does nothing without the augment", () => {
            augments.active = [];
            expect(lingering(ended())).toBeUndefined();
        });

        it("does not linger while Focus is re-applied", () => {
            augments.active = ["afterimage"];
            const spell = makeFocus();
            spell.player.boons.contains.mockReturnValue(true);

            spell.clearEffect();

            expect(spell.player.boons.addEffect).not.toHaveBeenCalled();
        });

        it("a recast and cleanup end the lingering bonus", () => {
            augments.active = ["afterimage"];
            const spell = ended();
            const kept = lingering(spell);

            spell.effect();
            expect(spell.player.boons.removeEffect).toHaveBeenCalledWith(kept);

            spell.clearEffect();
            const proto = Object.getPrototypeOf(Focus.prototype) as { cleanup(): void };
            const superCleanup = vi.spyOn(proto, "cleanup").mockImplementation(() => {});
            spell.player.boons.removeEffect.mockClear();
            (spell as unknown as Focus).cleanup();
            expect(spell.player.boons.removeEffect).toHaveBeenCalledTimes(1);
            superCleanup.mockRestore();
        });

        it("stacks with Tunnel Vision: it starts when the extended Focus ends", () => {
            augments.active = ["tunnelVision", "afterimage"];
            const spell = makeFocus();
            spell.effect();
            spell.player.boons.contains.mockReturnValue(true);
            spell.onDamageDealt({
                crit: true,
                source: { kind: "weapon" },
            } as unknown as PlayerDamageEvent);
            expect(spell.player.boons.extendEffect).toHaveBeenCalled();
            spell.player.boons.addEffect.mockClear();

            spell.player.boons.contains.mockReturnValue(false);
            spell.clearEffect();

            expect(lingering(spell)?.duration).toBe(durationSec);
        });
    });
});
