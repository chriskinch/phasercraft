import { describe, it, expect, vi } from "vitest";
import { Events } from "phaser";

const combatText = vi.hoisted(() => vi.fn());
vi.mock("../UI/CombatText", () => ({ default: combatText }));

import Health from "./Health";

interface Fake {
    stats: { max: number; value: number };
    scene: object | undefined;
    container: { name?: string; add: ReturnType<typeof vi.fn> };
    absorb: ((d: number) => number) | null;
    lethalInterceptors: Set<() => void>;
    registerLethalInterceptor: Health["registerLethalInterceptor"];
    cleanup: () => void;
    setValue: (v: number) => void;
    fillBar: () => void;
    emit: (event: string, ...args: unknown[]) => boolean;
    adjustValue: (adj: number, type?: string, crit?: boolean) => number;
}

function makeHealth(value = 100): Fake {
    const h = Object.create(Health.prototype) as Fake;
    h.stats = { max: 100, value };
    h.scene = {};
    h.container = { add: vi.fn() };
    h.absorb = null;
    h.lethalInterceptors = new Set();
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

    // The overheal feeds the spell-heal augment hook (Radiance, #911).
    it("returns the overheal: healing past max, after healing-received modifiers", () => {
        const h = makeHealth(90);
        expect(h.adjustValue(25, "heal")).toBe(15);

        const partial = makeHealth(50);
        expect(partial.adjustValue(25, "heal")).toBe(0);

        const player = makeHealth(90);
        player.container = {
            name: "player",
            add: vi.fn(),
            boons: { healingReceivedMultiplier: 2 },
        } as Fake["container"];
        expect(player.adjustValue(10, "heal")).toBe(10); // 10 × 2 = 20, 10 past max
    });

    it("reports no overheal for damage, or once the resource is gone", () => {
        expect(makeHealth().adjustValue(-30, "damage")).toBe(0);
        const gone = makeHealth(90);
        gone.scene = undefined;
        expect(gone.adjustValue(50, "heal")).toBe(0);
        expect(gone.stats.value).toBe(90);
    });
});

describe("player lethal-damage interception (#706)", () => {
    function player(value = 100): Fake {
        const h = makeHealth(value);
        h.container.name = "player";
        return h;
    }

    it("leaves non-lethal damage and healing unchanged without consuming protection", () => {
        const h = player();
        const trigger = vi.fn();
        h.registerLethalInterceptor(trigger);
        h.adjustValue(-20);
        h.adjustValue(10);
        expect(h.stats.value).toBe(90);
        expect(trigger).not.toHaveBeenCalled();
        h.adjustValue(-90);
        expect(h.stats.value).toBe(1);
        expect(trigger).toHaveBeenCalledOnce();
    });

    it("prevents the death change event, then lets the owner heal, once", () => {
        const h = player(10);
        h.setValue = Health.prototype.setValue;
        h.fillBar = vi.fn();
        const values: number[] = [];
        h.emit = vi.fn(() => {
            values.push(h.stats.value);
            return true;
        });
        const trigger = vi.fn(() => {
            expect(h.stats.value).toBe(1);
            h.adjustValue(30);
        });
        h.registerLethalInterceptor(trigger);
        h.adjustValue(-200);
        expect(values).toEqual([1, 31]);
        expect(trigger).toHaveBeenCalledOnce();
        h.adjustValue(-31);
        expect(h.stats.value).toBe(0);
        expect(trigger).toHaveBeenCalledOnce();
    });

    it("absorbs shields before checking lethality, including full absorption", () => {
        const h = player(10);
        const trigger = vi.fn();
        h.registerLethalInterceptor(trigger);
        h.absorb = () => 0;
        h.adjustValue(-100);
        expect(h.stats.value).toBe(10);
        h.absorb = (d) => d - 95;
        h.adjustValue(-100);
        expect(h.stats.value).toBe(5);
        expect(trigger).not.toHaveBeenCalled();
        h.absorb = (d) => d - 90;
        h.adjustValue(-100);
        expect(h.stats.value).toBe(1);
        expect(trigger).toHaveBeenCalledOnce();
    });

    it("releases only the owning registration and tolerates repeated release", () => {
        const h = player();
        const expired = vi.fn();
        const active = vi.fn();
        const release = h.registerLethalInterceptor(expired);
        h.registerLethalInterceptor(active);
        release();
        release();
        h.adjustValue(-100);
        expect(expired).not.toHaveBeenCalled();
        expect(active).toHaveBeenCalledOnce();
    });

    it("consumes protection before a reentrant hit", () => {
        const h = player();
        const trigger = vi.fn(() => h.adjustValue(-1));
        h.registerLethalInterceptor(trigger);
        h.adjustValue(-100);
        expect(trigger).toHaveBeenCalledOnce();
        expect(h.stats.value).toBe(0);
    });

    it("does not intercept enemies or revive an already dead player", () => {
        for (const h of [makeHealth(), player(0)]) {
            const trigger = vi.fn();
            h.registerLethalInterceptor(trigger);
            h.adjustValue(-100);
            expect(trigger).not.toHaveBeenCalled();
        }
    });

    it("clears registrations on repeated resource cleanup", () => {
        const h = player();
        Object.assign(h, { subscriptions: [], tick: undefined });
        const trigger = vi.fn();
        const release = h.registerLethalInterceptor(trigger);
        h.cleanup();
        h.cleanup();
        release();
        h.adjustValue(-100);
        expect(trigger).not.toHaveBeenCalled();
        expect(h.lethalInterceptors.size).toBe(0);
    });
});
