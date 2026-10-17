import { describe, it, expect, vi } from "vitest";

const combatText = vi.hoisted(() => vi.fn());
vi.mock("../UI/CombatText", () => ({ default: combatText }));

import Health from "./Health";

interface Fake {
    stats: { max: number; value: number };
    scene: object;
    container: { add: ReturnType<typeof vi.fn> };
    absorb: ((d: number) => number) | null;
    setValue: (v: number) => void;
    adjustValue: (adj: number, type?: string, crit?: boolean) => void;
}

function makeHealth(value = 100): Fake {
    const h = Object.create(Health.prototype) as Fake;
    h.stats = { max: 100, value };
    h.scene = {};
    h.container = { add: vi.fn() };
    h.absorb = null;
    h.setValue = vi.fn((v: number) => {
        h.stats.value = v;
    });
    return h;
}

describe("Health.adjustValue", () => {
    it("applies damage directly with no absorber and shows combat text", () => {
        combatText.mockClear();
        const h = makeHealth();
        h.adjustValue(-30, "damage", true);
        expect(h.stats.value).toBe(70);
        expect(combatText).toHaveBeenCalledWith(
            h.scene,
            expect.objectContaining({ value: 30, type: "damage", crit: true })
        );
        expect(h.container.add).toHaveBeenCalledTimes(1);
    });

    it("lets only the unabsorbed part through", () => {
        combatText.mockClear();
        const h = makeHealth();
        h.absorb = (d) => d - 20;
        h.adjustValue(-30, "damage");
        expect(h.stats.value).toBe(90);
        expect(combatText).toHaveBeenCalledWith(h.scene, expect.objectContaining({ value: 10 }));
    });

    it("shows no number when the shield takes the whole hit", () => {
        combatText.mockClear();
        const h = makeHealth();
        h.absorb = () => 0;
        h.adjustValue(-30, "damage");
        expect(h.stats.value).toBe(100);
        expect(combatText).not.toHaveBeenCalled();
    });

    it("does not route healing through the absorber", () => {
        const h = makeHealth(50);
        h.absorb = vi.fn(() => 0);
        h.adjustValue(20);
        expect(h.absorb).not.toHaveBeenCalled();
        expect(h.stats.value).toBe(70);
    });

    it("shows no text when no type is given", () => {
        combatText.mockClear();
        makeHealth().adjustValue(-5);
        expect(combatText).not.toHaveBeenCalled();
    });
});
