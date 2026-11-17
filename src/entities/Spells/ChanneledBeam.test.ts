import { describe, expect, it, vi } from "vitest";
import { Events, GameObjects, Scenes } from "phaser";
import ChanneledBeam, { type ChanneledBeamOptions } from "./ChanneledBeam";
import CastingController, { type CastableSpell } from "./CastingController";

function fixture() {
    const events = new Events.EventEmitter();
    const owner = new Events.EventEmitter();
    const rectangles = Array.from({ length: 2 }, () => ({
        setOrigin: vi.fn().mockReturnThis(),
        setDepth: vi.fn().mockReturnThis(),
        setPosition: vi.fn().mockReturnThis(),
        setRotation: vi.fn().mockReturnThis(),
        setDisplaySize: vi.fn().mockReturnThis(),
        destroy: vi.fn(),
    }));
    let rectangleIndex = 0;
    const timers: { callback: () => void; remove: ReturnType<typeof vi.fn>; delay: number }[] = [];
    const addTimer = (delay: number, callback: () => void, scope: unknown) => {
        const timer = { delay, callback: () => callback.call(scope), remove: vi.fn() };
        timers.push(timer);
        return timer;
    };
    const targets = [
        { alive: true, body: { x: 40, y: -5, width: 10, height: 10 } },
        { alive: true, body: { x: 40, y: 20, width: 10, height: 10 } },
        { alive: false, body: { x: 40, y: -5, width: 10, height: 10 } },
        { alive: true, body: null },
        { alive: true, body: { x: 101, y: -5, width: 10, height: 10 } },
        { alive: true, body: { x: 80, y: -5, width: 10, height: 10 } },
    ];
    const centre = { x: 0, y: 0 };
    const aim = { x: 10, y: 0 };
    const caster = {
        centre: () => centre,
        idle: vi.fn(),
        body: { maxVelocity: { x: 123, y: 456 }, setMaxVelocity: vi.fn() },
    };
    const onTouch = vi.fn();
    const onEnd = vi.fn();
    const options = {
        scene: {
            events,
            add: { rectangle: vi.fn(() => rectangles[rectangleIndex++ % rectangles.length]) },
            time: {
                addEvent: (config: {
                    delay: number;
                    callback: () => void;
                    callbackScope: unknown;
                }) => addTimer(config.delay, config.callback, config.callbackScope),
                delayedCall: (
                    delay: number,
                    callback: () => void,
                    _args: unknown[],
                    scope: unknown
                ) => addTimer(delay, callback, scope),
            },
        },
        owner,
        caster,
        aim: () => aim,
        targets: () => targets,
        maxLength: 100,
        duration: 3,
        interval: 0.5,
        visual: { width: 6, color: 0xff8800, coreColor: 0xffffff, depth: 100 },
        onTouch,
        onEnd,
    } as unknown as ChanneledBeamOptions<(typeof targets)[number]>;
    const beam = new ChanneledBeam(options);
    return {
        beam,
        events,
        owner,
        timers,
        rectangles,
        targets,
        caster,
        centre,
        aim,
        onTouch,
        onEnd,
        options,
    };
}

