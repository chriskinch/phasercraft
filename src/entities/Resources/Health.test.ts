import { describe, it, expect, vi } from "vitest";
import { Events } from "phaser";

const combatText = vi.hoisted(() => vi.fn());
vi.mock("../UI/CombatText", () => ({ default: combatText }));

import Health from "./Health";

interface Fake {
    stats: { max: number; value: number };
    scene: object | undefined;
    container: { add: ReturnType<typeof vi.fn> };
    absorb: ((d: number) => number) | null;
    setValue: (v: number) => void;
    fillBar: () => void;
    emit: (event: string, ...args: unknown[]) => boolean;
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

    it.each([20, -20])("ignores a late adjustment of %s after destruction", (adj) => {
        combatText.mockClear();
        const h = makeHealth(0);
        h.scene = undefined;

        expect(() => h.adjustValue(adj, "heal")).not.toThrow();

        expect(h.setValue).not.toHaveBeenCalled();
        expect(h.stats.value).toBe(0);
        expect(combatText).not.toHaveBeenCalled();
        expect(h.container.add).not.toHaveBeenCalled();
    });

    it("handles lethal damage when the health change destroys the resource", () => {
        combatText.mockClear();
        const h = makeHealth(10);
        // Exercise the real setValue/change event path. Player.healthChanged
        // synchronously triggers death, which destroys Health and clears scene.
        h.setValue = Health.prototype.setValue;
        h.fillBar = vi.fn();
        const events = new Events.EventEmitter();
        h.emit = events.emit.bind(events);
        const die = vi.fn(() => {
            h.scene = undefined;
        });
        events.once("change", die);

        expect(() => h.adjustValue(-20, "poison")).not.toThrow();

        expect(h.stats.value).toBe(0);
        expect(die).toHaveBeenCalledExactlyOnceWith(h);
        expect(combatText).not.toHaveBeenCalled();
        expect(h.container.add).not.toHaveBeenCalled();
    });

    it("still shows lethal damage text when the health resource survives the change", () => {
        combatText.mockClear();
        const h = makeHealth(10);
        h.setValue = Health.prototype.setValue;
        h.fillBar = vi.fn();
        h.emit = vi.fn();

        h.adjustValue(-20, "physical");

        expect(h.stats.value).toBe(0);
        expect(combatText).toHaveBeenCalledWith(
            h.scene,
            expect.objectContaining({ value: 20, type: "physical" })
        );
        expect(h.container.add).toHaveBeenCalledTimes(1);
    });
});
