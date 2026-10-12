import { describe, it, expect, vi } from "vitest";
import { Events } from "phaser";
import Enemy from "@entities/Enemy/Enemy";
import type { SplitAbilityDef } from "@/types/game";
import { attachSplit } from "./split";
import type { MinionHost } from "./types";

// Constructor-free Enemy on the real prototype, with a real emitter standing in
// for its own (it emits `enemy:dead` on itself), in a scene that spawns minions.

const def: SplitAbilityDef = {
    kind: "split",
    species: "baby-ghoul",
    count: 3,
    scale: 0.5,
    hp: 0.25,
};

function setup() {
    const spawnMinion = vi.fn<MinionHost["spawnMinion"]>(() => null);
    const emitter = new Events.EventEmitter();
    const enemy = Object.create(Enemy.prototype) as Enemy;
    Object.assign(enemy, {
        scene: { spawnMinion },
        alive: true,
        base_stats: { health_max: 200 },
        on: emitter.on.bind(emitter),
        once: emitter.once.bind(emitter),
        off: emitter.off.bind(emitter),
        emit: emitter.emit.bind(emitter),
    });
    return { enemy, emitter, spawnMinion };
}

describe("split", () => {
    it("on death spawns `count` children at scale, each with hp × the parent's max health", () => {
        const { enemy, spawnMinion } = setup();
        attachSplit(enemy, def);

        enemy.emit("enemy:dead", enemy);

        expect(spawnMinion).toHaveBeenCalledTimes(3);
        expect(spawnMinion).toHaveBeenCalledWith("baby-ghoul", enemy, {
            scale: 0.5,
            health_max: 50,
        });
    });

    it("splits once only", () => {
        const { enemy, spawnMinion } = setup();
        attachSplit(enemy, def);

        enemy.emit("enemy:dead", enemy);
        enemy.emit("enemy:dead", enemy);

        expect(spawnMinion).toHaveBeenCalledTimes(3);
    });

    it("cleanup removes its death listener and is idempotent (a despawn never splits)", () => {
        const { enemy, emitter, spawnMinion } = setup();
        const handle = attachSplit(enemy, def);

        handle.cleanup();
        expect(() => handle.cleanup()).not.toThrow();
        enemy.emit("enemy:dead", enemy);

        expect(handle.kind).toBe("split");
        expect(emitter.listenerCount("enemy:dead")).toBe(0);
        expect(spawnMinion).not.toHaveBeenCalled();
    });

    it("spawns nothing in a scene that cannot spawn minions", () => {
        const { enemy } = setup();
        enemy.scene = {} as Enemy["scene"];
        attachSplit(enemy, def);

        expect(() => enemy.emit("enemy:dead", enemy)).not.toThrow();
    });
});
