import { describe, it, expect, vi } from "vitest";
import DebuffIndicator, { DEBUFF_LABELS } from "./DebuffIndicator";

// Constructor-free fake on the real prototype; the scene factory is stubbed.

function makeIndicator() {
    const indicator = Object.create(DebuffIndicator.prototype) as DebuffIndicator;
    const labels: Array<{ x: number; text: string; setTint: ReturnType<typeof vi.fn> }> = [];
    const bitmapText = vi.fn((x: number, _y: number, _font: string, text: string) => {
        const label = {
            x,
            text,
            width: 40,
            setOrigin: () => label,
            setTint: vi.fn(() => label),
        };
        labels.push(label);
        return label;
    });
    Object.assign(indicator, {
        scene: { add: { bitmapText } },
        subscriptions: [],
        removeAll: vi.fn(),
        add: vi.fn(),
    });
    return { indicator, labels };
}

describe("DebuffIndicator.renderDebuffs", () => {
    it("draws one tinted label per active debuff, left to right", () => {
        const { indicator, labels } = makeIndicator();

        indicator.renderDebuffs([
            { kind: "poison", durationMs: 1, expiresAt: 1 },
            { kind: "slow", durationMs: 1, expiresAt: 1 },
        ]);

        expect(indicator.removeAll).toHaveBeenCalledWith(true);
        expect(labels.map((l) => l.text)).toEqual(["POISON", "SLOW"]);
        expect(labels[0].x).toBe(0);
        expect(labels[1].x).toBeGreaterThan(0);
        expect(labels[0].setTint).toHaveBeenCalledWith(DEBUFF_LABELS.poison.tint);
    });

    it("clears the row when nothing is active", () => {
        const { indicator, labels } = makeIndicator();

        indicator.renderDebuffs([]);

        expect(indicator.removeAll).toHaveBeenCalledWith(true);
        expect(labels).toEqual([]);
    });
});

describe("DebuffIndicator.cleanup", () => {
    it("releases its store subscription, idempotently", () => {
        const { indicator } = makeIndicator();
        const unsubscribe = vi.fn();
        indicator.subscriptions = [unsubscribe];

        indicator.cleanup();
        indicator.cleanup();

        expect(unsubscribe).toHaveBeenCalledTimes(1);
    });
});
