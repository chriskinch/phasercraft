import { describe, it, expect, vi, afterEach } from "vitest";
import type { Mock } from "vitest";
import { Scenes } from "phaser";
import CastingController, { CORPSE_PICK_RADIUS } from "./CastingController";
import type { CastableSpell } from "./CastingController";
import type { TargetKind, TargetType } from "@/types/game";
import type { Scene } from "phaser";
import Corpses from "@entities/Enemy/Corpses";
import type { Corpse } from "@entities/Enemy/Corpses";
import type { DeathContext } from "@entities/Enemy/death";

// The controller is the state machine at the heart of the cast flow
// (idle → primed → approaching → casting). Following the project's lifecycle
// test convention it is exercised against the real prototype with
// constructor-free fakes — no Phaser boot.

interface TimerStub {
    remove: ReturnType<typeof vi.fn>;
}

interface SceneStub {
    events: {
        on: ReturnType<typeof vi.fn>;
        off: ReturnType<typeof vi.fn>;
        emit: ReturnType<typeof vi.fn>;
    };
    time: { delayedCall: ReturnType<typeof vi.fn> };
    cameras: { main: { getWorldPoint: ReturnType<typeof vi.fn> } };
    selected: { x: number; y: number; alive: boolean; deselect?: () => void } | null;
    enemies?: { getChildren: () => EnemyStub[] };
}

interface EnemyStub {
    x: number;
    y: number;
    alive: boolean;
    select: ReturnType<typeof vi.fn>;
}

function makeEnemy(x: number, y: number, alive = true): EnemyStub {
    return { x, y, alive, select: vi.fn() };
}

interface PlayerStub {
    x: number;
    y: number;
    alive: boolean;
    idle: ReturnType<typeof vi.fn>;
    moveToWorldPoint: ReturnType<typeof vi.fn>;
}

interface SpellStub extends CastableSpell {
    checkReady: Mock<() => boolean>;
    castSpell: Mock<(target?: TargetType) => void>;
    onPrimed: Mock<() => void>;
    onPrimeCleared: Mock<() => void>;
    interruptChannel: Mock<() => void>;
}

// Standalone shape (not `extends CastingController`) because the class's
// state fields are private; the fake exposes them for direct inspection.
interface ControllerUnderTest {
    scene: SceneStub;
    player: PlayerStub;
    primed: CastableSpell | null;
    pending: { spell: CastableSpell; target: unknown } | null;
    casting: { spell: CastableSpell; phase: string; timer: TimerStub } | null;
    getState(): string;
    isControllingMovement(): boolean;
    request(spell: CastableSpell): void;
    consumeTargetTap(enemy?: { x: number; y: number; alive: boolean }): boolean;
    onGroundTap(pointer: { x: number; y: number }): boolean;
    onPlayerTap(): void;
    onEnemyTap(enemy: { x: number; y: number; alive: boolean }): void;
    interruptForMove(): void;
    onHit(player?: unknown, attackType?: string): void;
    notifyDisabled(spell: CastableSpell): void;
    cancelAll(): void;
    update(): void;
    cleanup(): void;
}

function makeTimer(): TimerStub {
    return { remove: vi.fn() };
}

function makeController(): ControllerUnderTest {
    const controller = Object.create(CastingController.prototype) as ControllerUnderTest;
    controller.scene = {
        events: { on: vi.fn(), off: vi.fn(), emit: vi.fn() },
        time: { delayedCall: vi.fn(() => makeTimer()) },
        cameras: { main: { getWorldPoint: vi.fn((x: number, y: number) => ({ x, y })) } },
        selected: null,
    };
    controller.player = {
        x: 0,
        y: 0,
        alive: true,
        idle: vi.fn(),
        moveToWorldPoint: vi.fn(),
    };
    controller.primed = null;
    controller.pending = null;
    controller.casting = null;
    return controller;
}

function makeSpell(targetKind: TargetKind, overrides: Partial<SpellStub> = {}): SpellStub {
    return {
        name: "test-spell",
        targetKind,
        checkReady: vi.fn(() => true),
        castSpell: vi.fn(),
        onPrimed: vi.fn(),
        onPrimeCleared: vi.fn(),
        interruptChannel: vi.fn(),
        ...overrides,
    };
}

// Fire the callback captured by the delayedCall stub (index defaults to the
// most recent call).
function fireTimer(controller: ControllerUnderTest, index = -1): void {
    const calls = controller.scene.time.delayedCall.mock.calls;
    const call = calls.at(index)!;
    const [, callback, , context] = call as [number, () => void, unknown[], unknown];
    callback.call(context);
}

describe("automatic target health priority", () => {
    const candidate = (x: number, hp: number, max = 100) =>
        Object.assign(makeEnemy(x, 0), { health: { getValue: () => hp, stats: { max } } });
    const ability = () =>
        makeSpell("enemy", {
            minCastRange: 80,
            castRange: 200,
            autoTargetPriority: "lowest-health",
        });

    it("prefers current HP over proximity or health percentage", () => {
        const controller = makeController();
        const near = candidate(90, 20, 200);
        const weak = candidate(180, 10, 10);
        controller.scene.enemies = { getChildren: () => [near, weak] };
        const spell = ability();
        controller.request(spell);
        expect(spell.castSpell).toHaveBeenCalledWith(weak);
    });

    it("breaks equal-health ties by distance, then group order", () => {
        const controller = makeController();
        const far = candidate(180, 10);
        const first = candidate(90, 10);
        const second = candidate(90, 10);
        controller.scene.enemies = { getChildren: () => [far, first, second] };
        const spell = ability();
        controller.request(spell);
        expect(spell.castSpell).toHaveBeenCalledWith(first);
    });

    it("excludes dead, too-close, too-far and ineligible lower-health enemies", () => {
        const controller = makeController();
        const dead = candidate(100, 1);
        dead.alive = false;
        const close = candidate(40, 1);
        const far = candidate(220, 1);
        const blocked = candidate(120, 1);
        const valid = candidate(150, 50);
        controller.scene.enemies = { getChildren: () => [dead, close, far, blocked, valid] };
        const spell = ability();
        spell.canAutoSelect = (enemy) => enemy !== blocked;
        controller.request(spell);
        expect(spell.castSpell).toHaveBeenCalledWith(valid);
    });

    it("keeps explicit selected/tapped targets ahead of health ranking and auto filters", () => {
        const controller = makeController();
        const selected = candidate(150, 100);
        controller.scene.selected = selected;
        controller.scene.enemies = { getChildren: () => [candidate(100, 1)] };
        const spell = ability();
        spell.canAutoSelect = () => false;
        controller.request(spell);
        expect(spell.castSpell).toHaveBeenLastCalledWith(selected);
        controller.scene.selected = null;
        controller.request(spell);
        expect(controller.getState()).toBe("primed");
        controller.onEnemyTap(selected);
        expect(spell.castSpell).toHaveBeenCalledTimes(2);
    });

    it("retains nearest-first targeting for spells without health priority", () => {
        const controller = makeController();
        const near = candidate(90, 100);
        controller.scene.enemies = { getChildren: () => [candidate(180, 1), near] };
        const spell = makeSpell("enemy", { castRange: 200 });
        controller.request(spell);
        expect(spell.castSpell).toHaveBeenCalledWith(near);
    });
});

