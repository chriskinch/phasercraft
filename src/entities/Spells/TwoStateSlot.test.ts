import { describe, it, expect, vi, beforeEach } from "vitest";
import { Events } from "phaser";
import Spell from "./Spell";
import type { SlotState, SpellAlternateState, TargetType } from "@/types/game";

vi.mock("@entities/Weapons/Projectile", () => ({ default: vi.fn() }));
vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));
vi.mock("@store", () => ({
    default: { getState: () => ({ game: { stats: { magic_power: 50 } } }) },
}));

// Two-state ability slot (#739): one slot, two states (e.g. Summon ⇄ Command),
// each with its own icon, cost, cooldown, targeting and effect, switched by a
// typed signal the spell raises. Exercised against the real Spell prototype
// with a constructor-free fake (the lifecycle-test seam) — no Phaser boot.

const ALTERNATE: SpellAlternateState = {
    name: "Command",
    icon_name: "icon-command",
    cost: { rage: 5, mana: 10, energy: 5 },
    cooldown: 5,
    energyCooldown: 0,
    targetKind: "enemy",
    castRange: 400,
};

// Test-only two-state spell. Its primary effect "summons" a companion and its
// signal ("companion alive" / "companion gone", an event on the companion) flips
// the slot; the alternate effect "commands" it. Mirrors how a minion spell
// drives the seam without the shared code knowing any spell.
class TwoStateTestSpell extends Spell {
    public companion?: Events.EventEmitter;
    public summons = 0;
    public commands: (TargetType | undefined)[] = [];
    public levelled: number[] = [];

    effect(): void {
        this.summons++;
        this.companion = new Events.EventEmitter();
        this.companion.once("gone", this.onCompanionGone, this);
        this.setSlotState("alternate");
    }

    alternateEffect(target: TargetType | undefined): void {
        this.commands.push(target);
    }

    onCompanionGone(): void {
        this.companion = undefined;
        this.setSlotState("primary");
    }

    // A level change scales the primary state's cast range (stand-in aspect).
    applyLevel(): void {
        this.castRange = 100 * this.level;
        this.levelled.push(this.level);
    }

    cleanup(): void {
        this.companion?.off("gone", this.onCompanionGone, this);
        super.cleanup();
    }
}

interface CounterConfig {
    to: number;
    duration: number;
    onStart(): void;
    onUpdate(tween: { getValue(): number }): void;
    onComplete(): void;
}

// A cooldown counter: getValue() is the elapsed seconds; null once Phaser has
// destroyed it (completed or stopped), which reads as "ready".
interface CounterStub {
    config: CounterConfig;
    value: number | null;
    getValue: () => number | null;
    stop: ReturnType<typeof vi.fn>;
    tick(seconds: number): void;
    finish(): void;
}

function makeCounter(config: CounterConfig): CounterStub {
    const counter: CounterStub = {
        config,
        value: 0,
        getValue: () => counter.value,
        stop: vi.fn(() => {
            counter.value = null;
        }),
        tick(seconds: number) {
            counter.value = seconds;
            config.onUpdate({ getValue: () => seconds });
        },
        finish() {
            counter.value = null;
            config.onComplete();
        },
    };
    return counter;
}

function makeSpell(resourceValue = 100) {
    const spell = Object.create(TwoStateTestSpell.prototype) as TwoStateTestSpell;
    const counters: CounterStub[] = [];
    const resource = {
        name: "mana",
        value: resourceValue,
        getValue: vi.fn(() => resource.value),
        adjustValue: vi.fn((amount: number) => {
            resource.value += amount;
        }),
        on: vi.fn(),
        off: vi.fn(),
    };
    const button = {
        swapIcon: vi.fn(),
        showCooldown: vi.fn(),
        hideCooldown: vi.fn(),
        setCooldownText: vi.fn(),
        setEnabled: vi.fn(),
        setEvents: vi.fn(),
        out: vi.fn(),
        cleanup: vi.fn(),
    };
    const casting = { notifyDisabled: vi.fn() };
    const scene = {
        events: { on: vi.fn(), off: vi.fn(), emit: vi.fn() },
        tweens: {
            addCounter: vi.fn((config: CounterConfig) => {
                const counter = makeCounter(config);
                counters.push(counter);
                counter.config.onStart();
                return counter;
            }),
        },
    };
    Object.assign(spell, {
        scene,
        player: { resource, casting },
        button,
        // What the constructor sets up for a spell with an alternate state.
        name: "summon",
        icon_name: "icon-summon",
        cost: { rage: 30, mana: 60, energy: 40 },
        typedCost: 60,
        cooldown: 30,
        energyCooldown: 0,
        targetKind: "none",
        alternate: ALTERNATE,
        slotState: "primary" satisfies SlotState,
        hasAnimation: false,
        enabled: true,
        level: 1,
        watchingResource: true,
        commands: [],
        summons: 0,
        levelled: [],
    });
    return { spell, counters, resource, button, casting, scene };
}