describe("channeled beam", () => {
    it("roots the caster and ticks every intersecting live body, following changing aim", () => {
        const f = fixture();
        expect(f.caster.body.setMaxVelocity).toHaveBeenCalledWith(0, 0);
        expect(f.caster.idle).toHaveBeenCalledOnce();
        expect(f.timers.map((t) => t.delay)).toEqual([500, 3000]);
        expect(f.onTouch).not.toHaveBeenCalled();
        f.timers[0]!.callback();
        expect(f.onTouch.mock.calls.map(([target]) => target)).toEqual([
            f.targets[0],
            f.targets[5],
        ]);
        f.onTouch.mockClear();
        f.aim.x = 0;
        f.aim.y = 10;
        f.events.emit(Scenes.Events.UPDATE);
        expect(f.rectangles[0]!.setRotation).toHaveBeenLastCalledWith(Math.PI / 2);
        expect(f.rectangles[0]!.setDisplaySize).toHaveBeenLastCalledWith(100, 6);
        f.timers[0]!.callback();
        expect(f.onTouch).not.toHaveBeenCalled();
        f.centre.x = 45;
        f.centre.y = 25;
        f.aim.x = 100;
        f.aim.y = 25;
        f.events.emit(Scenes.Events.UPDATE);
        expect(f.rectangles[0]!.setPosition).toHaveBeenLastCalledWith(45, 25);
        f.timers[0]!.callback();
        expect(f.onTouch).toHaveBeenCalledExactlyOnceWith(f.targets[1]);
    });

    it.each(["interrupt", "complete", "shutdown", "destroy", "cleanup"])(
        "releases visuals, timers, root and listeners on %s, idempotently",
        (path) => {
            const f = fixture();
            if (path === "interrupt") f.beam.interrupt();
            if (path === "complete") f.timers[1]!.callback();
            if (path === "shutdown") f.events.emit(Scenes.Events.SHUTDOWN);
            if (path === "destroy") f.owner.emit(GameObjects.Events.DESTROY);
            f.beam.cleanup();
            f.beam.cleanup();
            f.beam.interrupt();
            f.timers.forEach((t) => {
                expect(t.remove).toHaveBeenCalledOnce();
                t.callback(); // even an already queued callback is inert
            });
            f.rectangles.forEach((r) => expect(r.destroy).toHaveBeenCalledOnce());
            expect(f.events.listenerCount(Scenes.Events.UPDATE)).toBe(0);
            expect(f.events.listenerCount(Scenes.Events.SHUTDOWN)).toBe(0);
            expect(f.owner.listenerCount(GameObjects.Events.DESTROY)).toBe(0);
            expect(f.caster.body.setMaxVelocity).toHaveBeenLastCalledWith(123, 456);
            expect(f.caster.body.setMaxVelocity).toHaveBeenCalledTimes(2);
            expect(f.onTouch).not.toHaveBeenCalled();
            if (path === "interrupt" || path === "complete") {
                expect(f.onEnd).toHaveBeenCalledExactlyOnceWith(
                    path === "interrupt" ? "interrupted" : "complete"
                );
            } else expect(f.onEnd).not.toHaveBeenCalled();
        }
    );

    it("stops touching remaining enemies if a payload interrupts the channel", () => {
        const f = fixture();
        f.onTouch.mockImplementation(() => f.beam.interrupt());
        f.timers[0]!.callback();
        expect(f.onTouch).toHaveBeenCalledOnce();
    });

    it.each(["move", "hit", "new-cast", "ranged-hit"])(
        "uses the existing CastingController interruption policy: %s",
        (reason) => {
            const f = fixture();
            f.beam.cleanup();
            const controller = Object.create(CastingController.prototype) as CastingController;
            Object.assign(controller, {
                scene: f.options.scene,
                player: Object.assign(f.caster, { x: 0, y: 0, alive: true }),
                primed: null,
                pending: null,
                casting: null,
            });
            let beam: ChanneledBeam<(typeof f.targets)[number]> | undefined;
            const spell: CastableSpell = {
                name: "beam-probe",
                targetKind: "self",
                channelDuration: f.options.duration,
                checkReady: () => true,
                castSpell: () => {
                    beam = new ChanneledBeam(f.options);
                },
                interruptChannel: () => beam?.interrupt(),
            };
            controller.request(spell);
            expect(controller.isCasting()).toBe(true);
            if (reason === "move") controller.interruptForMove();
            if (reason === "hit") controller.onHit(undefined, "melee");
            if (reason === "ranged-hit") controller.onHit(undefined, "ranged");
            if (reason === "new-cast")
                controller.request({ ...spell, channelDuration: 0, castSpell: vi.fn() });
            expect(controller.isCasting()).toBe(reason === "ranged-hit");
            if (reason === "ranged-hit") {
                expect(f.onEnd).not.toHaveBeenCalled();
                controller.interruptForMove();
            }
            expect(f.onEnd).toHaveBeenCalledExactlyOnceWith("interrupted");
            expect(f.caster.body.setMaxVelocity).toHaveBeenLastCalledWith(123, 456);
            controller.cleanup();
        }
    );
});