describe("CastingController.request — instant target kinds", () => {
    it("casts a self spell immediately at the player", () => {
        const controller = makeController();
        const spell = makeSpell("self");

        controller.request(spell);

        expect(spell.castSpell).toHaveBeenCalledWith(controller.player);
        expect(controller.getState()).toBe("idle");
    });

    it("casts a targetless (PBAoE) spell immediately with no target", () => {
        const controller = makeController();
        const spell = makeSpell("none");

        controller.request(spell);

        expect(spell.castSpell).toHaveBeenCalledWith(undefined);
    });

    it("refuses a spell that is not ready", () => {
        const controller = makeController();
        const spell = makeSpell("self", { checkReady: vi.fn(() => false) });

        controller.request(spell);

        expect(spell.castSpell).not.toHaveBeenCalled();
        expect(controller.getState()).toBe("idle");
    });
});

describe("CastingController.request — enemy target kind", () => {
    it("casts at the selected enemy when it is in range", () => {
        const controller = makeController();
        const enemy = { x: 50, y: 0, alive: true };
        controller.scene.selected = enemy;
        const spell = makeSpell("enemy", { castRange: 100 });

        controller.request(spell);

        expect(spell.castSpell).toHaveBeenCalledWith(enemy);
    });

    it("queues an approach when the selected enemy is out of range", () => {
        const controller = makeController();
        const enemy = { x: 500, y: 0, alive: true };
        controller.scene.selected = enemy;
        const spell = makeSpell("enemy", { castRange: 100 });

        controller.request(spell);

        expect(spell.castSpell).not.toHaveBeenCalled();
        expect(controller.getState()).toBe("approaching");
    });

    it("with nothing selected, selects the closest live enemy and casts at it", () => {
        const controller = makeController();
        const far = makeEnemy(80, 0);
        const near = makeEnemy(30, 40);
        const deadCloser = makeEnemy(5, 0, false);
        controller.scene.enemies = { getChildren: () => [far, deadCloser, near] };
        const spell = makeSpell("enemy", { castRange: 100 });

        controller.request(spell);

        // Selected exactly as a click would: the tap event, then select().
        expect(controller.scene.events.emit).toHaveBeenCalledWith("pointerdown:enemy", near);
        expect(near.select).toHaveBeenCalled();
        expect(far.select).not.toHaveBeenCalled();
        expect(deadCloser.select).not.toHaveBeenCalled();
        expect(spell.castSpell).toHaveBeenCalledWith(near);
    });

    it("primes without selecting when no live enemy is within range", () => {
        const controller = makeController();
        const enemy = makeEnemy(500, 0);
        controller.scene.enemies = { getChildren: () => [enemy] };
        const spell = makeSpell("enemy", { castRange: 100 });

        controller.request(spell);
        controller.update();

        expect(enemy.select).not.toHaveBeenCalled();
        expect(controller.scene.events.emit).not.toHaveBeenCalledWith("pointerdown:enemy", enemy);
        expect(spell.castSpell).not.toHaveBeenCalled();
        expect(controller.getState()).toBe("primed");
        expect(controller.player.moveToWorldPoint).not.toHaveBeenCalled();
    });

    it("auto-selects an enemy exactly at the edge of range", () => {
        const controller = makeController();
        const enemy = makeEnemy(100, 0);
        controller.scene.enemies = { getChildren: () => [enemy] };
        const spell = makeSpell("enemy", { castRange: 100 });

        controller.request(spell);

        expect(enemy.select).toHaveBeenCalled();
        expect(spell.castSpell).toHaveBeenCalledWith(enemy);
    });

    it("replaces a dead selection with the closest live enemy", () => {
        const controller = makeController();
        controller.scene.selected = { x: 10, y: 0, alive: false };
        const enemy = makeEnemy(50, 0);
        controller.scene.enemies = { getChildren: () => [enemy] };
        const spell = makeSpell("enemy", { castRange: 100 });

        controller.request(spell);

        expect(enemy.select).toHaveBeenCalled();
        expect(spell.castSpell).toHaveBeenCalledWith(enemy);
    });

    it("keeps a live selection rather than switching to a closer enemy", () => {
        const controller = makeController();
        const selected = { x: 90, y: 0, alive: true };
        controller.scene.selected = selected;
        const closer = makeEnemy(10, 0);
        controller.scene.enemies = { getChildren: () => [closer] };
        const spell = makeSpell("enemy", { castRange: 100 });

        controller.request(spell);

        expect(closer.select).not.toHaveBeenCalled();
        expect(spell.castSpell).toHaveBeenCalledWith(selected);
    });

    it("primes when only dead enemies remain", () => {
        const controller = makeController();
        controller.scene.enemies = { getChildren: () => [makeEnemy(10, 0, false)] };
        const spell = makeSpell("enemy", { castRange: 100 });

        controller.request(spell);

        expect(controller.getState()).toBe("primed");
    });

    it("does not auto-select for non-enemy spells", () => {
        const controller = makeController();
        const enemy = makeEnemy(10, 0);
        controller.scene.enemies = { getChildren: () => [enemy] };

        controller.request(makeSpell("none"));
        controller.request(makeSpell("self"));
        controller.request(makeSpell("ground"));

        expect(enemy.select).not.toHaveBeenCalled();
    });

    it("primes when no enemy is selected and none are alive", () => {
        const controller = makeController();
        const spell = makeSpell("enemy", { castRange: 100 });

        controller.request(spell);

        expect(controller.getState()).toBe("primed");
        expect(spell.onPrimed).toHaveBeenCalled();
        expect(controller.scene.events.emit).toHaveBeenCalledWith("spell:primed", spell);
    });

    it("pressing the primed spell's button again cancels the prime", () => {
        const controller = makeController();
        const spell = makeSpell("enemy", { castRange: 100 });

        controller.request(spell);
        controller.request(spell);

        expect(controller.getState()).toBe("idle");
        expect(spell.onPrimeCleared).toHaveBeenCalled();
        expect(controller.scene.events.emit).toHaveBeenCalledWith("spell:cleared", spell);
    });

    it("pressing a different button while primed switches the prime", () => {
        const controller = makeController();
        const first = makeSpell("enemy", { castRange: 100, name: "first" });
        const second = makeSpell("enemy", { castRange: 100, name: "second" });

        controller.request(first);
        controller.request(second);

        expect(first.onPrimeCleared).toHaveBeenCalled();
        expect(second.onPrimed).toHaveBeenCalled();
        expect(controller.getState()).toBe("primed");
    });
});

