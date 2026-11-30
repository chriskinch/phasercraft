import { describe, it, expect, vi } from "vitest";
import Invocation from "./Invocation";

// clearEffect is the channel teardown. It runs when the channel ends naturally
// (Invocation's own timer) and when the CastingController breaks the channel
// early via interruptChannel. Both must fully release the effect: cancel the
// pending natural-end timer and remove the regen boon (which carries its own
// duration timer and would otherwise run to full duration after the channel is
// gone), then restore the player. Exercised against the real prototype with a
// constructor-free fake — no Phaser boot — matching the other lifecycle tests.

interface InvocationUnderTest {
    timer?: { remove: ReturnType<typeof vi.fn> };
    player: {
        boons: { removeEffect: ReturnType<typeof vi.fn> };
        idle: ReturnType<typeof vi.fn>;
        hero: { clearTint: ReturnType<typeof vi.fn> };
        body: { setMaxVelocity: ReturnType<typeof vi.fn> };
    };
    clearEffect(): void;
    interruptChannel(): void;
}

function makeInvocation(): InvocationUnderTest {
    const spell = Object.create(Invocation.prototype) as InvocationUnderTest;
    spell.timer = { remove: vi.fn() };
    spell.player = {
        boons: { removeEffect: vi.fn() },
        idle: vi.fn(),
        hero: { clearTint: vi.fn() },
        body: { setMaxVelocity: vi.fn() },
    };
    return spell;
}

describe("Invocation.clearEffect", () => {
    it("cancels the pending natural-end timer", () => {
        const spell = makeInvocation();

        spell.clearEffect();

        expect(spell.timer!.remove).toHaveBeenCalledTimes(1);
    });

    it("removes the regen boon so the effect never outlives the channel", () => {
        const spell = makeInvocation();

        spell.clearEffect();

        expect(spell.player.boons.removeEffect).toHaveBeenCalledWith(spell);
    });

    it("restores the player (idle, clears the tint, resets max velocity)", () => {
        const spell = makeInvocation();

        spell.clearEffect();

        expect(spell.player.idle).toHaveBeenCalledTimes(1);
        expect(spell.player.hero.clearTint).toHaveBeenCalledTimes(1);
        expect(spell.player.body.setMaxVelocity).toHaveBeenCalledWith(10000);
    });

    // The early-break path and the natural-end timer can both reach clearEffect
    // for one cast, so it must be safe to run twice.
    it("is idempotent — a second call does not throw", () => {
        const spell = makeInvocation();

        spell.clearEffect();

        expect(() => spell.clearEffect()).not.toThrow();
        expect(spell.player.boons.removeEffect).toHaveBeenCalledTimes(2);
    });

    // The guard means a fake without a timer (never cast) tears down cleanly.
    it("does not throw when no timer was scheduled", () => {
        const spell = makeInvocation();
        spell.timer = undefined;

        expect(() => spell.clearEffect()).not.toThrow();
        expect(spell.player.boons.removeEffect).toHaveBeenCalledWith(spell);
    });
});

describe("Invocation.interruptChannel", () => {
    it("ends the effect by delegating to clearEffect", () => {
        const spell = makeInvocation();
        const clearEffect = vi.spyOn(
            Invocation.prototype as unknown as { clearEffect: () => void },
            "clearEffect"
        );

        spell.interruptChannel();

        expect(clearEffect).toHaveBeenCalledTimes(1);
        clearEffect.mockRestore();
    });
});

// Echo: other casts take 1 s off Invocation's cooldown, via augmentParams.
describe("Invocation Echo", () => {
    function echoSpell(equipped: string[]) {
        const spell = Object.create(Invocation.prototype) as Invocation;
        const reduceCooldown = vi.spyOn(spell, "reduceCooldown").mockImplementation(() => {});
        vi.spyOn(spell, "augmentParams").mockImplementation(((id: string) =>
            equipped.includes(id) && id === "echo" ? { cooldownCutSec: 1 } : null) as never);
        return { spell, reduceCooldown };
    }
    const other = {} as never;

    it("cuts 1 s from Invocation's cooldown per other spell cast", () => {
        const { spell, reduceCooldown } = echoSpell(["echo"]);
        spell.onSpellCast(other);
        spell.onSpellCast(other);
        expect(reduceCooldown).toHaveBeenCalledTimes(2);
        expect(reduceCooldown).toHaveBeenCalledWith(1);
    });

    it("does nothing without Echo (inactive or Invocation not slotted)", () => {
        const { spell, reduceCooldown } = echoSpell([]);
        spell.onSpellCast(other);
        expect(reduceCooldown).not.toHaveBeenCalled();
    });

    it("ignores Invocation's own cast", () => {
        const { spell, reduceCooldown } = echoSpell(["echo"]);
        spell.onSpellCast(spell);
        expect(reduceCooldown).not.toHaveBeenCalled();
    });

    it("stacks with Surge: both equipped, the cut still applies", () => {
        const { spell, reduceCooldown } = echoSpell(["surge", "echo"]);
        spell.onSpellCast(other);
        expect(reduceCooldown).toHaveBeenCalledWith(1);
    });

    it("releases its listener on cleanup", () => {
        const { spell } = echoSpell(["echo"]);
        const off = vi.fn();
        Object.assign(spell, { scene: { events: { off } }, timer: undefined });
        vi.spyOn(Object.getPrototypeOf(Invocation.prototype), "cleanup").mockImplementation(
            () => {}
        );
        spell.cleanup();
        expect(off).toHaveBeenCalledWith("spell:cast", spell.onSpellCast, spell);
    });
});

