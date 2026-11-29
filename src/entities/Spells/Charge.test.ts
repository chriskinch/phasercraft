import { describe, it, expect, vi } from "vitest";
import Charge, { CHARGE_MIN_RANGE } from "./Charge";
import Spell from "./Spell";
import NavigationMap from "@helpers/pathfinding";
import MovementPath from "@entities/MovementPath";
import type { Rect } from "@helpers/walkability";
import type { GameSceneLike } from "@/types/scene";
import type { DeathContext } from "@entities/Enemy/death";

vi.mock("@store", () => ({
    default: { getState: () => ({ game: { stats: { attack_power: 0 } } }) },
}));

interface TweenConfig {
    duration: number;
    onUpdate: (tween: { getValue(): number }) => void;
    onComplete: (tween: { getValue(): number }) => void;
}

function setup(enemyX = 200, obstacles?: Rect[]) {
    let config: TweenConfig | undefined;
    let progress = 0;
    const tween = { remove: vi.fn(), getValue: () => progress };
    const enemy = {
        alive: true,
        x: enemyX,
        y: 0,
        hit: vi.fn(),
        effects: { apply: vi.fn() },
    };
    const player = {
        x: 0,
        y: 0,
        dashing: false,
        destination: { x: null, y: null },
        body: {
            x: -5,
            y: -10,
            width: 10,
            height: 10,
            setVelocity: vi.fn(),
            updateFromGameObject: vi.fn(),
        },
        goToRange: vi.fn(),
        resource: { adjustValue: vi.fn() },
        walk: vi.fn(),
        idle: vi.fn(),
        setPosition: vi.fn(function (this: { x: number; y: number }, x: number, y: number) {
            this.x = x;
            this.y = y;
        }),
    };
    const spell = Object.create(Charge.prototype) as Charge;
    Object.assign(spell, {
        type: "physical",
        pierced: new Set(),
        spellType: "Charge",
        duration: 1,
        player,
        scene: {
            selected: enemy,
            navigation: obstacles
                ? new NavigationMap({ x: -100, y: -100, width: 1000, height: 1000 }, obstacles)
                : undefined,
            events: { emit: vi.fn(), off: vi.fn() },
            time: { now: 0 },
            tweens: {
                addCounter: vi.fn((cfg: TweenConfig) => {
                    config = cfg;
                    return tween;
                }),
            },
        },
    });
    vi.spyOn(spell, "setValue").mockReturnValue({ amount: 30, crit: false });
    // Equipped augments, read live like the real hook.
    const equipped = new Set<string>();
    vi.spyOn(spell, "hasAugment").mockImplementation((id) => equipped.has(id));
    vi.spyOn(spell, "augmentParams").mockImplementation(((id: string) =>
        equipped.has(id) ? { killWindowSec: 2 } : null) as never);
    const resetCooldown = vi.spyOn(spell, "resetCooldown").mockImplementation(() => {});
    return {
        equipped,
        resetCooldown,
        clock: (ms: number) =>
            ((spell.scene as unknown as { time: { now: number } }).time.now = ms),
        spell,
        enemy,
        player,
        tween,
        step: (t: number) => {
            progress = t;
            config!.onUpdate(tween);
        },
        complete: () => config!.onComplete(tween),
        duration: () => config!.duration,
    };
}