describe("CastingController tap routing while primed", () => {
    it("commits a primed enemy spell on an enemy tap", () => {
        const controller = makeController();
        const spell = makeSpell("enemy", { castRange: 100 });
        controller.request(spell);
        const enemy = { x: 10, y: 10, alive: true };

        controller.onEnemyTap(enemy);

        expect(spell.castSpell).toHaveBeenCalledWith(enemy);
    });

    it("clears a primed enemy spell on a ground tap and consumes it", () => {
        const controller = makeController();
        const spell = makeSpell("enemy", { castRange: 100 });
        controller.request(spell);

        const consumed = controller.onGroundTap({ x: 200, y: 200 });

        expect(consumed).toBe(true);
        expect(controller.getState()).toBe("idle");
        expect(spell.castSpell).not.toHaveBeenCalled();
    });

    it("clears a primed enemy spell when the player is tapped", () => {
        const controller = makeController();
        const spell = makeSpell("enemy", { castRange: 100 });
        controller.request(spell);

        controller.onPlayerTap();

        expect(controller.getState()).toBe("idle");
        expect(spell.castSpell).not.toHaveBeenCalled();
    });

    it("places a primed ground spell at the world tap point", () => {
        const controller = makeController();
        const spell = makeSpell("ground", { castRange: 1000 });
        controller.request(spell);

        const consumed = controller.onGroundTap({ x: 80, y: 60 });

        expect(consumed).toBe(true);
        expect(controller.scene.cameras.main.getWorldPoint).toHaveBeenCalledWith(80, 60);
        expect(spell.castSpell).toHaveBeenCalledWith({ x: 80, y: 60 });
    });

    it("places a primed ground spell at a tapped enemy's position", () => {
        const controller = makeController();
        const spell = makeSpell("ground", { castRange: 1000 });
        controller.request(spell);

        controller.onEnemyTap({ x: 30, y: 40, alive: true });

        expect(spell.castSpell).toHaveBeenCalledWith({ x: 30, y: 40 });
    });

    it("does not consume ground taps when idle", () => {
        const controller = makeController();

        expect(controller.onGroundTap({ x: 0, y: 0 })).toBe(false);
    });
});

describe("CastingController approach (walk into range)", () => {
    it("walks toward an out-of-range target and casts on arrival", () => {
        const controller = makeController();
        const enemy = { x: 500, y: 0, alive: true };
        controller.scene.selected = enemy;
        const spell = makeSpell("enemy", { castRange: 100 });
        controller.request(spell);

        controller.update();
        expect(controller.player.moveToWorldPoint).toHaveBeenCalledWith(enemy, 8);
        expect(spell.castSpell).not.toHaveBeenCalled();

        controller.player.x = 450;
        controller.update();
        expect(controller.player.idle).toHaveBeenCalled();
        expect(spell.castSpell).toHaveBeenCalledWith(enemy);
        expect(controller.getState()).toBe("idle");
    });

    it("abandons the approach when the target dies", () => {
        const controller = makeController();
        const enemy = { x: 500, y: 0, alive: true };
        controller.scene.selected = enemy;
        const spell = makeSpell("enemy", { castRange: 100 });
        controller.request(spell);

        enemy.alive = false;
        controller.update();

        expect(controller.getState()).toBe("idle");
        expect(spell.castSpell).not.toHaveBeenCalled();
        expect(controller.scene.events.emit).toHaveBeenCalledWith("spell:cleared", spell);
    });

    it("retargets a queued enemy cast when another enemy is tapped", () => {
        const controller = makeController();
        const first = { x: 500, y: 0, alive: true };
        controller.scene.selected = first;
        const spell = makeSpell("enemy", { castRange: 100 });
        controller.request(spell);

        const second = { x: 50, y: 0, alive: true };
        controller.onEnemyTap(second);
        controller.update();

        expect(spell.castSpell).toHaveBeenCalledWith(second);
    });

    it("a move command cancels the queued approach", () => {
        const controller = makeController();
        const enemy = { x: 500, y: 0, alive: true };
        controller.scene.selected = enemy;
        const spell = makeSpell("enemy", { castRange: 100 });
        controller.request(spell);

        controller.interruptForMove();

        expect(controller.getState()).toBe("idle");
        expect(spell.castSpell).not.toHaveBeenCalled();
    });
});