// Surge: instant cast; the regen runs its full duration without a channel.
describe("Invocation Surge", () => {
    function surgeSpell(equipped: string[]) {
        const spell = Object.create(Invocation.prototype) as Invocation;
        const fake = spell as unknown as { player: unknown; scene: unknown };
        vi.spyOn(spell, "augmentParams").mockImplementation(((id: string) =>
            equipped.includes(id) ? {} : null) as never);
        spell.channelDuration = 5;
        spell.duration = 5;
        const player = {
            boons: { addEffect: vi.fn(), removeEffect: vi.fn() },
            hero: { setTint: vi.fn(), clearTint: vi.fn() },
            body: { setMaxVelocity: vi.fn() },
            idle: vi.fn(),
            root: vi.fn(),
            resource: { name: "mana", adjustValue: vi.fn() },
        };
        const timer = { remove: vi.fn() };
        const addEvent = vi.fn(() => timer);
        fake.player = player;
        fake.scene = { time: { addEvent } };
        return { spell, player, addEvent };
    }

    it("is an instant cast with Surge, a channel without it", () => {
        expect(surgeSpell(["surge"]).spell.channelTime()).toBe(0);
        expect(surgeSpell([]).spell.channelTime()).toBe(5);
    });

    it("does not root the player, so other spells and movement stay available", () => {
        const { spell, player } = surgeSpell(["surge"]);
        spell.effect();
        expect(player.root).not.toHaveBeenCalled();
        expect(player.body.setMaxVelocity).not.toHaveBeenCalled();
        expect(player.boons.addEffect).toHaveBeenCalledWith(spell);
    });

    it("runs the regen for the full duration on the scene clock", () => {
        const { spell, addEvent } = surgeSpell(["surge"]);
        spell.effect();
        const calls = addEvent.mock.calls as unknown as [{ delay: number; repeat?: number }][];
        // Regen ticks (5 s / 0.5 s = 10) and the natural-end timer (5 s + 1 ms).
        expect(calls[0]![0]!.repeat).toBe(9);
        expect(calls[1]![0]!.delay).toBe(5001);
    });

    it("ends without force-idling or touching velocity mid-action", () => {
        const { spell, player } = surgeSpell(["surge"]);
        spell.effect();
        spell.clearEffect();
        expect(player.boons.removeEffect).toHaveBeenCalledWith(spell);
        expect(player.hero.clearTint).toHaveBeenCalled();
        expect(player.idle).not.toHaveBeenCalled();
        expect(player.body.setMaxVelocity).not.toHaveBeenCalled();
    });

    it("is unchanged without Surge: roots, channels, idles on end", () => {
        const { spell, player } = surgeSpell([]);
        spell.effect();
        expect(player.root).toHaveBeenCalledTimes(1);
        expect(player.body.setMaxVelocity).toHaveBeenCalledWith(10);
        spell.clearEffect();
        expect(player.idle).toHaveBeenCalledTimes(1);
        expect(player.body.setMaxVelocity).toHaveBeenLastCalledWith(10000);
    });

    it("does not stack-break Echo: another spell cast still cuts the cooldown", () => {
        const { spell } = surgeSpell(["surge", "echo"]);
        const cut = vi.spyOn(spell, "reduceCooldown").mockImplementation(() => {});
        vi.spyOn(spell, "augmentParams").mockImplementation(((id: string) =>
            id === "echo" ? { cooldownCutSec: 1 } : id === "surge" ? {} : null) as never);
        spell.onSpellCast({} as never);
        expect(cut).toHaveBeenCalledWith(1);
    });
});
