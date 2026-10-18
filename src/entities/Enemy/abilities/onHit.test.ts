import { describe, it, expect, vi } from "vitest";
import { Events } from "phaser";
import Enemy from "@entities/Enemy/Enemy";
import { BANE_DEFS, resolveBane } from "@entities/UI/baneDefs";
import type { BaneRequest } from "@entities/UI/baneDefs";
import type { OnHitAbilityDef } from "@/types/game";
import { attachOnHit, onHitBaneRequest } from "./onHit";
import { ENEMY_HIT_MINION } from "@entities/Minion/events";

// Constructor-free Enemy on the real prototype; its scene is a real emitter
// (Enemy.attack() emits "enemy:attack" there) carrying a stub player.

const poison: OnHitAbilityDef = { kind: "onHit", bane: "poison", chance: 1 };

function makeEnemy(scene: { events: Events.EventEmitter; player: unknown }) {
    const enemy = Object.create(Enemy.prototype) as Enemy;
    Object.assign(enemy, { alive: true, scene });
    return enemy;
}

function setup(random: () => number = () => 0) {
    const events = new Events.EventEmitter();
    const apply = vi.fn<(request: BaneRequest) => void>();
    const player = { alive: true, banes: { apply } };
    const scene = { events, player };
    const enemy = makeEnemy(scene);
    const other = makeEnemy(scene);
    const attach = (def: OnHitAbilityDef) => attachOnHit(enemy, def, random);
    const hit = (by: Enemy = enemy, type = "melee") => events.emit("enemy:attack", 30, type, by);
    return { events, apply, player, enemy, other, attach, hit };
}

describe("onHit", () => {
    it("applies its bane when this enemy's melee swing lands", () => {
        const { apply, attach, hit } = setup();
        attach(poison);

        hit();

        expect(apply).toHaveBeenCalledTimes(1);
        expect(apply).toHaveBeenCalledWith({ kind: "poison" });
    });

    it("applies its bane when this enemy's ranged bolt impacts", () => {
        const { apply, enemy, attach, hit } = setup();
        attach(poison);

        hit(enemy, "ranged");

        expect(apply).toHaveBeenCalledTimes(1);
    });

    it("with `every`, applies on the first hit and every Nth after (#632)", () => {
        const { apply, attach, hit } = setup();
        attach({ ...poison, every: 5 });

        const landed = Array.from({ length: 11 }, () => {
            const before = apply.mock.calls.length;
            hit();
            return apply.mock.calls.length > before;
        });

        // Hits 1, 6 and 11.
        expect(landed.map((on, i) => (on ? i + 1 : 0)).filter(Boolean)).toEqual([1, 6, 11]);
    });

    it("with `every`, counts only this enemy's hits on a live player", () => {
        const { apply, player, other, attach, hit } = setup();
        attach({ ...poison, every: 2 });

        hit(); // 1st: lands
        hit(other); // not this enemy's
        player.alive = false;
        hit(); // dead player: not counted
        player.alive = true;
        hit(); // 2nd: skipped
        hit(); // 3rd: lands

        expect(apply).toHaveBeenCalledTimes(2);
    });

    it("applies nothing without a hit", () => {
        const { apply, events, attach } = setup();
        attach(poison);

        events.emit("player:attacked");
        events.emit("enemy:dead");

        expect(apply).not.toHaveBeenCalled();
    });

    it("ignores other enemies' hits", () => {
        const { apply, other, attach, hit } = setup();
        attach(poison);

        hit(other);

        expect(apply).not.toHaveBeenCalled();
    });

    it("applies nothing to a dead player", () => {
        const { apply, player, attach, hit } = setup();
        attach(poison);
        player.alive = false;

        hit();

        expect(apply).not.toHaveBeenCalled();
    });

    it("rolls `chance` per hit", () => {
        const rolls = [0.29, 0.3, 0.9];
        const { apply, attach, hit } = setup(() => rolls.shift() ?? 1);
        attach({ ...poison, chance: 0.3 });

        hit();
        hit();
        hit();

        expect(apply).toHaveBeenCalledTimes(1);
    });

    it("does not roll when chance is 1", () => {
        const random = vi.fn(() => 0.99);
        const { apply, attach, hit } = setup(random);
        attach(poison);

        hit();

        expect(random).not.toHaveBeenCalled();
        expect(apply).toHaveBeenCalledTimes(1);
    });

    it("cleanup removes its listener and is idempotent", () => {
        const { apply, events, attach, hit } = setup();
        const handle = attach(poison);

        handle.cleanup();
        expect(() => handle.cleanup()).not.toThrow();
        hit();

        expect(handle.kind).toBe("onHit");
        expect(events.listenerCount("enemy:attack")).toBe(0);
        expect(apply).not.toHaveBeenCalled();
    });
});