describe("CastingController wind-up casts", () => {
    it("schedules the cast on the scene clock and roots the player", () => {
        const controller = makeController();
        const spell = makeSpell("self", { castTime: 1.5 });

        controller.request(spell);

        expect(controller.player.idle).toHaveBeenCalled();
        expect(controller.scene.time.delayedCall).toHaveBeenCalledWith(
            1500,
            expect.any(Function),
            [],
            controller
        );
        expect(controller.getState()).toBe("casting");
        expect(controller.scene.events.emit).toHaveBeenCalledWith("spell:castbar:start", {
            spell,
            duration: 1.5,
        });
        expect(spell.castSpell).not.toHaveBeenCalled();
    });

    it("prefers the spell's live windUpTime over its static castTime", () => {
        const controller = makeController();
        const spell = makeSpell("self", { castTime: 1, windUpTime: () => 0 });

        controller.request(spell);

        expect(controller.scene.time.delayedCall).not.toHaveBeenCalled();
        expect(spell.castSpell).toHaveBeenCalledTimes(1);
        expect(controller.getState()).toBe("idle");
    });

    it("fires the spell when the wind-up completes", () => {
        const controller = makeController();
        const spell = makeSpell("self", { castTime: 1 });
        controller.request(spell);

        fireTimer(controller);

        expect(spell.castSpell).toHaveBeenCalledWith(controller.player);
        expect(controller.scene.events.emit).toHaveBeenCalledWith("spell:castbar:stop", {
            spell,
            completed: true,
        });
        expect(controller.getState()).toBe("idle");
    });

    it("a move command interrupts the wind-up without casting", () => {
        const controller = makeController();
        const spell = makeSpell("self", { castTime: 1 });
        controller.request(spell);
        const timer = controller.casting!.timer;

        controller.interruptForMove();

        expect(timer.remove).toHaveBeenCalled();
        expect(spell.castSpell).not.toHaveBeenCalled();
        expect(controller.scene.events.emit).toHaveBeenCalledWith("spell:castbar:stop", {
            spell,
            completed: false,
        });
        expect(controller.scene.events.emit).toHaveBeenCalledWith("spell:interrupted", spell);
        expect(controller.getState()).toBe("idle");
    });

    it("taking a hit interrupts the wind-up", () => {
        const controller = makeController();
        const spell = makeSpell("self", { castTime: 1 });
        controller.request(spell);

        controller.onHit();

        expect(spell.castSpell).not.toHaveBeenCalled();
        expect(controller.getState()).toBe("idle");
    });

    it("taking a hit does not break a queued approach", () => {
        const controller = makeController();
        const enemy = { x: 500, y: 0, alive: true };
        controller.scene.selected = enemy;
        const spell = makeSpell("enemy", { castRange: 100 });
        controller.request(spell);

        controller.onHit();

        expect(controller.getState()).toBe("approaching");
    });

    it("pressing the casting spell's button again is a plain cancel", () => {
        const controller = makeController();
        const spell = makeSpell("self", { castTime: 1 });
        controller.request(spell);

        controller.request(spell);

        expect(spell.castSpell).not.toHaveBeenCalled();
        expect(controller.getState()).toBe("idle");
    });

    it("pressing another button interrupts the cast and starts the new one", () => {
        const controller = makeController();
        const first = makeSpell("self", { castTime: 1, name: "first" });
        const second = makeSpell("self", { name: "second" });
        controller.request(first);

        controller.request(second);

        expect(first.castSpell).not.toHaveBeenCalled();
        expect(second.castSpell).toHaveBeenCalledWith(controller.player);
    });

    it("does not fire when the target dies during the wind-up", () => {
        const controller = makeController();
        const enemy = { x: 10, y: 0, alive: true };
        controller.scene.selected = enemy;
        const spell = makeSpell("enemy", { castRange: 100, castTime: 1 });
        controller.request(spell);

        enemy.alive = false;
        fireTimer(controller);

        expect(spell.castSpell).not.toHaveBeenCalled();
        expect(controller.scene.events.emit).toHaveBeenCalledWith("spell:interrupted", spell);
    });

    it.each([
        [79.99, false],
        [80, true],
        [200, true],
        [200.01, false],
    ] as const)(
        "checks the enemy range band at release (distance=%s, fires=%s)",
        (distance, fires) => {
            const controller = makeController();
            const enemy = makeEnemy(100, 0);
            controller.scene.selected = enemy;
            const spell = makeSpell("enemy", { minCastRange: 80, castRange: 200, castTime: 1 });
            controller.request(spell);

            enemy.x = distance;
            fireTimer(controller);

            if (fires) {
                expect(spell.castSpell).toHaveBeenCalledExactlyOnceWith(enemy);
                expect(controller.scene.events.emit).not.toHaveBeenCalledWith(
                    "spell:interrupted",
                    spell
                );
            } else {
                // castSpell owns resource charging, cooldowns and projectile launch:
                // none may run when release fails its range check.
                expect(spell.castSpell).not.toHaveBeenCalled();
                expect(spell.onPrimeCleared).toHaveBeenCalledOnce();
                expect(controller.scene.events.emit).toHaveBeenCalledWith(
                    "spell:interrupted",
                    spell
                );
                expect(controller.player.moveToWorldPoint).not.toHaveBeenCalled();
            }
            expect(controller.scene.events.emit).toHaveBeenCalledWith("spell:castbar:stop", {
                spell,
                completed: fires,
            });
            expect(controller.getState()).toBe("idle");
        }
    );

    it("allows an enemy to leave range and return before release", () => {
        const controller = makeController();
        const enemy = makeEnemy(50, 0);
        controller.scene.selected = enemy;
        const spell = makeSpell("enemy", { castRange: 100, castTime: 1 });
        controller.request(spell);

        enemy.x = 200;
        controller.update();
        expect(controller.getState()).toBe("casting");
        enemy.x = 75;
        fireTimer(controller);

        expect(spell.castSpell).toHaveBeenCalledExactlyOnceWith(enemy);
    });

    it("uses the caster's current position for the release check", () => {
        const controller = makeController();
        const enemy = makeEnemy(50, 0);
        controller.scene.selected = enemy;
        const spell = makeSpell("enemy", { castRange: 100, castTime: 1 });
        controller.request(spell);

        controller.player.y = 100;
        fireTimer(controller);

        expect(spell.castSpell).not.toHaveBeenCalled();
        expect(controller.getState()).toBe("idle");
    });

    it("keeps enemy casts with no maximum range unbounded", () => {
        const controller = makeController();
        const enemy = makeEnemy(50, 0);
        controller.scene.selected = enemy;
        const spell = makeSpell("enemy", { castTime: 1 });
        controller.request(spell);

        enemy.x = 10000;
        fireTimer(controller);

        expect(spell.castSpell).toHaveBeenCalledExactlyOnceWith(enemy);
    });

    it.each(["ground", "remote-enemy"] as const)(
        "does not apply the enemy release rule to %s casts",
        (kind) => {
            const controller = makeController();
            const enemy = makeEnemy(50, 0);
            controller.scene.selected = enemy;
            const spell = makeSpell(kind, { castRange: 100, castTime: 1 });
            controller.request(spell);
            if (kind === "ground") controller.onGroundTap({ x: 50, y: 0 });

            controller.player.x = 500;
            fireTimer(controller);

            expect(spell.castSpell).toHaveBeenCalledOnce();
            expect(controller.getState()).toBe("idle");
        }
    );

    it("accepts the next spell immediately after a range failure", () => {
        const controller = makeController();
        const enemy = makeEnemy(50, 0);
        controller.scene.selected = enemy;
        const spell = makeSpell("enemy", { castRange: 100, castTime: 1 });
        controller.request(spell);
        enemy.x = 200;
        fireTimer(controller);

        const next = makeSpell("self");
        controller.request(next);

        expect(spell.castSpell).not.toHaveBeenCalled();
        expect(next.castSpell).toHaveBeenCalledExactlyOnceWith(controller.player);
        expect(controller.getState()).toBe("idle");
    });

    it("does not fire when the resource drained during the wind-up", () => {
        const controller = makeController();
        const spell = makeSpell("self", { castTime: 1 });
        controller.request(spell);

        spell.checkReady.mockReturnValue(false);
        fireTimer(controller);

        expect(spell.castSpell).not.toHaveBeenCalled();
    });
});

