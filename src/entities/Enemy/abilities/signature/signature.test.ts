import { describe, expect, it, vi } from "vitest";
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
function setup(def: SignatureAbilityDef = charge) {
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
    const scene = {
        events,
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
        body: { setVelocity: vi.fn(), setAcceleration: vi.fn(), updateFromGameObject: vi.fn() },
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
        tweens,
        step,
        setDodging: (v: boolean) => (dodging = v),
        setStunned: (v: boolean) => (stunned = v),
    };
}

describe("signature move", () => {
    it("winds up, fills, then hits a player in the zone for damage × auto with its effect", () => {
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
        expect(handle.cooldownLeft()).toBeGreaterThanOrEqual(6);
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
});
