import { afterEach, describe, expect, it, vi } from "vitest";
import { PLAYER_STRUCK } from "@entities/Player/events";
import { Events } from "phaser";
import type Enemy from "@entities/Enemy/Enemy";
import type { SignatureAbilityDef } from "@/types/game";
import { attachSignature } from "./signature";
import { claimTelegraph } from "./coordinator";

vi.mock("./telegraph", () => ({
    TelegraphView: class {
        draw = vi.fn();
        destroy = vi.fn();
    },
}));

const charge: SignatureAbilityDef = {
    kind: "signature",
    name: "Charge",
    shape: "line",
    size: 200,
    windup: 0.8,
    damage: 2.5,
    effect: { kind: "stun", seconds: 0.5 },
    cooldown: [6, 10],
};

// A fake scene with a hand-driven update event, and a plain-object enemy 100px
// west of the player, already after it.
function setup(def: SignatureAbilityDef = charge, blockedAt = 1) {
    const events = new Events.EventEmitter();
    let dodging = false;
    const player = {
        x: 100,
        y: 0,
        alive: true,
        banes: { applyControl: vi.fn(), releaseControl: vi.fn(), apply: vi.fn() },
        dash: { isDodging: () => dodging },
    };
    const tweens: { config: Record<string, unknown>; remove: ReturnType<typeof vi.fn> }[] = [];
    // Terrain: everything past `blockedAt` of any line is solid.
    const navigation = { firstHit: vi.fn(() => blockedAt) };
    const scene = {
        events,
        navigation,
        player,
        tweens: {
            add: vi.fn((config: Record<string, unknown>) => {
                const tween = { config, remove: vi.fn() };
                tweens.push(tween);
                return tween;
            }),
        },
    };
    const attack = vi.fn();
    events.on("enemy:attack", attack);
    const struck = vi.fn();
    events.on(PLAYER_STRUCK, struck);
    let stunned = false;
    const enemy = {
        scene,
        key: "boar",
        x: 0,
        y: 0,
        alive: true,
        state: "spawned",
        pack: null as string | null,
        foe: null,
        target: player,
        attack_radius: 40,
        stats: { damage: 60 },
        body: {
            x: -10,
            y: -10,
            width: 20,
            height: 20,
            setVelocity: vi.fn(),
            setAcceleration: vi.fn(),
            updateFromGameObject: vi.fn(),
        },
        isStunned: () => stunned,
        isDisplaced: () => false,
        distanceToTarget: () => Math.hypot(player.x - enemy.x, player.y - enemy.y),
        setPosition(x: number, y: number) {
            enemy.x = x;
            enemy.y = y;
        },
    };
    const handle = attachSignature(enemy as unknown as Enemy, def);
    let clock = 1000;
    const step = (ms: number, frame = 16) => {
        for (let t = 0; t < ms; t += frame) {
            clock += frame;
            events.emit("update", clock, frame);
        }
    };
    return {
        handle,
        scene,
        player,
        enemy,
        attack,
        struck,
        tweens,
        step,
        setDodging: (v: boolean) => (dodging = v),
        setStunned: (v: boolean) => (stunned = v),
    };
}

