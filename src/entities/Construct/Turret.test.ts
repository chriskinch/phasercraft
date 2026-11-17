import { describe, it, expect, vi } from "vitest";
import { Events, GameObjects, Scenes } from "phaser";
import type { Scene } from "phaser";
import Turret, { type TurretOptions } from "./Turret";
import Projectile from "@entities/Weapons/Projectile";

vi.mock("phaser", async (original) => {
    const phaser = await original<typeof import("phaser")>();
    // Entity seam: retain Phaser event/context semantics, replace only rendering.
    class Sprite extends phaser.Events.EventEmitter {
        active = true;
        constructor(
            public scene: Scene,
            public x: number,
            public y: number
        ) {
            super();
        }
        setDepth() {
            return this;
        }
        destroy() {
            if (!this.active) return;
            this.emit(phaser.GameObjects.Events.DESTROY);
            this.active = false;
        }
    }
    return { ...phaser, GameObjects: { ...phaser.GameObjects, Sprite } };
});
vi.mock("@entities/Weapons/Projectile", () => ({
    default: vi.fn(function () {
        return { once: vi.fn(), destroy: vi.fn() };
    }),
}));

function setup() {
    vi.mocked(Projectile).mockClear();
    const events = new Events.EventEmitter();
    const owner = new Events.EventEmitter();
    const fireTimer = { remove: vi.fn() };
    const lifespanTimer = { remove: vi.fn() };
    const addEvent = vi.fn(() => fireTimer);
    const delayedCall = vi.fn(() => lifespanTimer);
    const children = [
        { x: 80, y: 0, alive: true, active: true, state: "spawned" },
        { x: 30, y: 40, alive: true, active: true, state: "spawned" },
    ];
    const constructs = { scene: {} as object | undefined, add: vi.fn(), remove: vi.fn() };
    const options = {
        scene: { events, add: { existing: vi.fn() }, time: { addEvent, delayedCall } },
        x: 0,
        y: 0,
        owner,
        constructs,
        enemies: { getChildren: () => children },
        key: "test",
        lifespan: 5,
        cadence: 1000,
        range: 100,
        projectile: { key: "shard", speed: 300 },
        onImpact: vi.fn(),
        tags: ["relay"],
    } as unknown as TurretOptions;
    const turret = new Turret(options);
    const pulse = () => {
        const config = addEvent.mock.calls[0] as unknown as [
            { callback: () => void; callbackScope: Turret },
        ];
        config[0].callback.call(config[0].callbackScope);
    };
    const expire = () => {
        const args = delayedCall.mock.calls[0] as unknown as [number, () => void];
        args[1]();
    };
    return {
        turret,
        options,
        events,
        owner,
        constructs,
        children,
        fireTimer,
        lifespanTimer,
        addEvent,
        delayedCall,
        pulse,
        expire,
    };
}

describe("Turret", () => {
    it("cleans safely after Phaser has already destroyed its group", () => {
        const { turret, constructs, events, fireTimer } = setup();
        constructs.scene = undefined;
        constructs.remove.mockImplementation(() => {
            throw new Error("group destroyed");
        });
        expect(() => events.emit(Scenes.Events.SHUTDOWN)).not.toThrow();
        turret.cleanup();
        expect(constructs.remove).not.toHaveBeenCalled();
        expect(fireTimer.remove).toHaveBeenCalledOnce();
    });
    it("joins the allied construct group with generic tags and owner identity", () => {
        const { turret, constructs, options } = setup();
        expect(constructs.add).toHaveBeenCalledWith(turret);
        expect(turret.owner).toBe(options.owner);
        for (const tag of ["construct", "turret", "relay"]) expect(turret.hasTag(tag)).toBe(true);
        expect(turret.hasTag("minion")).toBe(false);
    });

    it("fires at the nearest enemy only on the configured repeating cadence", () => {
        const { pulse, children, addEvent, options } = setup();
        expect(Projectile).not.toHaveBeenCalled();
        expect(addEvent).toHaveBeenCalledWith(expect.objectContaining({ delay: 1000, loop: true }));
        pulse();
        expect(Projectile).toHaveBeenCalledWith(
            expect.objectContaining({ target: children[1], speed: 300 })
        );
        expect(options.onImpact).not.toHaveBeenCalled();
        const shot = vi.mocked(Projectile).mock.calls[0]![0];
        shot.onImpact(shot.target);
        expect(options.onImpact).toHaveBeenCalledWith(children[1]);
        children[0]!.x = 10;
        pulse();
        expect(vi.mocked(Projectile).mock.calls[1]![0].target).toBe(children[0]);
    });

    it("launches from the muzzle offset but measures range from the placement point", () => {
        const { turret, pulse, children } = setup();
        (turret as unknown as { options: TurretOptions }).options.muzzle = { x: 0, y: -84 };
        // 95px below the placement point: in range from the foot, out of range from the muzzle.
        children.splice(0, children.length, {
            x: 0,
            y: 95,
            alive: true,
            active: true,
            state: "spawned",
        });
        pulse();
        expect(Projectile).toHaveBeenCalledWith(
            expect.objectContaining({ x: 0, y: -84, target: children[0] })
        );
    });

    it.each(["dead", "spawning", "inactive", "outside"])("skips %s targets", (state) => {
        const { pulse, children } = setup();
        for (const enemy of children) {
            if (state === "dead") enemy.alive = false;
            if (state === "spawning") enemy.state = "spawning";
            if (state === "inactive") enemy.active = false;
            if (state === "outside") enemy.x = 101;
        }
        pulse();
        expect(Projectile).not.toHaveBeenCalled();
    });

    it.each(["expiry", "destroy", "shutdown", "owner"])(
        "cleans once on %s and prevents further fire or impacts",
        (path) => {
            const {
                turret,
                pulse,
                expire,
                events,
                owner,
                options,
                constructs,
                fireTimer,
                lifespanTimer,
                delayedCall,
            } = setup();
            pulse();
            const shot = vi.mocked(Projectile).mock.results[0]!.value as Projectile;
            const impact = vi.mocked(Projectile).mock.calls[0]![0];
            expect(delayedCall).toHaveBeenCalledWith(5000, expect.any(Function));
            if (path === "expiry") expire();
            if (path === "destroy") turret.destroy();
            if (path === "shutdown") events.emit(Scenes.Events.SHUTDOWN);
            if (path === "owner") owner.emit(GameObjects.Events.DESTROY);
            turret.cleanup();
            pulse();
            impact.onImpact(impact.target);
            expect(Projectile).toHaveBeenCalledTimes(1);
            expect(options.onImpact).not.toHaveBeenCalled();
            expect(fireTimer.remove).toHaveBeenCalledTimes(1);
            expect(lifespanTimer.remove).toHaveBeenCalledTimes(1);
            expect(shot.destroy).toHaveBeenCalledTimes(1);
            expect(constructs.remove).toHaveBeenCalledTimes(1);
            expect(events.listenerCount(Scenes.Events.SHUTDOWN)).toBe(0);
            expect(owner.listenerCount(GameObjects.Events.DESTROY)).toBe(0);
        }
    );

    it("does not hit an enemy that died during flight", () => {
        const { pulse, children, options } = setup();
        pulse();
        children[1]!.alive = false;
        const impact = vi.mocked(Projectile).mock.calls[0]![0];
        impact.onImpact(impact.target);
        expect(options.onImpact).not.toHaveBeenCalled();
    });
});
