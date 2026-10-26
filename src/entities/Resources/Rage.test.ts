import { describe, it, expect, vi } from "vitest";
import { Events } from "phaser";
import Rage from "./Rage";
import Mana from "./Mana";
import Energy from "./Energy";
import Enemy from "@entities/Enemy/Enemy";
import Minion from "@entities/Minion/Minion";
import { PLAYER_DAMAGE_DEALT } from "@entities/Enemy/events";
import type { ResourceOptions } from "./Resource";
import type { DamageSource } from "@entities/Enemy/events";

// Replace only the Phaser constructor/rendering seam. Keep the real resource
// adjustment, rounding, clamping and cleanup paths.
vi.mock("./Resource", async (importOriginal) => {
    const { default: Resource } = await importOriginal<typeof import("./Resource")>();
    class ResourceSeam {
        scene: ResourceOptions["scene"];
        stats: { max: number; value: number; regen_rate: number; regen_value: number };
        subscriptions = [];
        tick = { remove: vi.fn() };
        fillBar = vi.fn();
        emit = vi.fn();

        constructor(config: ResourceOptions) {
            this.scene = config.scene;
            this.stats = {
                max: config.resource_max as number,
                value: config.resource_value as number,
                regen_rate: config.resource_regen_rate as number,
                regen_value: config.resource_regen_value as number,
            };
        }
    }
    Object.assign(ResourceSeam.prototype, {
        adjustValue: Resource.prototype.adjustValue,
        setValue: Resource.prototype.setValue,
        getValue: Resource.prototype.getValue,
        cleanup: Resource.prototype.cleanup,
    });
    return { default: ResourceSeam };
});
vi.mock("@services/sfx", () => ({ playSfx: vi.fn() }));

function setup(value = 0) {
    const events = new Events.EventEmitter();
    const config = { scene: { events }, resource_value: value } as unknown as ResourceOptions;
    const rage = new Rage(config);
    const damage = (source: DamageSource = { kind: "minion" }, amount = 10) =>
        events.emit(PLAYER_DAMAGE_DEALT, { source, amount, power: 10 });
    return { rage, events, config, damage };
}

describe("Rage from minion hits", () => {
    it("generates exactly half the player's rage across successive hits", () => {
        const { rage, events, damage } = setup();
        events.emit("player:attack");
        expect(rage.getValue()).toBe(5);
        damage();
        expect(rage.getValue()).toBe(7);
        damage();
        expect(rage.getValue()).toBe(10);
        damage();
        expect(rage.getValue()).toBe(12);
        damage();
        expect(rage.getValue()).toBe(15);
        events.emit("player:attacked");
        expect(rage.getValue()).toBe(20);
    });

    it("does not double-count player damage or grant rage for DoT/spell events", () => {
        const { rage, damage } = setup();
        damage({ kind: "weapon" });
        damage({ kind: "spell", id: "Fireball" });
        damage({ kind: "dot", id: "burn" });
        expect(rage.getValue()).toBe(0);
    });

    it("counts a landed hit absorbed by a shield, like the player's attack", () => {
        const { rage, damage } = setup();
        damage({ kind: "minion" }, 0);
        damage({ kind: "minion" }, 0);
        expect(rage.getValue()).toBe(5);
    });

    it("clamps rage at its maximum", () => {
        const { rage, damage } = setup(99);
        damage();
        damage();
        expect(rage.getValue()).toBe(100);
    });

    it("keeps fractional carry per player resource instance", () => {
        const first = setup();
        const second = setup();
        first.damage();
        second.damage();
        expect(first.rage.getValue()).toBe(2);
        expect(second.rage.getValue()).toBe(2);
    });

    it("releases all generation listeners on cleanup, idempotently", () => {
        const { rage, events, damage } = setup();
        rage.cleanup();
        rage.cleanup();
        events.emit("player:attack");
        events.emit("player:attacked");
        damage();
        expect(rage.getValue()).toBe(0);
        expect(events.listenerCount(PLAYER_DAMAGE_DEALT)).toBe(0);
        expect(events.listenerCount("player:attack")).toBe(0);
        expect(events.listenerCount("player:attacked")).toBe(0);
    });

    it("a real minion hit generates rage through the shared damage trigger", () => {
        const { rage, events } = setup();
        const enemy = Object.create(Enemy.prototype) as Enemy;
        let hp = 100;
        Object.assign(enemy, {
            alive: true,
            scene_events: events,
            health: {
                getValue: () => hp,
                adjustValue: (amount: number) => (hp += amount),
            },
        });
        const minion = Object.create(Minion.prototype) as Minion;
        minion.land(enemy, 10);
        expect(rage.getValue()).toBe(2);
        minion.land(enemy, 10);
        expect(rage.getValue()).toBe(5);
        enemy.alive = false;
        minion.land(enemy, 10);
        expect(rage.getValue()).toBe(5);
    });

    it("leaves Mana and Energy unchanged", () => {
        const { events, config } = setup();
        const mana = new Mana({ ...config, resource_value: 50 });
        const energy = new Energy({ ...config, resource_value: 50 });
        events.emit("player:attack");
        events.emit("player:attacked");
        events.emit(PLAYER_DAMAGE_DEALT, { source: { kind: "minion" }, amount: 10 });
        expect(mana.getValue()).toBe(50);
        expect(energy.getValue()).toBe(50);
        expect(mana.stats).toMatchObject({ regen_rate: 0.2, regen_value: 2 });
        expect(energy.stats).toMatchObject({ regen_rate: 2, regen_value: 20 });
    });
});