describe("onHitBaneRequest", () => {
    it("uses the bane's defaults when no overrides are given", () => {
        const request = onHitBaneRequest({ kind: "onHit", bane: "burn", chance: 0.5 });

        expect(request).toEqual({ kind: "burn" });
        expect(resolveBane(request)).toEqual(BANE_DEFS.burn);
    });

    it("overrides duration", () => {
        const request = onHitBaneRequest({ ...poison, durationMs: 2000 });

        expect(resolveBane(request).durationMs).toBe(2000);
    });

    it("sets a DoT bane's tick damage from magnitude", () => {
        const resolved = resolveBane(onHitBaneRequest({ ...poison, magnitude: 15 }));

        expect(resolved.tick).toEqual({ ...BANE_DEFS.poison.tick, damage: 15 });
        expect(resolved.durationMs).toBe(BANE_DEFS.poison.durationMs);
    });

    it("takes magnitude off each stat a stat bane affects", () => {
        const slow = resolveBane(
            onHitBaneRequest({ kind: "onHit", bane: "slow", chance: 1, magnitude: 0.3 })
        );
        const weaken = resolveBane(
            onHitBaneRequest({ kind: "onHit", bane: "weaken", chance: 1, magnitude: 0.2 })
        );

        const delta = (value: unknown, stat: number) => (value as (s: number) => number)(stat);
        expect(Object.keys(slow.stats ?? {})).toEqual(["speed"]);
        expect(delta(slow.stats?.speed, 100)).toBeCloseTo(-30);
        expect(Object.keys(weaken.stats ?? {}).sort()).toEqual(["attack_power", "magic_power"]);
        expect(delta(weaken.stats?.attack_power, 50)).toBeCloseTo(-10);
        expect(delta(weaken.stats?.magic_power, 50)).toBeCloseTo(-10);
    });
});

describe("onHit on minions (#731)", () => {
    const minionHit = (
        events: Events.EventEmitter,
        by: Enemy,
        minion: { alive: boolean; banes: { apply: (r: BaneRequest) => void } }
    ) => events.emit(ENEMY_HIT_MINION, 30, "melee", by, minion);

    it("applies its bane to a minion this enemy hits, not the player", () => {
        const { events, apply, enemy, attach } = setup();
        const minion = { alive: true, banes: { apply: vi.fn() } };
        attach(poison);

        minionHit(events, enemy, minion);

        expect(minion.banes.apply).toHaveBeenCalledWith({ kind: "poison" });
        expect(apply).not.toHaveBeenCalled();
    });

    it("ignores other enemies' hits and dead minions", () => {
        const { events, enemy, other, attach } = setup();
        const minion = { alive: true, banes: { apply: vi.fn() } };
        attach(poison);

        minionHit(events, other, minion);
        minion.alive = false;
        minionHit(events, enemy, minion);

        expect(minion.banes.apply).not.toHaveBeenCalled();
    });

    it("counts minion and player hits together for `every`", () => {
        const { events, apply, enemy, attach, hit } = setup();
        const minion = { alive: true, banes: { apply: vi.fn() } };
        attach({ ...poison, every: 2 });

        hit(); // 1st (player): lands
        minionHit(events, enemy, minion); // 2nd: skipped
        minionHit(events, enemy, minion); // 3rd (minion): lands

        expect(apply).toHaveBeenCalledTimes(1);
        expect(minion.banes.apply).toHaveBeenCalledTimes(1);
    });

    it("releases the minion listener on cleanup", () => {
        const { events, enemy, attach } = setup();
        const minion = { alive: true, banes: { apply: vi.fn() } };
        const handle = attach(poison);

        handle.cleanup();
        minionHit(events, enemy, minion);

        expect(minion.banes.apply).not.toHaveBeenCalled();
        expect(events.listenerCount(ENEMY_HIT_MINION)).toBe(0);
    });
});
