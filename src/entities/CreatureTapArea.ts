import { GameObjects, Geom, Scenes, Math as PhaserMath } from "phaser";
import type { Events, Input, Scene } from "phaser";

export const MIN_TAP_SIZE = 44;
type Role = "player" | "enemy";
const areas = new WeakMap<Scene, Set<CreatureTapArea>>();

/** Input-only target, independent of either creature's Arcade bodies. */
export default class CreatureTapArea {
    private readonly shape = new Geom.Rectangle();
    private readonly matrix = new GameObjects.Components.TransformMatrix();
    private readonly parentMatrix = new GameObjects.Components.TransformMatrix();
    private readonly world = new PhaserMath.Vector2();
    private readonly local = new PhaserMath.Vector2();
    private readonly center = new PhaserMath.Vector2();
    private readonly events: Events.EventEmitter;
    private readonly input: Input.InputPlugin;
    private readonly scene: Scene;
    private readonly peers: Set<CreatureTapArea>;
    private cleaned = false;

    constructor(
        private readonly owner: GameObjects.Container,
        private readonly visual: GameObjects.Sprite,
        private readonly role: Role
    ) {
        this.scene = owner.scene;
        this.events = this.scene.events;
        this.input = this.scene.input;
        this.peers = areas.get(this.scene) ?? new Set();
        areas.set(this.scene, this.peers);
        this.peers.add(this);
        owner.setInteractive(this.shape, this.contains);
        owner.once(GameObjects.Events.DESTROY, this.cleanup, this);
        this.events.on(Scenes.Events.POST_UPDATE, this.update, this);
        this.events.once(Scenes.Events.SHUTDOWN, this.cleanup, this);
        this.update();
    }

    private transform() {
        return this.owner.getWorldTransformMatrix(this.matrix, this.parentMatrix);
    }

    private update(): void {
        const { owner, visual, shape, scene } = this;
        const matrix = this.transform();
        const camera = scene.cameras.main;
        // displayScale converts CSS pixels to game coordinates. DPR does not
        // enter the calculation: a physical-pixel target shrinks on Retina.
        const width = Math.max(
            visual.displayWidth,
            (MIN_TAP_SIZE * scene.scale.displayScale.x) /
                Math.max(Math.abs(matrix.scaleX * camera.zoomX), 0.001)
        );
        const height = Math.max(
            visual.displayHeight,
            (MIN_TAP_SIZE * scene.scale.displayScale.y) /
                Math.max(Math.abs(matrix.scaleY * camera.zoomY), 0.001)
        );
        const x =
            owner.displayOriginX +
            visual.x +
            (0.5 - visual.originX) * visual.displayWidth -
            width / 2;
        const y =
            owner.displayOriginY +
            visual.y +
            (0.5 - visual.originY) * visual.displayHeight -
            height / 2;
        const changed =
            shape.x !== x || shape.y !== y || shape.width !== width || shape.height !== height;
        shape.setTo(x, y, width, height);

        const debug = scene.physics.world.drawDebug && owner.active && owner.input?.enabled;
        if (!debug) this.input.removeDebug(owner);
        else if (changed || !owner.input?.hitAreaDebug) {
            // Phaser's own outline uses input.hitArea and follows its transform.
            // Recreate on geometry changes: enableDebug captures size/offset.
            this.input.enableDebug(owner, this.role === "player" ? 0xffff00 : 0xff00ff);
        }
    }

    private eligible(): boolean {
        return (
            this.owner.active &&
            !!this.owner.input?.enabled &&
            this.owner.willRender(this.scene.cameras.main)
        );
    }

    private distanceSquared(x: number, y: number): number {
        this.transform().transformPoint(
            this.shape.centerX - this.owner.displayOriginX,
            this.shape.centerY - this.owner.displayOriginY,
            this.center
        );
        return (x - this.center.x) ** 2 + (y - this.center.y) ** 2;
    }

    private contains = (shape: Geom.Rectangle, x: number, y: number): boolean => {
        if (this.cleaned || !Geom.Rectangle.Contains(shape, x, y) || !this.eligible()) return false;
        this.transform().transformPoint(
            x - this.owner.displayOriginX,
            y - this.owner.displayOriginY,
            this.world
        );
        const distance = this.distanceSquared(this.world.x, this.world.y);
        for (const other of this.peers) {
            if (other === this || !other.eligible()) continue;
            other.transform().applyInverse(this.world.x, this.world.y, other.local);
            if (
                !Geom.Rectangle.Contains(
                    other.shape,
                    other.local.x + other.owner.displayOriginX,
                    other.local.y + other.owner.displayOriginY
                )
            )
                continue;
            const otherDistance = other.distanceSquared(this.world.x, this.world.y);
            // Closest visual centre wins regardless of feet depth. An exact
            // player/enemy tie favours the enemy; same-role ties keep Phaser's
            // existing render-order selection. UI still uses topOnly normally.
            if (
                otherDistance < distance ||
                (otherDistance === distance && this.role === "player" && other.role === "enemy")
            )
                return false;
        }
        return true;
    };

    cleanup(): void {
        if (this.cleaned) return;
        this.cleaned = true;
        this.peers.delete(this);
        this.events.off(Scenes.Events.POST_UPDATE, this.update, this);
        this.events.off(Scenes.Events.SHUTDOWN, this.cleanup, this);
        this.owner.off(GameObjects.Events.DESTROY, this.cleanup, this);
        this.input.removeDebug(this.owner);
    }
}