const enemy = { x: 10, y: 0, alive: true } as unknown as TargetType;

describe("Two-state slot: switching on the spell's signal", () => {
    it("starts in the primary state", () => {
        const { spell } = makeSpell();

        expect(spell.slotState).toBe("primary");
        expect(spell.icon_name).toBe("icon-summon");
    });

    it("switches A → B → A on the signal, swapping icon, cost, cooldown and targeting", () => {
        const { spell, button } = makeSpell();

        spell.castSpell();
        expect(spell.slotState).toBe("alternate");
        expect(spell).toMatchObject({
            icon_name: "icon-command",
            typedCost: 10,
            cooldown: 5,
            energyCooldown: 0,
            targetKind: "enemy",
            castRange: 400,
        });
        expect(button.swapIcon).toHaveBeenLastCalledWith("icon-command");

        spell.companion!.emit("gone");
        expect(spell.slotState).toBe("primary");
        expect(spell).toMatchObject({
            icon_name: "icon-summon",
            typedCost: 60,
            cooldown: 30,
            energyCooldown: 0,
            targetKind: "none",
            castRange: undefined,
        });
        expect(button.swapIcon).toHaveBeenLastCalledWith("icon-summon");
    });

    it("runs each state's own effect", () => {
        const { spell } = makeSpell();

        spell.castSpell();
        spell.castSpell(enemy);

        expect(spell.summons).toBe(1);
        expect(spell.commands).toEqual([enemy]);
    });

    it("is a no-op when already in the requested state", () => {
        const { spell, button, casting } = makeSpell();

        spell.setSlotState("primary");

        expect(button.swapIcon).not.toHaveBeenCalled();
        expect(casting.notifyDisabled).not.toHaveBeenCalled();
    });

    it("cancels this slot's uncommitted cast (prime, approach, wind-up) on a switch", () => {
        const { spell, casting } = makeSpell();

        spell.setSlotState("alternate");

        expect(casting.notifyDisabled).toHaveBeenCalledWith(spell);
    });

    it("re-checks readiness against the new state's cost", () => {
        // 30 mana: can't afford the primary (60) but can the alternate (10).
        const { spell, button } = makeSpell(30);
        spell.enabled = false;

        spell.setSlotState("alternate");

        expect(spell.enabled).toBe(true);
        expect(button.setEnabled).toHaveBeenLastCalledWith(true);
    });

    it("leaves a killed (cooldown-delay) spell off on a switch", () => {
        const { spell } = makeSpell();
        Object.assign(spell, { watchingResource: false, enabled: false });

        spell.setSlotState("alternate");

        expect(spell.enabled).toBe(false);
    });
});

