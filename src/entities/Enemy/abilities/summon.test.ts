import { describe, it, expect, vi } from "vitest";
import Enemy from "@entities/Enemy/Enemy";
import type { SummonAbilityDef } from "@/types/game";
import { scaleAbilityForMiniboss } from "@config/enemyAbilities";
import { attachSummon } from "./summon";
import type { MinionHost } from "./types";
import enemyTypes from "@config/enemies.json";

// Constructor-free Enemy on the real prototype, in a fake scene whose clock
// records the looping timer (fired by hand) and which spawns fake minions.

const def: SummonAbilityDef = {
    kind: "summon",
    species: "baby-ghoul",
    count: 2,
    interval: 4,
    cap: 3,
};

interface FakeTimer {
    config: { delay: number; startAt: number; loop: boolean; callback: () => void };
    remove: ReturnType<typeof vi.fn>;
}

function setup() {
    const timers: FakeTimer[] = [];
    const minions: Enemy[] = [];
    const spawnMinion = vi.fn<MinionHost["spawnMinion"]>(() => {
        const minion = Object.create(Enemy.prototype) as Enemy;
        minion.alive = true;
        minions.push(minion);
        return minion;
    });
    const scene = {
        time: {
            addEvent: vi.fn((config: FakeTimer["config"]) => {
                const timer = { config, remove: vi.fn() };
                timers.push(timer);
                return timer;
            }),
        },
        spawnMinion,
    };
    const enemy = Object.create(Enemy.prototype) as Enemy;
    Object.assign(enemy, { scene, alive: true, aggro_radius: 250, distance_to_player: 100 });
    const tick = () => timers[0]!.config.callback();
    return { enemy, timers, minions, spawnMinion, tick };
}

describe("summon", () => {
    it("runs on a looping scene.time timer every `interval` seconds", () => {
        const { enemy, timers } = setup();
        attachSummon(enemy, def);

        expect(timers).toHaveLength(1);
        expect(timers[0]!.config).toMatchObject({ delay: 4000, startAt: 0, loop: true });
    });

    it("keeps the mushroom's first cast at 8s and repeats every 16s, including minibosses", () => {
        const mushroom = enemyTypes.fungiant.abilities[0] as SummonAbilityDef;
        for (const ability of [mushroom, scaleAbilityForMiniboss(mushroom)]) {
            const { enemy, timers } = setup();
            attachSummon(enemy, ability);

            const { delay, startAt, loop } = timers[0]!.config;
            expect(delay - startAt).toBe(8000);
            expect(delay).toBe(16000);
            expect(loop).toBe(true);
        }
    });

    it("spawns `count` of its species beside itself while aggroed", () => {
        const { enemy, spawnMinion, tick } = setup();
        attachSummon(enemy, def);

        tick();

        expect(spawnMinion).toHaveBeenCalledTimes(2);
        expect(spawnMinion).toHaveBeenCalledWith("baby-ghoul", enemy);
    });

    it("does not summon while the player is out of aggro range", () => {
        const { enemy, spawnMinion, tick } = setup();
        attachSummon(enemy, def);
        enemy.distance_to_player = 400;

        tick();

        expect(spawnMinion).not.toHaveBeenCalled();
    });

    it("respects its cap of live minions, refilling as they die", () => {
        const { enemy, minions, spawnMinion, tick } = setup();
        attachSummon(enemy, def);

        tick();
        tick();
        tick();
        expect(spawnMinion).toHaveBeenCalledTimes(3);

        minions[0]!.alive = false;
        tick();
        expect(spawnMinion).toHaveBeenCalledTimes(4);
        expect(minions.filter((m) => m.alive)).toHaveLength(3);
    });

    it("a miniboss summons count + 1, up to cap × 2", () => {
        const { enemy, spawnMinion, tick } = setup();
        attachSummon(enemy, scaleAbilityForMiniboss(def));

        tick();
        expect(spawnMinion).toHaveBeenCalledTimes(3);
        tick();
        tick();
        expect(spawnMinion).toHaveBeenCalledTimes(6);
    });

    it("stops summoning once the summoner dies, removing its timer", () => {
        const { enemy, timers, spawnMinion, tick } = setup();
        attachSummon(enemy, def);

        enemy.alive = false;
        tick();

        expect(spawnMinion).not.toHaveBeenCalled();
        expect(timers[0]!.remove).toHaveBeenCalled();
    });

    it("cleanup removes its timer and is idempotent", () => {
        const { enemy, timers } = setup();
        const handle = attachSummon(enemy, def);

        handle.cleanup();
        expect(() => handle.cleanup()).not.toThrow();

        expect(handle.kind).toBe("summon");
        expect(timers[0]!.remove).toHaveBeenCalledTimes(1);
    });

    it("registers nothing in a scene that cannot spawn minions", () => {
        const { enemy, timers } = setup();
        const scene = enemy.scene as unknown as { spawnMinion?: unknown };
        delete scene.spawnMinion;

        attachSummon(enemy, def).cleanup();

        expect(timers).toHaveLength(0);
    });
});
