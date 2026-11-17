import { describe, it, expect, vi } from "vitest";
import BaneIndicator, { BANE_LABELS } from "./BaneIndicator";

// Constructor-free fake on the real prototype; the scene factory is stubbed.

function makeIndicator() {
    const indicator = Object.create(BaneIndicator.prototype) as BaneIndicator;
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

describe("BaneIndicator.renderBanes", () => {
    it("draws one tinted label per active bane, left to right", () => {
        const { indicator, labels } = makeIndicator();

        indicator.renderBanes([
            { kind: "poison", durationMs: 1, expiresAt: 1 },
            { kind: "slow", durationMs: 1, expiresAt: 1 },
        ]);

        expect(indicator.removeAll).toHaveBeenCalledWith(true);
        expect(labels.map((l) => l.text)).toEqual(["POISON", "SLOW"]);
        expect(labels[0]!.x).toBe(0);
        expect(labels[1]!.x).toBeGreaterThan(0);
        expect(labels[0]!.setTint).toHaveBeenCalledWith(BANE_LABELS.poison.tint);
    });

    it("clears the row when nothing is active", () => {
        const { indicator, labels } = makeIndicator();

        indicator.renderBanes([]);

        expect(indicator.removeAll).toHaveBeenCalledWith(true);
        expect(labels).toEqual([]);
    });
});

describe("BaneIndicator.cleanup", () => {
    it("releases its store subscription, idempotently", () => {
        const { indicator } = makeIndicator();
        const unsubscribe = vi.fn();
        indicator.subscriptions = [unsubscribe];

        indicator.cleanup();
        indicator.cleanup();

        expect(unsubscribe).toHaveBeenCalledTimes(1);
    });
});