describe("Two-state slot: per-state cost and cooldown on cast", () => {
    it("charges the cast state's cost even when its effect switches the slot", () => {
        const { spell, resource } = makeSpell();

        spell.castSpell();

        expect(resource.adjustValue).toHaveBeenCalledWith(-60);
    });

    it("starts the cast state's cooldown in the background while the other state is live", () => {
        const { spell, counters, button } = makeSpell();

        spell.castSpell();

        expect(counters).toHaveLength(1);
        expect(counters[0]!.config).toMatchObject({ to: 30, duration: 30000 });
        // The alternate is live and ready; the primary's countdown isn't shown.
        expect(spell.cooldownTimer).toBeUndefined();
        expect(spell.checkCooldown()).toBe(true);
        expect(button.showCooldown).not.toHaveBeenCalled();
        counters[0]!.tick(10);
        expect(button.setCooldownText).not.toHaveBeenCalled();
    });

    it("charges and cools down the alternate with its own values", () => {
        const { spell, counters, resource, button } = makeSpell();
        spell.castSpell();

        spell.castSpell(enemy);

        expect(resource.adjustValue).toHaveBeenLastCalledWith(-10);
        expect(counters[1]!.config).toMatchObject({ to: 5, duration: 5000 });
        expect(spell.cooldownTimer).toBe(counters[1]);
        expect(button.showCooldown).toHaveBeenCalled();
        counters[1]!.tick(2);
        expect(button.setCooldownText).toHaveBeenLastCalledWith(3);
        expect(spell.checkCooldown()).toBe(false);
    });

    it("shows the primary's remaining cooldown when the slot returns to it", () => {
        const { spell, counters, button } = makeSpell();
        spell.castSpell();
        counters[0]!.tick(12);
        button.showCooldown.mockClear();

        spell.companion!.emit("gone");

        expect(spell.cooldownTimer).toBe(counters[0]);
        expect(button.showCooldown).toHaveBeenCalled();
        expect(button.setCooldownText).toHaveBeenLastCalledWith(18);
        expect(spell.checkReady()).toBe(false);
        // From here the live countdown drives the button again.
        counters[0]!.tick(20);
        expect(button.setCooldownText).toHaveBeenLastCalledWith(10);
    });

    it("returns ready when the primary's cooldown finished while the alternate was live", () => {
        const { spell, counters, button } = makeSpell(200);
        spell.castSpell();
        button.hideCooldown.mockClear();
        counters[0]!.finish();
        expect(button.hideCooldown).not.toHaveBeenCalled();

        spell.companion!.emit("gone");

        expect(button.hideCooldown).toHaveBeenCalled();
        expect(spell.checkReady()).toBe(true);
    });

    it("resets the alternate's cooldown when the slot returns to primary", () => {
        const { spell, counters } = makeSpell();
        spell.castSpell();
        spell.castSpell(enemy);
        const commandCooldown = counters[1];
        commandCooldown!.tick(1);

        spell.companion!.emit("gone");
        expect(commandCooldown!.stop).toHaveBeenCalled();
        counters[0]!.finish();
        spell.castSpell();

        // Back in the alternate: ready at once, not 4 s into the old cooldown.
        expect(spell.slotState).toBe("alternate");
        expect(spell.cooldownTimer).toBeUndefined();
        expect(spell.checkCooldown()).toBe(true);
    });

    it("starts no alternate cooldown when its own effect returned the slot to primary", () => {
        const { spell, counters } = makeSpell();
        spell.castSpell();
        vi.spyOn(spell, "alternateEffect").mockImplementation(() => spell.onCompanionGone());

        spell.castSpell(enemy);

        expect(spell.slotState).toBe("primary");
        expect(counters).toHaveLength(1);
    });
});

describe("Two-state slot: levels", () => {
    it("applies a level change to the primary state while the alternate is live", () => {
        const { spell } = makeSpell();
        spell.castSpell();

        spell.setLevel(2);
        expect(spell.castRange).toBe(400);

        spell.companion!.emit("gone");
        expect(spell.castRange).toBe(200);
    });
});

describe("Two-state slot: lifecycle", () => {
    let made: ReturnType<typeof makeSpell>;
    beforeEach(() => {
        made = makeSpell();
    });

    it("stops the parked cooldown and releases the signal listener in cleanup()", () => {
        const { spell, counters } = made;
        spell.castSpell();
        const companion = spell.companion!;

        spell.cleanup();

        expect(counters[0]!.stop).toHaveBeenCalledTimes(1);
        expect(companion.listenerCount("gone")).toBe(0);
    });

    it("is idempotent", () => {
        const { spell, counters, button } = made;
        spell.castSpell();

        spell.cleanup();
        spell.cleanup();

        expect(counters[0]!.stop).toHaveBeenCalledTimes(1);
        expect(button.cleanup).toHaveBeenCalledTimes(2);
    });
});

describe("Single-state spells are untouched", () => {
    it("never switches state", () => {
        const { spell, button, casting } = makeSingleState();

        spell.setSlotState("alternate");

        expect(spell.slotState).toBe("primary");
        expect(button.swapIcon).not.toHaveBeenCalled();
        expect(casting.notifyDisabled).not.toHaveBeenCalled();
    });

    function makeSingleState() {
        const result = makeSpell();
        result.spell.alternate = undefined;
        return result;
    }
});
