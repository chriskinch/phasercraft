import { afterEach, describe, expect, it, vi } from "vitest";
import Enemy from "./Enemy";
import { setAIFrozen } from "@/lab/freeze";

vi.mock("@services/sfx", () => ({ playSfx: vi.fn(() => true) }));

// Freeze AI (Combat lab, #1169): a frozen enemy holds still and decides nothing,
// as a stunned one does; switched off, it fights again.
function makeEnemy() {
    const enemy = Object.create(Enemy.prototype) as Enemy;
    const player = { x: 30, y: 0 };
    Object.assign(enemy, {
        x: 0,
        y: 0,
        state: "spawned",
        scene: { player },
        target: player,
        attack_radius: 50,
        states: { attack: "primed", movement: "chasing" },
        health: { update: vi.fn(), getValue: () => 100 },
        body: { setAcceleration: vi.fn(), setVelocity: vi.fn() },
        monster: { freeze: vi.fn(), unfreeze: vi.fn() },
        movement: { cancel: vi.fn() },
    });
    vi.spyOn(enemy, "isDisplaced").mockReturnValue(false);
    vi.spyOn(enemy, "isStunned").mockReturnValue(false);
    vi.spyOn(enemy, "updateFoe").mockImplementation(() => {});
    vi.spyOn(enemy, "distanceToTarget").mockReturnValue(30);
    const attack = vi.spyOn(enemy, "attack").mockImplementation(() => {});
    const move = vi.spyOn(enemy, "move").mockImplementation(() => {});
    vi.spyOn(enemy, "isInAggroDistance").mockReturnValue(true);
    vi.spyOn(enemy, "movementAnimationHandler").mockImplementation(() => {});
    return { enemy, attack, move };
}

afterEach(() => setAIFrozen(false));

describe("Freeze AI", () => {
    it("holds a frozen enemy still: no attack, no chase", () => {
        const { enemy, attack, move } = makeEnemy();
        setAIFrozen(true);
        enemy.update(0, 16);
        expect(attack).not.toHaveBeenCalled();
        expect(move).not.toHaveBeenCalled();
        expect(enemy.body.setVelocity).toHaveBeenCalledWith(0, 0);
        expect(enemy.monster.freeze).toHaveBeenCalled();
    });

    it("fights again once Freeze AI is off", () => {
        const { enemy, attack, move } = makeEnemy();
        setAIFrozen(true);
        enemy.update(0, 16);
        setAIFrozen(false);
        enemy.update(16, 16);
        expect(attack).toHaveBeenCalledTimes(1);
        expect(move).toHaveBeenCalled();
    });
});
