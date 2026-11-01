import { GameObjects, Scenes, type Events, type Scene, type Time } from "phaser";
import { beamIntersectsBody, beamSegment, type BeamPoint, type BeamSegment } from "./beamGeometry";

export interface BeamTarget {
    alive: boolean;
    body?: { x: number; y: number; width: number; height: number } | null;
}

interface BeamCaster {
    centre(): BeamPoint;
    idle(): void;
    body: {
        maxVelocity: BeamPoint;
        setMaxVelocity(x: number, y: number): unknown;
    };
}

export interface ChanneledBeamOptions<T extends BeamTarget> {
    scene: Pick<Scene, "add" | "events" | "time">;
    owner: Pick<Events.EventEmitter, "once" | "off">;
    caster: BeamCaster;
    aim(): BeamPoint;
    targets(): readonly T[];
    maxLength: number;
    /** Seconds, matching Spell.channelDuration; ticks occur after each full interval. */
    duration: number;
    interval: number;
    visual: { width: number; color: number; coreColor: number; depth: number };
    onTouch(target: T): void;
    onEnd(reason: "complete" | "interrupted"): void;
}

/**
 * Shared line-channel effect (#708). The owning Spell supplies payload and
 * cooldown policy. Set its channelDuration and delegate interruptChannel() to
 * interrupt(); CastingController retains targeting and move/hit/new-cast rules.
 * cleanup() also runs on owner destroy and scene shutdown, without firing onEnd.
 */
export default class ChanneledBeam<T extends BeamTarget> {
    private outer?: GameObjects.Rectangle;
    private core?: GameObjects.Rectangle;
    private tickTimer?: Time.TimerEvent;
    private endTimer?: Time.TimerEvent;
    private active = true;
    private readonly previousVelocity: BeamPoint;
    private readonly rootedBody: BeamCaster["body"];

    constructor(private readonly options: ChanneledBeamOptions<T>) {
        if (!(options.duration > 0) || !(options.interval > 0) || !(options.maxLength > 0)) {
            throw new RangeError("Beam duration, interval and maxLength must be positive");
        }
        const { scene, owner, caster, visual } = options;
        this.rootedBody = caster.body;
        this.previousVelocity = { ...caster.body.maxVelocity };
        caster.idle();
        caster.body.setMaxVelocity(0, 0);
        this.outer = scene.add
            .rectangle(0, 0, 1, visual.width, visual.color)
            .setOrigin(0, 0.5)
            .setDepth(visual.depth);
        this.core = scene.add
            .rectangle(0, 0, 1, visual.width / 3, visual.coreColor)
            .setOrigin(0, 0.5)
            .setDepth(visual.depth + 1);
        scene.events.on(Scenes.Events.UPDATE, this.update, this);
        scene.events.once(Scenes.Events.SHUTDOWN, this.cleanup, this);
        owner.once(GameObjects.Events.DESTROY, this.cleanup, this);
        this.update();
        this.tickTimer = scene.time.addEvent({
            delay: options.interval * 1000,
            loop: true,
            callback: this.tick,
            callbackScope: this,
        });
        this.endTimer = scene.time.delayedCall(options.duration * 1000, this.complete, [], this);
    }

    private segment(): BeamSegment {
        return beamSegment(
            this.options.caster.centre(),
            this.options.aim(),
            this.options.maxLength
        );
    }

    private update(): void {
        if (!this.active) return;
        const { start, end } = this.segment();
        const length = Math.hypot(end.x - start.x, end.y - start.y);
        const rotation = Math.atan2(end.y - start.y, end.x - start.x);
        for (const rectangle of [this.outer, this.core]) {
            rectangle
                ?.setPosition(start.x, start.y)
                .setRotation(rotation)
                .setDisplaySize(
                    length,
                    rectangle === this.outer
                        ? this.options.visual.width
                        : this.options.visual.width / 3
                );
        }
    }

    private tick(): void {
        if (!this.active) return;
        const segment = this.segment();
        for (const target of this.options.targets()) {
            if (!this.active) break;
            if (target.alive && target.body && beamIntersectsBody(segment, target.body)) {
                this.options.onTouch(target);
            }
        }
    }

    private complete(): void {
        if (!this.active) return;
        this.cleanup();
        this.options.onEnd("complete");
    }

    interrupt(): void {
        if (!this.active) return;
        this.cleanup();
        this.options.onEnd("interrupted");
    }

    cleanup(): void {
        if (!this.active) return;
        this.active = false;
        const { scene, owner, caster } = this.options;
        scene.events.off(Scenes.Events.UPDATE, this.update, this);
        scene.events.off(Scenes.Events.SHUTDOWN, this.cleanup, this);
        owner.off(GameObjects.Events.DESTROY, this.cleanup, this);
        this.tickTimer?.remove(false);
        this.endTimer?.remove(false);
        this.tickTimer = undefined;
        this.endTimer = undefined;
        this.outer?.destroy();
        this.core?.destroy();
        this.outer = undefined;
        this.core = undefined;
        // A destroyed/replaced player body must not be mutated during shutdown.
        if (caster.body === this.rootedBody) {
            caster.body.setMaxVelocity(this.previousVelocity.x, this.previousVelocity.y);
        }
    }
}
