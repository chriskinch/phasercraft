import { describe, it, expect, vi } from "vitest";
import { Events } from "phaser";
import Enemy from "@entities/Enemy/Enemy";
import type { StealAbilityDef } from "@/types/game";
import CombatText from "@entities/UI/CombatText";
import {
    attachSteal,
    sceneEffects,
    splitCoins,
    stealAmount,
    type Purse,
    type StealEffects,
} from "./steal";

vi.mock("@services/sfx", () => ({ playSfx: vi.fn() }));
vi.mock("@entities/UI/CombatText", () => {
    const CombatText = vi.fn(function (this: { setTint: unknown }) {
        this.setTint = vi.fn(() => this);
    });
    return { default: CombatText };
});

// Constructor-free Enemy on the real prototype with its own real emitter; its
// scene is a real emitter (Enemy.attack() emits "enemy:attack" there) carrying
// a stub player. The purse and the scene side effects are injected.

const steal: StealAbilityDef = {
    kind: "steal",
    fraction: 0.1,
    max: 50,
    count: 3,
    cooldown: 3,
    distance: 400,
};

function makeEnemy(scene: { events: Events.EventEmitter; player: unknown; time: { now: number } }) {
    const enemy = Object.create(Enemy.prototype) as Enemy;
    const emitter = new Events.EventEmitter();
    Object.assign(enemy, {
        alive: true,
        scene,
        retreat_distance: null,
        on: emitter.on.bind(emitter),
        once: emitter.once.bind(emitter),
        off: emitter.off.bind(emitter),
        emit: emitter.emit.bind(emitter),
    });
    return enemy;
}

function setup(coins = 100) {
    const events = new Events.EventEmitter();
    const player = { alive: true };
    const time = { now: 0 };
    const scene = { events, player, time };
    const enemy = makeEnemy(scene);
    const other = makeEnemy(scene);
    const wallet = { coins };
    const purse: Purse = {
        coins: () => wallet.coins,
        take: vi.fn((amount: number) => {
            wallet.coins -= amount;
        }),
    };
    const effects = { stolen: vi.fn(), drop: vi.fn() } satisfies StealEffects;
    const handle = attachSteal(enemy, steal, purse, effects);
    const hit = (by: Enemy = enemy) => events.emit("enemy:attack", 30, "melee", by);
    const die = () => enemy.emit("enemy:dead", enemy);
    const wait = (s: number) => {
        time.now += s * 1000;
    };
    return { events, player, wait, enemy, other, wallet, purse, effects, handle, hit, die };
}

describe("stealAmount", () => {
    it("takes the fraction, rounded down", () => {
        expect(stealAmount(100, steal)).toBe(10);
        expect(stealAmount(259, steal)).toBe(25);
    });

    it("caps at max", () => {
        expect(stealAmount(10_000, steal)).toBe(50);
    });

    it("takes at least 1 coin, never more than the player holds", () => {
        expect(stealAmount(3, steal)).toBe(1);
        expect(stealAmount(1, steal)).toBe(1);
        expect(stealAmount(4, { fraction: 1, max: 50 })).toBe(4);
    });

    it("takes nothing from an empty (or negative) purse", () => {
        expect(stealAmount(0, steal)).toBe(0);
        expect(stealAmount(-5, steal)).toBe(0);
    });
});

describe("splitCoins", () => {
    it("splits into at most 5 pickups summing to the total", () => {
        expect(splitCoins(23)).toEqual([5, 5, 5, 4, 4]);
        expect(splitCoins(3)).toEqual([1, 1, 1]);
        expect(splitCoins(0)).toEqual([]);
    });
});

describe("steal", () => {
    it("takes coins on this enemy's landed hit and keeps fighting", () => {
        const { wallet, purse, effects, enemy, hit } = setup(100);

        hit();

        expect(purse.take).toHaveBeenCalledWith(10);
        expect(wallet.coins).toBe(90);
        expect(effects.stolen).toHaveBeenCalledWith(enemy, 10);
        expect(enemy.retreat_distance).toBeNull();
    });

    it("waits out the cooldown between steals", () => {
        const { purse, hit, wait } = setup(100);

        hit();
        wait(2.9);
        hit();
        expect(purse.take).toHaveBeenCalledTimes(1);

        wait(0.1);
        hit();
        expect(purse.take).toHaveBeenCalledTimes(2);
    });

    it("steals `count` times, then retreats to `distance` and steals no more", () => {
        const { purse, wallet, enemy, hit, wait } = setup(1000);

        for (let i = 0; i < 4; i++) {
            hit();
            wait(3);
        }

        expect(vi.mocked(purse.take).mock.calls.map(([n]) => n)).toEqual([50, 50, 50]);
        expect(wallet.coins).toBe(850);
        expect(enemy.retreat_distance).toBe(400);
    });

    it("ignores other enemies' hits", () => {
        const { purse, other, hit } = setup(100);

        hit(other);

        expect(purse.take).not.toHaveBeenCalled();
    });

    it("takes nothing from a broke player and starts no cooldown", () => {
        const { purse, wallet, enemy, hit } = setup(0);

        hit();
        expect(purse.take).not.toHaveBeenCalled();
        expect(enemy.retreat_distance).toBeNull();

        wallet.coins = 20;
        hit();
        expect(purse.take).toHaveBeenCalledWith(2);
    });

    it("does not steal from a dead player", () => {
        const { purse, player, hit } = setup(100);
        player.alive = false;

        hit();

        expect(purse.take).not.toHaveBeenCalled();
    });

    it("drops everything it stole when killed", () => {
        const { effects, enemy, hit, wait, die } = setup(100);

        hit(); // 10
        wait(3);
        hit(); // 9
        die();

        expect(effects.drop).toHaveBeenCalledTimes(1);
        expect(effects.drop).toHaveBeenCalledWith(enemy, [4, 4, 4, 4, 3]);
    });

    it("drops nothing extra when killed before stealing", () => {
        const { effects, die } = setup(100);

        die();

        expect(effects.drop).not.toHaveBeenCalled();
    });

    it("cleanup (despawn) keeps the coins, ends the retreat and is idempotent", () => {
        const { effects, enemy, handle, hit, wait, die, purse } = setup(1000);
        for (let i = 0; i < 3; i++) {
            hit();
            wait(3);
        }

        handle.cleanup();
        handle.cleanup();
        die();
        hit();

        expect(effects.drop).not.toHaveBeenCalled();
        expect(purse.take).toHaveBeenCalledTimes(3);
        expect(enemy.retreat_distance).toBeNull();
    });

    it("releases its scene listener on cleanup", () => {
        const { events, handle } = setup(100);
        const before = events.listenerCount("enemy:attack");

        handle.cleanup();

        expect(events.listenerCount("enemy:attack")).toBe(before - 1);
    });
});

describe("steal feedback", () => {
    it("shows the stolen amount as gold '-Ng' just above the player", () => {
        const scene = { player: { x: 40, y: 100 } };
        const enemy = { scene } as unknown as Enemy;

        sceneEffects.stolen(enemy, 100);

        const Text = vi.mocked(CombatText);
        expect(Text).toHaveBeenCalledWith(scene, { x: 40, y: 88, value: "-100g" });
        const text = Text.mock.instances[0] as unknown as { setTint: ReturnType<typeof vi.fn> };
        expect(text.setTint).toHaveBeenCalledWith(0xffcc33);
    });
});