describe("CastingController channels", () => {
    it("cancels a channel and its cast bar once when its target dies", () => {
        const controller = makeController();
        const spell = makeSpell("enemy", { castRange: 100, channelDuration: 5 });
        const enemy = { x: 10, y: 0, alive: true };
        controller.scene.selected = enemy;
        controller.request(spell);
        const timer = controller.casting!.timer;

        enemy.alive = false;
        controller.update();
        controller.update();

        expect(controller.getState()).toBe("idle");
        expect(timer.remove).toHaveBeenCalledWith(false);
        expect(spell.interruptChannel).toHaveBeenCalledTimes(1);
        expect(controller.scene.events.emit).toHaveBeenCalledWith("spell:castbar:stop", {
            spell,
            completed: false,
        });
    });

    it("keeps channeling while the target is alive", () => {
        const controller = makeController();
        const spell = makeSpell("enemy", { castRange: 100, channelDuration: 5 });
        controller.scene.selected = { x: 10, y: 0, alive: true };
        controller.request(spell);

        controller.update();

        expect(controller.getState()).toBe("casting");
        expect(spell.interruptChannel).not.toHaveBeenCalled();
    });

    // #739: a two-state slot can switch inside its own effect; the channel
    // belongs to the state that was cast, read before castSpell runs.
    it("reads the channel of the state that was cast", () => {
        const controller = makeController();
        const spell = makeSpell("self");
        spell.castSpell.mockImplementation(() => {
            spell.channelDuration = 5;
        });

        controller.request(spell);

        expect(spell.castSpell).toHaveBeenCalled();
        expect(controller.getState()).toBe("idle");
    });

    it("casts immediately and holds the casting state for the channel", () => {
        const controller = makeController();
        const spell = makeSpell("enemy", { castRange: 100, channelDuration: 5 });
        const enemy = { x: 10, y: 0, alive: true };
        controller.scene.selected = enemy;

        controller.request(spell);

        expect(spell.castSpell).toHaveBeenCalledWith(enemy);
        expect(controller.getState()).toBe("casting");
        expect(controller.scene.events.emit).toHaveBeenCalledWith("spell:castbar:start", {
            spell,
            duration: 5,
        });
    });

    it("breaking the channel notifies the spell", () => {
        const controller = makeController();
        const spell = makeSpell("enemy", { castRange: 100, channelDuration: 5 });
        controller.scene.selected = { x: 10, y: 0, alive: true };
        controller.request(spell);

        controller.onHit();

        expect(spell.interruptChannel).toHaveBeenCalled();
        expect(controller.getState()).toBe("idle");
    });

    it("a completed channel just returns to idle", () => {
        const controller = makeController();
        const spell = makeSpell("enemy", { castRange: 100, channelDuration: 5 });
        controller.scene.selected = { x: 10, y: 0, alive: true };
        controller.request(spell);

        fireTimer(controller);

        expect(spell.interruptChannel).not.toHaveBeenCalled();
        expect(controller.getState()).toBe("idle");
    });

    it("a ranged hit does not break a channel", () => {
        const controller = makeController();
        const spell = makeSpell("enemy", { castRange: 100, channelDuration: 5 });
        controller.scene.selected = { x: 10, y: 0, alive: true };
        controller.request(spell);

        controller.onHit(controller.player, "ranged");

        expect(spell.interruptChannel).not.toHaveBeenCalled();
        expect(controller.getState()).toBe("casting");
    });

    it("a melee hit still breaks a channel", () => {
        const controller = makeController();
        const spell = makeSpell("enemy", { castRange: 100, channelDuration: 5 });
        controller.scene.selected = { x: 10, y: 0, alive: true };
        controller.request(spell);

        controller.onHit(controller.player, "melee");

        expect(spell.interruptChannel).toHaveBeenCalled();
        expect(controller.getState()).toBe("idle");
    });

    it("a hit with no combat type still breaks a channel", () => {
        const controller = makeController();
        const spell = makeSpell("enemy", { castRange: 100, channelDuration: 5 });
        controller.scene.selected = { x: 10, y: 0, alive: true };
        controller.request(spell);

        controller.onHit();

        expect(spell.interruptChannel).toHaveBeenCalled();
        expect(controller.getState()).toBe("idle");
    });

    it("a ranged hit still breaks a wind-up", () => {
        const controller = makeController();
        const spell = makeSpell("self", { castTime: 1 });
        controller.request(spell);

        controller.onHit(controller.player, "ranged");

        expect(spell.castSpell).not.toHaveBeenCalled();
        expect(controller.getState()).toBe("idle");
    });
});

describe("CastingController ground reticle", () => {
    interface ReticleStub {
        show: ReturnType<typeof vi.fn>;
        hide: ReturnType<typeof vi.fn>;
        placeAt: ReturnType<typeof vi.fn>;
        cleanup: ReturnType<typeof vi.fn>;
    }

    function withReticle(controller: ControllerUnderTest): ReticleStub {
        const reticle = { show: vi.fn(), hide: vi.fn(), placeAt: vi.fn(), cleanup: vi.fn() };
        (controller as unknown as { reticle: ReticleStub }).reticle = reticle;
        return reticle;
    }

    it("shows the ring with the spell's radius while a ground spell is primed", () => {
        const controller = makeController();
        const reticle = withReticle(controller);
        const spell = makeSpell("ground", { castRange: 1000, aoeRadius: 25 });

        controller.request(spell);

        expect(reticle.show).toHaveBeenCalledWith(25);
    });

    it("hides the ring when the prime clears", () => {
        const controller = makeController();
        const reticle = withReticle(controller);
        const spell = makeSpell("ground", { castRange: 1000 });
        controller.request(spell);

        controller.request(spell); // toggle off

        expect(reticle.hide).toHaveBeenCalled();
    });

    it("flashes the ring at the committed placement point", () => {
        const controller = makeController();
        const reticle = withReticle(controller);
        const spell = makeSpell("ground", { castRange: 1000 });
        controller.request(spell);

        controller.onGroundTap({ x: 80, y: 60 });

        expect(reticle.placeAt).toHaveBeenCalledWith({ x: 80, y: 60 }, undefined);
    });

    it("skips the primed ring for a spell that opts out, drawing it on ground tap", () => {
        const controller = makeController();
        const reticle = withReticle(controller);
        const spell = makeSpell("ground", { castRange: 1000, aoeRadius: 25, hidePrimeRing: true });

        controller.request(spell);
        expect(reticle.show).not.toHaveBeenCalled();

        controller.onGroundTap({ x: 80, y: 60 });
        expect(reticle.placeAt).toHaveBeenCalledWith({ x: 80, y: 60 }, 25);
    });

    it("draws the opted-out ring on an enemy tap", () => {
        const controller = makeController();
        const reticle = withReticle(controller);
        const spell = makeSpell("ground", { castRange: 1000, aoeRadius: 25, hidePrimeRing: true });
        controller.request(spell);

        controller.onEnemyTap({ x: 10, y: 20 } as never);

        expect(reticle.show).not.toHaveBeenCalled();
        expect(reticle.placeAt).toHaveBeenCalledWith({ x: 10, y: 20 }, 25);
    });

    it.each(["ground", "player", "enemy"] as const)(
        "keeps reticle-free tap placement on %s",
        (route) => {
            const controller = makeController();
            const reticle = withReticle(controller);
            const spell = makeSpell("ground", { castRange: 1000, hideTargetReticle: true });
            controller.request(spell);
            expect(reticle.show).not.toHaveBeenCalled();
            if (route === "ground") controller.onGroundTap({ x: 80, y: 60 });
            if (route === "player") controller.onPlayerTap();
            if (route === "enemy") controller.onEnemyTap({ x: 10, y: 20 } as never);
            expect(reticle.placeAt).not.toHaveBeenCalled();
            expect(spell.castSpell).toHaveBeenCalledOnce();
        }
    );
    it("does not show the ring for enemy-target primes", () => {
        const controller = makeController();
        const reticle = withReticle(controller);
        const spell = makeSpell("enemy", { castRange: 100 });

        controller.request(spell);

        expect(reticle.show).not.toHaveBeenCalled();
    });
});

describe("CastingController.notifyDisabled", () => {
    it("clears the prime when the primed spell is disabled", () => {
        const controller = makeController();
        const spell = makeSpell("enemy", { castRange: 100 });
        controller.request(spell);

        controller.notifyDisabled(spell);

        expect(controller.getState()).toBe("idle");
    });

    it("ignores spells that are not in flight", () => {
        const controller = makeController();
        const primed = makeSpell("enemy", { castRange: 100, name: "primed" });
        const other = makeSpell("enemy", { castRange: 100, name: "other" });
        controller.request(primed);

        controller.notifyDisabled(other);

        expect(controller.getState()).toBe("primed");
    });

    // Regression: a channelled self-buff (Invocation) goes on cooldown the moment
    // it casts, and the next resource-regen `change` disables its button and
    // notifies the controller. That must NOT break the already-committed channel
    // — otherwise the channel starts and immediately stops.
    it("does not interrupt a committed channel when its spell is disabled", () => {
        const controller = makeController();
        const spell = makeSpell("self", { channelDuration: 5 });
        controller.request(spell);
        expect(controller.getState()).toBe("casting");

        controller.notifyDisabled(spell);

        expect(spell.interruptChannel).not.toHaveBeenCalled();
        expect(controller.getState()).toBe("casting");
    });

    // A wind-up has not committed its cost yet, so a spell going unavailable
    // during it is still cancelled.
    it("still interrupts a wind-up when its spell is disabled", () => {
        const controller = makeController();
        const spell = makeSpell("self", { castTime: 1 });
        controller.request(spell);
        expect(controller.getState()).toBe("casting");

        controller.notifyDisabled(spell);

        expect(controller.getState()).toBe("idle");
    });
});