describe("Charge", () => {
    it("only auto-selects targets with a clear swept terrain path", () => {
        const { spell, enemy } = setup(200, [{ x: 90, y: -20, width: 1, height: 40 }]);
        expect(spell.canAutoSelect(enemy)).toBe(false);
        expect(spell.canAutoSelect({ x: 0, y: 200 })).toBe(true);
    });

    it("checks the full offset body, not just the line between origins", () => {
        const { spell, enemy } = setup(200, [{ x: 90, y: -8, width: 1, height: 2 }]);
        expect(spell.canAutoSelect(enemy)).toBe(false);
    });

    it("clips a long dash step before thin terrain and resumes chasing the selected enemy", () => {
        const { spell, enemy, player, step, complete } = setup(200, [
            { x: 90, y: -20, width: 1, height: 40 },
        ]);
        spell.effect(enemy as never);
        step(1);
        expect(player.x).toBeCloseTo(84.499, 3);
        expect(player.dashing).toBe(false);
        expect((spell.scene as GameSceneLike).selected).toBe(enemy);
        expect(player.goToRange).toHaveBeenCalledOnce();
        const stoppedX = player.x;
        step(1);
        complete();
        expect(player.x).toBe(stoppedX);
        expect(enemy.hit).not.toHaveBeenCalled();
        expect(enemy.effects.apply).not.toHaveBeenCalled();
    });

    it("stops if a moving target redirects the dash through terrain", () => {
        const { spell, enemy, player, step } = setup(200, [
            { x: 90, y: 30, width: 10, height: 60 },
        ]);
        expect(spell.canAutoSelect(enemy)).toBe(true);
        spell.effect(enemy as never);
        step(0.2);
        enemy.y = 150;
        step(1);
        expect(player.dashing).toBe(false);
        expect(player.goToRange).toHaveBeenCalledOnce();
        expect(enemy.hit).not.toHaveBeenCalled();
    });

    it("replans a cached movement path from the clipped physics position", () => {
        const { spell, enemy, player, step } = setup(200, [
            { x: 90, y: -20, width: 1, height: 40 },
        ]);
        Object.assign(player, { scene: spell.scene });
        Object.defineProperty(player.body, "position", {
            get: () => ({ x: player.body.x, y: player.body.y }),
        });
        player.body.updateFromGameObject.mockImplementation(() => {
            player.body.x = player.x - 5;
            player.body.y = player.y - 10;
        });
        const movement = new MovementPath(player as never);
        movement.request({ x: 0, y: 20 });
        movement.cancel();
        const navigation = (spell.scene as GameSceneLike).navigation!;
        const findPath = vi.spyOn(navigation, "findPath");
        player.goToRange.mockImplementation(() => movement.request(enemy));
        spell.effect(enemy as never);
        step(1);
        expect(findPath).toHaveBeenCalledWith({ x: player.x, y: player.y }, enemy, {
            x: -5,
            y: -10,
            width: 10,
            height: 10,
        });
        expect(movement.points.length).toBeGreaterThan(1);
        expect(movement.points.at(-1)).toMatchObject({ x: enemy.x, y: enemy.y });
    });

    it("charges resource once and never refunds a terrain-interrupted cast", () => {
        const { spell, enemy, player, step, complete } = setup(200, [
            { x: 90, y: -20, width: 1, height: 40 },
        ]);
        Object.defineProperty(spell, "typedCost", { value: 10 });
        Object.assign(spell, { startCooldown: vi.fn() });
        spell.castSpell(enemy as never);
        step(1);
        complete();
        expect(player.resource.adjustValue).toHaveBeenCalledExactlyOnceWith(-10);
    });

    it("keeps the existing dash and impact behavior with enemies along a clear route", () => {
        const { spell, enemy, player, step, complete } = setup(200, []);
        Object.assign(spell.scene, { enemies: { getChildren: () => [{ x: 90, y: 0 }, enemy] } });
        expect(spell.canAutoSelect(enemy)).toBe(true);
        spell.effect(enemy as never);
        step(1);
        expect(player.x).toBe(170);
        complete();
        expect(enemy.hit).toHaveBeenCalledOnce();
        expect(player.goToRange).not.toHaveBeenCalled();
    });

    it("dashes toward the target and stops short of it", () => {
        const { spell, enemy, player, step, duration } = setup(300);
        spell.effect(enemy as never);
        expect(player.dashing).toBe(true);
        expect(duration()).toBe(500);
        step(1);
        expect(player.x).toBe(270);
    });

    it("on arrival hits, stuns and releases the dash", () => {
        const { spell, enemy, player, tween, complete } = setup();
        spell.effect(enemy as never);
        complete();
        expect(enemy.hit).toHaveBeenCalledWith({
            power: 30,
            type: "physical",
            crit: false,
            source: { kind: "spell", id: "Charge" },
        });
        expect(enemy.effects.apply).toHaveBeenCalledWith({
            id: "charge",
            source: spell,
            durationMs: spell.duration * 1000,
        });
        expect(tween.remove).toHaveBeenCalled();
        expect(spell.dashTween).toBeUndefined();
        expect(player.dashing).toBe(false);
        expect(player.idle).toHaveBeenCalled();
    });

    it("aborts with no hit or stun when the target dies mid-dash", () => {
        const { spell, enemy, player, tween, step, complete } = setup();
        spell.effect(enemy as never);
        enemy.alive = false;
        step(0.5);
        expect(tween.remove).toHaveBeenCalled();
        expect(player.dashing).toBe(false);
        complete();
        expect(enemy.hit).not.toHaveBeenCalled();
        expect(enemy.effects.apply).not.toHaveBeenCalled();
    });

    it("cleanup releases the dash and is idempotent", () => {
        const { spell, enemy, player, tween } = setup();
        const base = vi.spyOn(Spell.prototype, "cleanup").mockImplementation(() => {});
        spell.effect(enemy as never);
        spell.cleanup();
        spell.cleanup();
        expect(tween.remove).toHaveBeenCalledTimes(1);
        expect(player.dashing).toBe(false);
        expect(player.idle).toHaveBeenCalledTimes(1);
        base.mockRestore();
    });

    it("refuses (no cost/cast) inside melee range or on a dead target", () => {
        const base = vi.spyOn(Spell.prototype, "castSpell").mockImplementation(() => {});
        const near = setup(CHARGE_MIN_RANGE - 1);
        near.spell.castSpell(near.enemy as never);
        const dead = setup();
        dead.enemy.alive = false;
        dead.spell.castSpell(dead.enemy as never);
        expect(base).not.toHaveBeenCalled();
        const far = setup();
        far.spell.castSpell(far.enemy as never);
        expect(base).toHaveBeenCalledTimes(1);
        base.mockRestore();
    });

    describe("Unstoppable", () => {
        const mkEnemy = (x: number, y = 0) => ({
            alive: true,
            x,
            y,
            hit: vi.fn(),
            effects: { apply: vi.fn() },
        });
        const withPack = (xs: number[], target = 300) => {
            const ctx = setup(target);
            ctx.equipped.add("unstoppable");
            vi.spyOn(ctx.spell, "augmentParams").mockImplementation(((id: string) =>
                id === "unstoppable" && ctx.equipped.has(id)
                    ? { hitRadiusPx: 28, overshootPx: 80 }
                    : null) as never);
            const pack = xs.map((x) => mkEnemy(x));
            Object.assign(ctx.spell.scene, {
                enemies: { getChildren: () => [...pack, ctx.enemy] },
            });
            return { ...ctx, pack };
        };

        it("continues past the first enemy and each enemy on the path is hit and stunned once", () => {
            const { spell, enemy, pack, step, complete, player } = withPack([100, 200]);
            spell.effect(enemy as never);
            step(0.25);
            step(0.5);
            step(0.75);
            step(1);
            complete();
            expect(player.x).toBeCloseTo(380, 3);
            for (const e of [...pack, enemy]) {
                expect(e.hit).toHaveBeenCalledOnce();
                expect(e.effects.apply).toHaveBeenCalledOnce();
                expect(e.effects.apply).toHaveBeenCalledWith({
                    id: "charge",
                    source: spell,
                    durationMs: spell.duration * 1000,
                });
            }
            expect(player.dashing).toBe(false);
        });

        it("a long step still hits enemies it would tunnel through", () => {
            const { spell, enemy, pack, step } = withPack([100, 200]);
            spell.effect(enemy as never);
            step(1);
            expect(pack[0]!.hit).toHaveBeenCalledOnce();
            expect(pack[1]!.hit).toHaveBeenCalledOnce();
        });

        it("skips enemies off the path and does not stop when the target dies", () => {
            const { spell, enemy, step } = withPack([100]);
            const off = mkEnemy(150, 90);
            Object.assign(spell.scene, {
                enemies: { getChildren: () => [off, enemy] },
            });
            spell.effect(enemy as never);
            enemy.alive = false;
            step(1);
            expect(off.hit).not.toHaveBeenCalled();
            expect(enemy.hit).not.toHaveBeenCalled();
        });

        it("survives a hit that removes enemies from the group (snapshot)", () => {
            const { spell, enemy, pack, step } = withPack([100, 200]);
            const list = [...pack, enemy];
            Object.assign(spell.scene, { enemies: { getChildren: () => list } });
            pack[0]!.hit.mockImplementation(() => list.splice(0, 1));
            spell.effect(enemy as never);
            step(1);
            expect(pack[1]!.hit).toHaveBeenCalledOnce();
            expect(enemy.hit).toHaveBeenCalledOnce();
        });

        it("applies stun through effects.apply so boss resistance still scales it", () => {
            const { spell, enemy, pack, step } = withPack([100]);
            spell.effect(enemy as never);
            step(1);
            // The duration passed is the base; Effects.apply owns the boss multiplier.
            expect(pack[0]!.effects.apply).toHaveBeenCalledWith(
                expect.objectContaining({ id: "charge", durationMs: spell.duration * 1000 })
            );
        });

        it("stops at terrain without a second hit", () => {
            const ctx = setup(300, [{ x: 150, y: -20, width: 1, height: 40 }]);
            ctx.equipped.add("unstoppable");
            vi.spyOn(ctx.spell, "augmentParams").mockReturnValue({
                hitRadiusPx: 28,
                overshootPx: 80,
            } as never);
            const far = mkEnemy(250);
            Object.assign(ctx.spell.scene, { enemies: { getChildren: () => [far, ctx.enemy] } });
            ctx.spell.effect(ctx.enemy as never);
            ctx.step(1);
            expect(ctx.player.x).toBeLessThan(150);
            expect(far.hit).not.toHaveBeenCalled();
            expect(ctx.player.dashing).toBe(false);
        });

        it("no change when inactive: stops short and hits only the target", () => {
            const { spell, enemy, step, complete, player, pack } = withPack([100]);
            (spell.hasAugment as unknown as { mockReturnValue(v: boolean): void }).mockReturnValue(
                false
            );
            vi.spyOn(spell, "augmentParams").mockReturnValue(null as never);
            spell.effect(enemy as never);
            step(1);
            expect(player.x).toBe(270);
            complete();
            expect(enemy.hit).toHaveBeenCalledOnce();
            expect(pack[0]!.hit).not.toHaveBeenCalled();
        });

        it("stacks with Momentum", () => {
            const { spell, enemy, equipped, resetCooldown, step } = withPack([100]);
            equipped.add("momentum");
            vi.spyOn(spell, "augmentParams").mockImplementation(((id: string) =>
                id === "unstoppable"
                    ? { hitRadiusPx: 28, overshootPx: 80 }
                    : { killWindowSec: 2 }) as never);
            spell.effect(enemy as never);
            step(1);
            spell.onEnemyKilled({ killer: "player" } as DeathContext);
            expect(resetCooldown).toHaveBeenCalledOnce();
        });
    });

    describe("Momentum", () => {
        const kill = (killer: "player" | "minion" | "enemy" = "player") =>
            ({ killer }) as DeathContext;

        it("a kill within 2 s of a charge resets its cooldown", () => {
            const { spell, enemy, equipped, resetCooldown, clock } = setup();
            equipped.add("momentum");
            clock(1000);
            spell.effect(enemy as never);
            clock(3000);
            spell.onEnemyKilled(kill());
            expect(resetCooldown).toHaveBeenCalledOnce();
        });

        it("a kill after 2 s does not", () => {
            const { spell, enemy, equipped, resetCooldown, clock } = setup();
            equipped.add("momentum");
            spell.effect(enemy as never);
            clock(2001);
            spell.onEnemyKilled(kill());
            expect(resetCooldown).not.toHaveBeenCalled();
        });

        it("ignores minion kills", () => {
            const { spell, enemy, equipped, resetCooldown } = setup();
            equipped.add("momentum");
            spell.effect(enemy as never);
            spell.onEnemyKilled(kill("minion"));
            expect(resetCooldown).not.toHaveBeenCalled();
        });

        it("does nothing when Momentum is not equipped", () => {
            const { spell, enemy, resetCooldown } = setup();
            spell.effect(enemy as never);
            spell.onEnemyKilled(kill());
            expect(resetCooldown).not.toHaveBeenCalled();
        });

        it("does nothing if Momentum is swapped out after the charge", () => {
            const { spell, enemy, equipped, resetCooldown } = setup();
            equipped.add("momentum");
            spell.effect(enemy as never);
            equipped.delete("momentum");
            spell.onEnemyKilled(kill());
            expect(resetCooldown).not.toHaveBeenCalled();
        });

        it("stacks with Unstoppable", () => {
            const { spell, enemy, equipped, resetCooldown } = setup();
            equipped.add("momentum").add("unstoppable");
            spell.effect(enemy as never);
            spell.onEnemyKilled(kill());
            expect(resetCooldown).toHaveBeenCalledOnce();
        });

        it("cleanup releases the kill listener", () => {
            const { spell, player } = setup();
            Object.assign(player.resource, { off: vi.fn() });
            Object.assign(spell, { button: { cleanup: vi.fn() } });
            const off = vi.fn();
            (spell.scene.events as unknown as { off: unknown }).off = off;
            spell.cleanup();
            expect(off).toHaveBeenCalledWith("enemy:killed", spell.onEnemyKilled, spell);
        });
    });
});
