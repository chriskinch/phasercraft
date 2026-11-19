import { describe, it, expect, vi } from "vitest";
import SnareTrap from "./SnareTrap";
import Enemy from "@entities/Enemy/Enemy";
import { attachEffects, fakeClock } from "@entities/Effects/testEffects";
import { hittable } from "@entities/Enemy/hittable.testutil";

// triggerTrap roots the enemy, then a scene-clock timer frees it. An enemy
// despawned while snared (#456) is destroyed, and destroy() clears its body
// before that timer fires. Constructor-free fake on the real prototype.

interface FakeEnemy {
    body?: {
        setMaxVelocity: ReturnType<typeof vi.fn>;
        checkCollision: { none: boolean };
    };
    monster: { anims: { pause: ReturnType<typeof vi.fn>; resume: ReturnType<typeof vi.fn> } };
    health: { adjustValue: ReturnType<typeof vi.fn> };
    banes: { applyDot: ReturnType<typeof vi.fn> };
}

function setup() {
    const clock = fakeClock();
    const trap = Object.create(SnareTrap.prototype) as SnareTrap;
    trap.type = "bleed";
    trap.duration = 6;
    trap.trapDamage = 20;
    trap.level = 1;
    trap.spellType = "SnareTrap";
    Object.assign(trap, { player: { banes: { modify: () => ({ attack_power: 0 }) } } });
    (trap as unknown as { scene: object }).scene = { time: clock.clock };
    const enemy = Object.create(Enemy.prototype) as Enemy & FakeEnemy;
    Object.assign(enemy, {
        alive: true,
        base_stats: {},
        stats: {},
        body: { setMaxVelocity: vi.fn(), checkCollision: { none: false } },
        monster: { anims: { pause: vi.fn(), resume: vi.fn() } },
        ...hittable(),
        banes: { applyDot: vi.fn() },
    });
    attachEffects(enemy, clock.clock);
    trap.triggerTrap(enemy);
    return { enemy, release: () => clock.expireAll() };
}

describe("SnareTrap.triggerTrap", () => {
    it("roots the enemy, then frees it when the snare wears off", () => {
        const { enemy, release } = setup();
        const body = enemy.body!;

        expect(body.setMaxVelocity).toHaveBeenLastCalledWith(0, 0);
        expect(enemy.monster.anims.pause).toHaveBeenCalled();
        expect(body.checkCollision.none).toBe(true);
        expect(enemy.health.adjustValue).toHaveBeenCalledWith(-20, "bleed", false);

        release();

        expect(body.setMaxVelocity).toHaveBeenLastCalledWith(10000, 10000);
        expect(enemy.monster.anims.resume).toHaveBeenCalled();
        expect(body.checkCollision.none).toBe(false);
    });

    it("does not throw when the enemy was despawned before the snare wears off", () => {
        const { enemy, release } = setup();

        Object.assign(enemy, { body: undefined });

        expect(() => release()).not.toThrow();
        expect(enemy.monster.anims.resume).not.toHaveBeenCalled();
    });
});
