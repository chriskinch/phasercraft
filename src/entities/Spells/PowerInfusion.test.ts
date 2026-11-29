import { describe, it, expect, vi } from "vitest";
import PowerInfusion from "./PowerInfusion";

const augments = vi.hoisted(() => ({ active: [] as string[] }));
vi.mock("@helpers/playerAugments", () => ({
    playerAugments: () => augments.active,
    watchAugments: () => () => {},
}));

interface Under {
    duration: number;
    value: Record<string, unknown>;
    timer?: { remove: ReturnType<typeof vi.fn> };
    restorationTimer?: { remove: ReturnType<typeof vi.fn> };
    scene: { time: { addEvent: ReturnType<typeof vi.fn> } };
    player: {
        boons: { addEffect: ReturnType<typeof vi.fn>; contains: ReturnType<typeof vi.fn> };
        health: {
            stats: { max: number };
            getValue: ReturnType<typeof vi.fn>;
            adjustValue: ReturnType<typeof vi.fn>;
        };
        resource: { name: string; adjustValue: ReturnType<typeof vi.fn> };
        hero: { setTint: ReturnType<typeof vi.fn>; clearTint: ReturnType<typeof vi.fn> };
    };
    baseValue: Record<string, unknown>;
    spellType: string;
    level: number;
    effect(): void;
}

function make(hp = 100): Under {
    const spell = Object.create(PowerInfusion.prototype) as Under;
    spell.duration = 15;
    spell.scene = { time: { addEvent: vi.fn(() => ({ remove: vi.fn() })) } };
    spell.player = {
        boons: { addEffect: vi.fn(), contains: vi.fn(() => false) },
        health: { stats: { max: 100 }, getValue: vi.fn(() => hp), adjustValue: vi.fn() },
        resource: { name: "mana", adjustValue: vi.fn() },
        hero: { setTint: vi.fn(), clearTint: vi.fn() },
    };
    return spell;
}

// The drain timer is the 1 s event with a callback that is not the restoration one.
const drain = (s: Under) =>
    s.scene.time.addEvent.mock.calls
        .map((c) => c[0] as { delay: number; repeat: number; callback: () => void })
        .filter((c) => c.delay === 1000 && c.repeat === 14)[1] as {
        callback: () => void;
    };

describe("PowerInfusion Overcharge", () => {
    it("has no drain timer without the augment", () => {
        augments.active = [];
        const spell = make();
        spell.effect();
        expect(spell.scene.time.addEvent).toHaveBeenCalledTimes(2); // restoration + expiry
    });

    it("drains 3% max HP per scene.time tick, never lethally, bypassing shields", () => {
        augments.active = ["overcharge"];
        const spell = make(50);
        spell.effect();
        const timer = drain(spell);
        expect(timer).toBeDefined();
        timer.callback();
        expect(spell.player.health.adjustValue).toHaveBeenCalledWith(-3, "physical", false);
        spell.player.health.getValue.mockReturnValue(1);
        spell.player.health.adjustValue.mockClear();
        timer.callback();
        expect(spell.player.health.adjustValue).not.toHaveBeenCalled();
    });

    it("cleanup releases the drain timer idempotently", () => {
        augments.active = ["overcharge"];
        const spell = make();
        spell.effect();
        const handle = (spell as unknown as { drainTimer: { remove: () => void } }).drainTimer;
        const remove = vi.spyOn(handle, "remove");
        const proto = Object.getPrototypeOf(PowerInfusion.prototype) as { cleanup(): void };
        const sup = vi.spyOn(proto, "cleanup").mockImplementation(() => {});
        (spell as unknown as PowerInfusion).cleanup();
        (spell as unknown as PowerInfusion).cleanup();
        expect(remove).toHaveBeenCalledTimes(1);
        sup.mockRestore();
    });
});