describe("CastingController.cleanup", () => {
    it("removes its scene listeners and kills any live cast timer", () => {
        const controller = makeController();
        const spell = makeSpell("self", { castTime: 1 });
        controller.request(spell);
        const timer = controller.casting!.timer;

        controller.cleanup();

        expect(controller.scene.events.off).toHaveBeenCalledWith(
            "pointerdown:enemy",
            CastingController.prototype.onEnemyTap,
            controller
        );
        expect(controller.scene.events.off).toHaveBeenCalledWith(
            "pointerdown:player",
            CastingController.prototype.onPlayerTap,
            controller
        );
        expect(controller.scene.events.off).toHaveBeenCalledWith(
            "keypress:esc",
            CastingController.prototype.cancelAll,
            controller
        );
        expect(controller.scene.events.off).toHaveBeenCalledWith(
            "player:hit",
            CastingController.prototype.onHit,
            controller
        );
        expect(controller.scene.events.off).toHaveBeenCalledWith(
            Scenes.Events.SHUTDOWN,
            CastingController.prototype.cleanup,
            controller
        );
        expect(timer.remove).toHaveBeenCalled();
        expect(controller.getState()).toBe("idle");
    });

    it("is idempotent", () => {
        const controller = makeController();

        controller.cleanup();
        controller.cleanup();

        expect(controller.getState()).toBe("idle");
    });
});

describe("CastingController min cast range (Charge)", () => {
    const charge = () => makeSpell("enemy", { castRange: 200, minCastRange: 80 });

    it.each([
        ["inside min range", 50],
        ["outside max range", 300],
    ])("primes when the selected target is %s", (_label, x) => {
        const controller = makeController();
        const spell = charge();
        controller.scene.selected = makeEnemy(x, 0);
        controller.request(spell);
        expect(spell.castSpell).not.toHaveBeenCalled();
        expect(controller.getState()).toBe("primed");
    });

    it("casts at a selected target inside the band", () => {
        const controller = makeController();
        const spell = charge();
        const enemy = makeEnemy(150, 0);
        controller.scene.selected = enemy;
        controller.request(spell);
        expect(spell.castSpell).toHaveBeenCalledWith(enemy);
    });

    it("auto-selects only enemies inside the band", () => {
        const controller = makeController();
        const spell = charge();
        const near = makeEnemy(40, 0);
        const banded = makeEnemy(120, 0);
        controller.scene.enemies = { getChildren: () => [near, banded] };
        controller.request(spell);
        expect(near.select).not.toHaveBeenCalled();
        expect(spell.castSpell).toHaveBeenCalledWith(banded);
    });

    it("skips a blocked nearer enemy for an eligible farther enemy", () => {
        const controller = makeController();
        const blocked = makeEnemy(100, 0);
        const clear = makeEnemy(0, 150);
        const spell = charge();
        spell.canAutoSelect = (target) => target !== blocked;
        controller.scene.enemies = { getChildren: () => [blocked, clear] };
        controller.request(spell);
        expect(blocked.select).not.toHaveBeenCalled();
        expect(clear.select).toHaveBeenCalledOnce();
        expect(spell.castSpell).toHaveBeenCalledWith(clear);
    });

    it("primes without selecting or casting when all candidates are blocked", () => {
        const controller = makeController();
        const enemy = makeEnemy(100, 0);
        const spell = charge();
        spell.canAutoSelect = () => false;
        controller.scene.enemies = { getChildren: () => [enemy] };
        controller.request(spell);
        expect(enemy.select).not.toHaveBeenCalled();
        expect(spell.castSpell).not.toHaveBeenCalled();
        expect(controller.getState()).toBe("primed");
    });

    it("keeps manually selected and tapped targets eligible even through terrain", () => {
        const controller = makeController();
        const enemy = makeEnemy(150, 0);
        const spell = charge();
        spell.canAutoSelect = () => false;
        controller.scene.selected = enemy;
        controller.request(spell);
        expect(spell.castSpell).toHaveBeenCalledWith(enemy);
        spell.castSpell.mockClear();
        controller.scene.selected = null;
        controller.request(spell);
        controller.onEnemyTap(enemy);
        expect(spell.castSpell).toHaveBeenCalledWith(enemy);
    });

    it("primed tap beyond max range walks into range then casts", () => {
        const controller = makeController();
        const spell = charge();
        controller.request(spell);
        const far = makeEnemy(300, 0);
        controller.onEnemyTap(far);
        expect(controller.getState()).toBe("approaching");
        controller.update();
        expect(controller.player.moveToWorldPoint).toHaveBeenCalledWith(far, 8);
        controller.player.x = 150;
        controller.update();
        expect(spell.castSpell).toHaveBeenCalledWith(far);
    });

    it("primed tap inside min range unprimes without casting", () => {
        const controller = makeController();
        const spell = charge();
        controller.request(spell);
        controller.onEnemyTap(makeEnemy(50, 0));
        expect(spell.castSpell).not.toHaveBeenCalled();
        expect(controller.getState()).toBe("idle");
        expect(spell.onPrimeCleared).toHaveBeenCalled();
    });
});