describe("signature move", () => {
    afterEach(() => vi.restoreAllMocks());

    it("winds up, fills, then hits a player in the zone for damage × auto with its effect", () => {
        // Halfway through the 6-10s cooldown range.
        vi.spyOn(Math, "random").mockReturnValue(0.5);
        const { handle, attack, player, step } = setup();
        handle.makeReady();
        step(16);
        expect(handle.phase()).toBe("windup");
        expect(handle.busy()).toBe(true);
        step(400);
        expect(handle.telegraph()!.fill).toBeGreaterThan(0.4);
        expect(handle.telegraph()!.fill).toBeLessThan(0.6);
        expect(attack).not.toHaveBeenCalled();
        step(420);
        expect(attack).toHaveBeenCalledWith(150, "melee", expect.anything());
        expect(player.banes.applyControl).toHaveBeenCalledWith("stun", expect.anything(), 500);
        expect(handle.phase()).toBe("cooldown");
        // Read up to two frames after the hit, so just under the 8s drawn.
        expect(handle.cooldownLeft()).toBeLessThanOrEqual(8);
        expect(handle.cooldownLeft()).toBeGreaterThan(7.9);
    });

    it("ends its stun on the loop clock, not the effect's own timer", () => {
        const { handle, player, step } = setup();
        handle.makeReady();
        step(16);
        step(820);
        expect(player.banes.releaseControl).not.toHaveBeenCalled();
        step(520);
        expect(player.banes.releaseControl).toHaveBeenCalledWith("stun", expect.anything());
    });

    it("a trigger mid-charge ends the run at its end point and starts again", () => {
        const { handle, enemy, step } = setup({ ...charge, charge: true });
        handle.makeReady();
        step(850);
        expect(handle.phase()).toBe("charging");
        expect(handle.trigger()).toBe(true);
        expect(enemy.x).toBeCloseTo(200);
        expect(handle.phase()).toBe("windup");
    });

    it("misses a player who left the zone during the windup", () => {
        const { handle, attack, player, step } = setup();
        handle.makeReady();
        step(16);
        player.y = -120;
        step(900);
        expect(attack).not.toHaveBeenCalled();
    });

    it("misses a player in their dash's dodge window", () => {
        const { handle, attack, step, setDodging } = setup();
        handle.makeReady();
        step(16);
        setDodging(true);
        step(900);
        expect(attack).not.toHaveBeenCalled();
    });

    it("a stun during the windup cancels it and starts the cooldown", () => {
        const { handle, attack, step, setStunned } = setup();
        handle.makeReady();
        step(16);
        setStunned(true);
        step(16);
        expect(handle.phase()).toBe("cooldown");
        expect(handle.telegraph()).toBeNull();
        setStunned(false);
        step(900);
        expect(attack).not.toHaveBeenCalled();
        expect(handle.cooldownLeft()).toBeGreaterThan(5);
    });

    it("a knockback interrupt cancels the windup", () => {
        const { handle, attack, step } = setup();
        handle.makeReady();
        step(16);
        handle.interrupt();
        step(900);
        expect(attack).not.toHaveBeenCalled();
        expect(handle.phase()).toBe("cooldown");
    });

    it("holds its move while the target is out of reach", () => {
        const { handle, player, step } = setup();
        player.x = 400;
        handle.makeReady();
        step(100);
        expect(handle.phase()).toBe("ready");
    });

    it("shares the 2-telegraph cap with its pack, not its target", () => {
        const { handle, scene, enemy, player, step } = setup();
        enemy.pack = "den";
        claimTelegraph(scene, "den", {});
        claimTelegraph(scene, "den", {});
        // The player's own group is empty, but the pack's is full.
        handle.makeReady();
        step(100);
        expect(handle.phase()).toBe("ready");
        expect(claimTelegraph(scene, player, {})).toBe(true);
        enemy.pack = "other";
        step(32);
        expect(handle.phase()).toBe("windup");
    });

    it("trigger starts it at once, off cooldown and out of reach", () => {
        const { handle, player } = setup();
        player.x = 400;
        expect(handle.cooldownLeft()).toBeGreaterThan(0);
        expect(handle.trigger()).toBe(true);
        expect(handle.phase()).toBe("windup");
    });

    it("a charge runs the line to its end after the hit", () => {
        const { handle, tweens, step } = setup({ ...charge, charge: true });
        handle.makeReady();
        step(850);
        expect(handle.phase()).toBe("charging");
        expect(handle.busy()).toBe(true);
        expect(tweens[0]!.config.x).toBeCloseTo(200);
        (tweens[0]!.config.onComplete as () => void)();
        expect(handle.phase()).toBe("cooldown");
    });

    it("a blink lands behind the target before winding up", () => {
        const { handle, enemy, step } = setup({
            ...charge,
            shape: "circle",
            size: 60,
            at: "target",
            blink: true,
            reach: 200,
        });
        handle.makeReady();
        step(16);
        expect(enemy.x).toBeCloseTo(140);
    });

    it("cleanup is idempotent and stops it", () => {
        const { handle, attack, step } = setup();
        handle.makeReady();
        step(16);
        handle.cleanup();
        handle.cleanup();
        step(900);
        expect(attack).not.toHaveBeenCalled();
        expect(handle.busy()).toBe(false);
    });

    describe("connecting (#1223)", () => {
        const body = { ...charge, charge: true };

        it("a move that connects plays the hit feedback; one that misses doesn't (#1226)", () => {
            const hit = setup(body);
            hit.handle.makeReady();
            hit.step(850);
            expect(hit.struck).toHaveBeenCalledTimes(1);
            const miss = setup(body, 0.2);
            miss.handle.makeReady();
            miss.step(850);
            expect(miss.struck).not.toHaveBeenCalled();
        });

        it("a body move hits a player on its run, as the charge starts", () => {
            const { handle, attack, tweens, step } = setup(body);
            handle.makeReady();
            step(850);
            expect(attack).toHaveBeenCalledTimes(1);
            (tweens[0]!.config.onComplete as () => void)();
            expect(attack).toHaveBeenCalledTimes(1);
            expect(handle.phase()).toBe("cooldown");
        });

        it("a body move misses a player beside its run", () => {
            const { handle, attack, step, player } = setup(body);
            handle.makeReady();
            step(400);
            player.y = 60;
            step(450);
            expect(attack).not.toHaveBeenCalled();
        });

        it("a charge stopped by an obstacle short of the player does nothing", () => {
            const { handle, attack, tweens, step, player } = setup(body, 0.2);
            handle.makeReady();
            step(850);
            expect(tweens[0]!.config.x).toBeCloseTo(40);
            (tweens[0]!.config.onComplete as () => void)();
            expect(attack).not.toHaveBeenCalled();
            expect(player.banes.applyControl).not.toHaveBeenCalled();
        });

        it("a weapon move hits a player in reach with nothing between", () => {
            const { handle, attack, step } = setup({ ...charge, connects: "weapon" });
            handle.makeReady();
            step(850);
            expect(attack).toHaveBeenCalledTimes(1);
        });

        it("a wall between stops a weapon move", () => {
            const { handle, attack, step } = setup({ ...charge, connects: "weapon" }, 0.5);
            handle.makeReady();
            step(850);
            expect(attack).not.toHaveBeenCalled();
        });

        it("a projectile flies down its line and hits the player it meets", () => {
            const { handle, attack, step } = setup({ ...charge, connects: "projectile" });
            handle.makeReady();
            step(850);
            expect(attack).not.toHaveBeenCalled();
            step(300);
            expect(attack).toHaveBeenCalledTimes(1);
        });

        it("an obstacle on its line stops a projectile", () => {
            const { handle, attack, step } = setup({ ...charge, connects: "projectile" }, 0.3);
            handle.makeReady();
            step(1200);
            expect(attack).not.toHaveBeenCalled();
        });

        it("a projectile misses a player who stepped off its line", () => {
            const { handle, attack, step, player } = setup({ ...charge, connects: "projectile" });
            handle.makeReady();
            step(850);
            player.y = 80;
            step(400);
            expect(attack).not.toHaveBeenCalled();
        });

        it("a lob lands over an obstacle and hits a player in its zone", () => {
            const lob: SignatureAbilityDef = {
                ...charge,
                shape: "circle",
                size: 60,
                at: "target",
                reach: 200,
                connects: "lob",
            };
            const { handle, attack, step } = setup(lob, 0.2);
            handle.makeReady();
            step(850);
            expect(attack).not.toHaveBeenCalled();
            step(500);
            expect(attack).toHaveBeenCalledTimes(1);
        });

        it("an area move hits through obstacles", () => {
            const { handle, attack, step } = setup(charge, 0.2);
            handle.makeReady();
            step(850);
            expect(attack).toHaveBeenCalledTimes(1);
        });
    });
});