describe("CastingController remote enemy targeting", () => {
    it("primes with nearby enemies without selecting, chasing or attacking them", () => {
        const controller = makeController();
        const enemy = makeEnemy(10, 0);
        controller.scene.enemies = { getChildren: () => [enemy] };
        const spell = makeSpell("remote-enemy");
        controller.request(spell);
        expect(controller.getState()).toBe("primed");
        expect(enemy.select).not.toHaveBeenCalled();
        expect(controller.scene.events.emit).not.toHaveBeenCalledWith("pointerdown:enemy", enemy);
        expect(controller.player.idle).not.toHaveBeenCalled();
        expect(controller.player.moveToWorldPoint).not.toHaveBeenCalled();
        expect(spell.castSpell).not.toHaveBeenCalled();
        expect(controller.consumeTargetTap(enemy)).toBe(true);
        expect(spell.castSpell).toHaveBeenCalledWith(enemy);
        expect(controller.scene.selected).toBeNull();
        expect(controller.player.idle).not.toHaveBeenCalled();
        expect(controller.player.moveToWorldPoint).not.toHaveBeenCalled();
        expect(controller.consumeTargetTap(enemy)).toBe(false);
    });

    it("commands selected targets in and out of attack range without interrupting the player", () => {
        const controller = makeController();
        const spell = makeSpell("remote-enemy", { castRange: 10 });
        for (const x of [5, 100, 200]) {
            const target = {
                ...makeEnemy(x, 0),
                deselect: vi.fn(() => {
                    controller.scene.selected = null;
                }),
            };
            controller.scene.selected = target;
            controller.request(spell);
            expect(target.deselect).not.toHaveBeenCalled();
            expect(spell.castSpell).toHaveBeenLastCalledWith(target);
            expect(controller.getState()).toBe("idle");
            expect(controller.scene.selected).toBe(target);
        }
        expect(controller.player.moveToWorldPoint).not.toHaveBeenCalled();
        expect(controller.player.idle).not.toHaveBeenCalled();
    });

    it.each(["floor", "player"])(
        "a primed %s tap clears only the remote target without casting",
        (tap) => {
            const controller = makeController();
            const onTargetCleared = vi.fn();
            const spell = makeSpell("remote-enemy", { onTargetCleared });
            controller.request(spell);
            if (tap === "floor") expect(controller.onGroundTap({ x: 100, y: 100 })).toBe(true);
            else expect(controller.consumeTargetTap()).toBe(true);
            expect(onTargetCleared).toHaveBeenCalledOnce();
            expect(spell.castSpell).not.toHaveBeenCalled();
            expect(controller.getState()).toBe("idle");
            expect(controller.player.idle).not.toHaveBeenCalled();
            expect(controller.player.moveToWorldPoint).not.toHaveBeenCalled();
        }
    );

    it("button/escape cancellation does not disengage the remote actor", () => {
        const controller = makeController();
        const spell = makeSpell("remote-enemy", { onTargetCleared: vi.fn() });
        controller.request(spell);
        controller.request(spell);
        controller.request(spell);
        controller.cancelAll();
        expect(spell.onTargetCleared).not.toHaveBeenCalled();
    });

    it.each(["enemy", "ground", "self", "none"] as const)(
        "does not consume ordinary %s targeting input",
        (kind) => {
            const controller = makeController();
            controller.primed = makeSpell(kind);
            expect(controller.consumeTargetTap(makeEnemy(10, 0))).toBe(false);
            expect(controller.consumeTargetTap()).toBe(false);
            expect(controller.getState()).toBe("primed");
        }
    );
});

describe("manual enemy targeting", () => {
    it.each([false, true])(
        "always primes, regardless of nearby enemies or selection (selected=%s)",
        (selected) => {
            const controller = makeController();
            const enemy = makeEnemy(50, 0);
            controller.scene.enemies = { getChildren: () => [enemy] };
            controller.scene.selected = selected ? enemy : null;
            const spell = makeSpell("enemy", { manualTarget: true, castRange: 100 });
            controller.request(spell);
            expect(controller.getState()).toBe("primed");
            expect(spell.castSpell).not.toHaveBeenCalled();
            expect(enemy.select).not.toHaveBeenCalled();
            expect(controller.player.moveToWorldPoint).not.toHaveBeenCalled();
            expect(controller.scene.selected).toBe(selected ? enemy : null);
            controller.request(spell);
            expect(controller.getState()).toBe("idle");
        }
    );

    it("casts on a tapped secondary enemy without selecting it or interrupting the existing attack", () => {
        const controller = makeController();
        const original = makeEnemy(20, 0);
        const secondary = makeEnemy(80, 0);
        controller.scene.selected = original;
        const spell = makeSpell("enemy", { manualTarget: true, castRange: 100 });
        controller.request(spell);
        expect(controller.consumeTargetTap(secondary)).toBe(true);
        expect(spell.castSpell).toHaveBeenCalledExactlyOnceWith(secondary);
        expect(controller.scene.selected).toBe(original);
        expect(secondary.select).not.toHaveBeenCalled();
        expect(controller.player.idle).not.toHaveBeenCalled();
        expect(controller.isControllingMovement()).toBe(false);
    });

    it("lets a first enemy tap select its target, approaches, then releases movement to auto-attack", () => {
        const controller = makeController();
        const target = makeEnemy(500, 0);
        const spell = makeSpell("enemy", { manualTarget: true, castRange: 100 });
        controller.request(spell);
        // Enemy's input handler emits the cast event and then selects the enemy.
        expect(controller.consumeTargetTap(target)).toBe(false);
        controller.onEnemyTap(target);
        controller.scene.selected = target;
        controller.update();
        expect(controller.getState()).toBe("approaching");
        expect(controller.isControllingMovement()).toBe(true);
        expect(controller.player.moveToWorldPoint).toHaveBeenCalledWith(target, 8);
        expect(spell.castSpell).not.toHaveBeenCalled();
        controller.player.x = 400;
        controller.update();
        expect(spell.castSpell).toHaveBeenCalledExactlyOnceWith(target);
        expect(controller.scene.selected).toBe(target);
        expect(controller.isControllingMovement()).toBe(false);
    });

    it("keeps the original attack target through a secondary approach and retargeted cast", () => {
        const controller = makeController();
        const original = makeEnemy(20, 0);
        const secondary = makeEnemy(500, 0);
        const third = makeEnemy(600, 0);
        controller.scene.selected = original;
        const spell = makeSpell("enemy", { manualTarget: true, castRange: 100 });
        controller.request(spell);
        expect(controller.consumeTargetTap(secondary)).toBe(true);
        controller.update();
        expect(controller.isControllingMovement()).toBe(true);
        expect(controller.scene.selected).toBe(original);
        expect(controller.consumeTargetTap(third)).toBe(true);
        controller.player.x = 500;
        controller.update();
        expect(spell.castSpell).toHaveBeenCalledExactlyOnceWith(third);
        expect(controller.scene.selected).toBe(original);
        expect(controller.isControllingMovement()).toBe(false);
    });

    it("cancels a prime on a floor tap while retaining an existing attack selection", () => {
        const controller = makeController();
        const original = makeEnemy(20, 0);
        controller.scene.selected = original;
        const spell = makeSpell("enemy", { manualTarget: true });
        controller.request(spell);
        expect(controller.consumeTargetTap()).toBe(true);
        expect(controller.scene.selected).toBe(original);
        expect(controller.getState()).toBe("idle");
        expect(spell.castSpell).not.toHaveBeenCalled();
    });

    it("releases movement on a cancelled approach or dead target", () => {
        for (const cancel of [false, true]) {
            const controller = makeController();
            const target = makeEnemy(500, 0);
            const spell = makeSpell("enemy", { manualTarget: true, castRange: 100 });
            controller.request(spell);
            controller.onEnemyTap(target);
            if (cancel) controller.interruptForMove();
            else {
                target.alive = false;
                controller.update();
            }
            expect(controller.isControllingMovement()).toBe(false);
            expect(controller.getState()).toBe("idle");
            expect(spell.castSpell).not.toHaveBeenCalled();
        }
    });
});

describe("corpse", () => {
    // "corpse" targeting (#701): auto-pick the nearest valid corpse in range,
    // else prime for a tap; a tap picks the corpse nearest it. Real prototype,
    // constructor-free fakes (as CastingController.test.ts).

    interface ControllerUnderTest {
        scene: ReturnType<typeof makeScene>;
        player: {
            x: number;
            y: number;
            alive: boolean;
            idle: ReturnType<typeof vi.fn>;
            moveToWorldPoint: ReturnType<typeof vi.fn>;
        };
        primed: CastableSpell | null;
        pending: { spell: CastableSpell; target: unknown } | null;
        casting: unknown;
        getState(): string;
        request(spell: CastableSpell): void;
        onGroundTap(pointer: { x: number; y: number }): boolean;
        onEnemyTap(enemy: { x: number; y: number; alive: boolean }): void;
        update(): void;
    }

    function makeScene() {
        return {
            events: { on: vi.fn(), off: vi.fn(), once: vi.fn(), emit: vi.fn() },
            time: { delayedCall: vi.fn(() => ({ remove: vi.fn() })) },
            cameras: { main: { getWorldPoint: vi.fn((x: number, y: number) => ({ x, y })) } },
            selected: null,
        };
    }

    function makeController(): ControllerUnderTest {
        const controller = Object.create(CastingController.prototype) as ControllerUnderTest;
        controller.scene = makeScene();
        controller.player = { x: 0, y: 0, alive: true, idle: vi.fn(), moveToWorldPoint: vi.fn() };
        controller.primed = null;
        controller.pending = null;
        controller.casting = null;
        return controller;
    }

    function makeSpell(over: Partial<CastableSpell> = {}) {
        return {
            name: "raise",
            targetKind: "corpse" as const,
            castRange: 100,
            checkReady: vi.fn(() => true),
            castSpell: vi.fn(),
            onPrimed: vi.fn(),
            onPrimeCleared: vi.fn(),
            ...over,
        };
    }

    const registryFor = (controller: ControllerUnderTest) =>
        Corpses.for(controller.scene as unknown as Scene);

    const addCorpse = (
        controller: ControllerUnderTest,
        x: number,
        y: number,
        boss = false
    ): Corpse =>
        registryFor(controller).add({ id: `${x},${y}`, x, y, boss } as DeathContext, vi.fn());

    let made: ControllerUnderTest[] = [];
    const controllerWithCorpses = () => {
        const controller = makeController();
        made.push(controller);
        return controller;
    };
    afterEach(() => {
        made.forEach((c) => Corpses.peek(c.scene as unknown as Scene)?.cleanup());
        made = [];
    });

    describe("CastingController corpse targeting (#701)", () => {
        it("auto-casts at the nearest corpse in range", () => {
            const controller = controllerWithCorpses();
            addCorpse(controller, 80, 0);
            const near = addCorpse(controller, 30, 0);
            const spell = makeSpell();

            controller.request(spell);

            expect(spell.castSpell).toHaveBeenCalledExactlyOnceWith(near);
            expect(controller.getState()).toBe("idle");
        });

        it("skips corpses the spell rejects", () => {
            const controller = controllerWithCorpses();
            addCorpse(controller, 10, 0, true);
            const plain = addCorpse(controller, 50, 0);
            const spell = makeSpell({ canTargetCorpse: (corpse) => !corpse.context.boss });

            controller.request(spell);

            expect(spell.castSpell).toHaveBeenCalledExactlyOnceWith(plain);
        });

        it("no corpse in range (or none at all): primes, casts nothing", () => {
            const controller = controllerWithCorpses();
            const spell = makeSpell();
            controller.request(spell);
            expect(controller.getState()).toBe("primed");

            const other = controllerWithCorpses();
            addCorpse(other, 500, 0);
            const spell2 = makeSpell();
            other.request(spell2);

            expect(spell.castSpell).not.toHaveBeenCalled();
            expect(spell2.castSpell).not.toHaveBeenCalled();
            expect(other.getState()).toBe("primed");
        });

        it("a primed tap near a corpse casts at it", () => {
            const controller = controllerWithCorpses();
            const spell = makeSpell({ castRange: 50 });
            controller.request(spell);
            const corpse = addCorpse(controller, 40, 0);

            expect(controller.onGroundTap({ x: 40 + CORPSE_PICK_RADIUS - 1, y: 0 })).toBe(true);

            expect(spell.castSpell).toHaveBeenCalledExactlyOnceWith(corpse);
        });

        it("a primed tap away from any corpse clears the prime without casting", () => {
            const controller = controllerWithCorpses();
            const spell = makeSpell();
            addCorpse(controller, 300, 0);
            controller.request(spell);

            expect(controller.onGroundTap({ x: 0, y: 0 })).toBe(true);

            expect(controller.getState()).toBe("idle");
            expect(spell.castSpell).not.toHaveBeenCalled();
            expect(spell.onPrimeCleared).toHaveBeenCalled();
        });

        it("a primed tap on a live enemy clears the prime", () => {
            const controller = controllerWithCorpses();
            const spell = makeSpell();
            controller.request(spell);

            controller.onEnemyTap({ x: 5, y: 5, alive: true });

            expect(controller.getState()).toBe("idle");
            expect(spell.castSpell).not.toHaveBeenCalled();
        });

        it("walks to an out-of-range tapped corpse, casting on arrival", () => {
            const controller = controllerWithCorpses();
            const spell = makeSpell({ castRange: 50 });
            controller.request(spell);
            const corpse = addCorpse(controller, 200, 0);

            controller.onGroundTap({ x: 200, y: 0 });
            expect(controller.getState()).toBe("approaching");
            controller.update();
            expect(controller.player.moveToWorldPoint).toHaveBeenCalledWith(corpse, 8);

            controller.player.x = 160;
            controller.update();
            expect(spell.castSpell).toHaveBeenCalledExactlyOnceWith(corpse);
        });

        it("drops the approach at no cost if the corpse decomposes or is consumed first", () => {
            const controller = controllerWithCorpses();
            const spell = makeSpell({ castRange: 50 });
            controller.request(spell);
            const corpse = addCorpse(controller, 200, 0);
            controller.onGroundTap({ x: 200, y: 0 });

            registryFor(controller).consume(corpse);
            controller.update();

            expect(controller.getState()).toBe("idle");
            expect(spell.castSpell).not.toHaveBeenCalled();
        });
    });
});

describe("player control states (#639)", () => {
    it("a stunned caster casts nothing", () => {
        const controller = makeController();
        Object.assign(controller.player, { isStunned: () => true, isRooted: () => false });
        const spell = makeSpell("self");
        controller.request(spell);
        expect(spell.castSpell).not.toHaveBeenCalled();
        expect(controller.getState()).toBe("idle");
    });

    it("a rooted caster casts everything but movement spells", () => {
        const controller = makeController();
        Object.assign(controller.player, { isStunned: () => false, isRooted: () => true });
        const dash = makeSpell("self", { movesCaster: true } as Partial<SpellStub>);
        const ward = makeSpell("self");
        controller.request(dash);
        controller.request(ward);
        expect(dash.castSpell).not.toHaveBeenCalled();
        expect(ward.castSpell).toHaveBeenCalledOnce();
    });
});
