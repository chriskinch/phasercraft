import { describe, expect, it, vi } from "vitest";
import { Events, GameObjects, Geom, Scenes, Math as PhaserMath } from "phaser";
import type { Scene } from "phaser";
import CreatureTapArea from "./CreatureTapArea";

function fixture() {
    const events = new Events.EventEmitter();
    const scene = {
        events,
        cameras: { main: { zoomX: 1, zoomY: 1 } },
        scale: { displayScale: { x: 1, y: 1 } },
        physics: { world: { drawDebug: false } },
        input: {
            enableDebug: vi.fn((owner: TestOwner) => {
                owner.input.hitAreaDebug = {};
            }),
            removeDebug: vi.fn((owner: TestOwner) => {
                delete owner.input.hitAreaDebug;
            }),
        },
    };
    const creature = (role: "player" | "enemy", x = 0, y = 0) => {
        const owner = Object.assign(new Events.EventEmitter(), {
            scene: scene as unknown as Scene,
            x,
            y,
            scaleX: 1,
            scaleY: 1,
            rotation: 0,
            displayOriginX: 14,
            displayOriginY: 14,
            active: true,
            visible: true,
            depth: 0,
            input: { enabled: true } as TestOwner["input"],
            willRender() {
                return this.visible;
            },
            getWorldTransformMatrix(matrix: GameObjects.Components.TransformMatrix) {
                return matrix.applyITRS(this.x, this.y, this.rotation, this.scaleX, this.scaleY);
            },
            setInteractive(shape: Geom.Rectangle, callback: TestOwner["input"]["hitAreaCallback"]) {
                this.input.hitArea = shape;
                this.input.hitAreaCallback = callback;
                return this;
            },
        });
        const visual = {
            x: 0,
            y: 0,
            originX: 0.5,
            originY: 0.5,
            displayWidth: 28,
            displayHeight: 28,
        };
        const controller = new CreatureTapArea(
            owner as unknown as GameObjects.Container,
            visual as GameObjects.Sprite,
            role
        );
        const hit = (worldX: number, worldY: number) => {
            const matrix = new GameObjects.Components.TransformMatrix();
            const local = owner
                .getWorldTransformMatrix(matrix)
                .applyInverse(worldX, worldY, new PhaserMath.Vector2());
            return owner.input.hitAreaCallback(
                owner.input.hitArea,
                local.x + owner.displayOriginX,
                local.y + owner.displayOriginY
            );
        };
        return { owner, visual, controller, hit };
    };
    const update = () => events.emit(Scenes.Events.POST_UPDATE);
    return { scene, events, creature, update };
}

interface TestOwner {
    input: {
        enabled: boolean;
        hitArea: Geom.Rectangle;
        hitAreaCallback: (shape: Geom.Rectangle, x: number, y: number) => boolean;
        hitAreaDebug?: object;
    };
}

describe("CreatureTapArea (#39)", () => {
    it.each(["player", "enemy"] as const)(
        "expands %s taps to 44px around the visual, independent of display origin",
        (role) => {
            const { creature } = fixture();
            const { owner, hit } = creature(role, 100, 200);
            expect(owner.input.hitArea).toMatchObject({ x: -8, y: -8, width: 44, height: 44 });
            expect(hit(79, 200)).toBe(true);
            expect(hit(121, 200)).toBe(true);
            expect(hit(77, 200)).toBe(false);
        }
    );

    it("covers larger offset sprites and updates after resizing", () => {
        const { creature, update } = fixture();
        const { owner, visual } = creature("player");
        Object.assign(visual, { displayWidth: 48, displayHeight: 64, y: -10 });
        update();
        expect(owner.input.hitArea).toMatchObject({ x: -10, y: -28, width: 48, height: 64 });
        visual.displayWidth = 72;
        update();
        expect(owner.input.hitArea.width).toBe(72);
    });

    it("keeps a CSS minimum through camera zoom, canvas scaling and creature scale", () => {
        const { scene, creature, update } = fixture();
        const { owner } = creature("enemy");
        scene.cameras.main.zoomX = 0.5;
        scene.cameras.main.zoomY = 0.25;
        scene.scale.displayScale.x = 2;
        owner.scaleX = 2;
        update();
        expect(owner.input.hitArea.width).toBe(88);
        expect(owner.input.hitArea.height).toBe(176);
    });

    it("selects the nearest creature rather than letting expanded targets swallow adjacent taps", () => {
        const { creature } = fixture();
        const player = creature("player");
        const enemy = creature("enemy", 20, 0);
        expect(player.hit(0, 0)).toBe(true);
        expect(enemy.hit(0, 0)).toBe(false);
        expect(player.hit(20, 0)).toBe(false);
        expect(enemy.hit(20, 0)).toBe(true);
        expect(player.hit(10, 0)).toBe(false);
        expect(enemy.hit(10, 0)).toBe(true);
    });

    it("uses the same rule between enemies, leaving same-centre ties to Phaser's depth order", () => {
        const { creature } = fixture();
        const left = creature("enemy");
        const right = creature("enemy", 20);
        expect(left.hit(0, 0)).toBe(true);
        expect(right.hit(0, 0)).toBe(false);
        expect(left.hit(20, 0)).toBe(false);
        expect(right.hit(20, 0)).toBe(true);
        expect(left.hit(10, 0)).toBe(true);
        expect(right.hit(10, 0)).toBe(true);
    });

    it.each(["hidden", "dead", "disabled"])(
        "ignores %s creatures in overlapping targets",
        (state) => {
            const { creature } = fixture();
            const player = creature("player");
            const enemy = creature("enemy");
            if (state === "hidden") enemy.owner.visible = false;
            if (state === "dead") enemy.owner.active = false;
            if (state === "disabled") enemy.owner.input.enabled = false;
            expect(player.hit(0, 0)).toBe(true);
            expect(enemy.hit(0, 0)).toBe(false);
        }
    );

    it("shows the actual hit geometry in debug, refreshes it on scale changes and removes it when debug is off", () => {
        const { scene, creature, update } = fixture();
        const { owner } = creature("enemy");
        expect(scene.input.enableDebug).not.toHaveBeenCalled();
        scene.physics.world.drawDebug = true;
        update();
        expect(scene.input.enableDebug).toHaveBeenCalledExactlyOnceWith(owner, 0xff00ff);
        update();
        expect(scene.input.enableDebug).toHaveBeenCalledTimes(1);
        owner.scaleX = 0.5;
        update();
        expect(scene.input.enableDebug).toHaveBeenCalledTimes(2);
        scene.physics.world.drawDebug = false;
        update();
        expect(owner.input.hitAreaDebug).toBeUndefined();
    });

    it.each(["destroy", "shutdown"])(
        "releases debug geometry, registry and listeners on %s, idempotently",
        (event) => {
            const { scene, creature, events } = fixture();
            const player = creature("player");
            const enemy = creature("enemy");
            expect(player.hit(0, 0)).toBe(false);
            if (event === "destroy") enemy.owner.emit(GameObjects.Events.DESTROY);
            else events.emit(Scenes.Events.SHUTDOWN);
            enemy.controller.cleanup();
            if (event === "destroy") {
                expect(player.hit(0, 0)).toBe(true);
                expect(events.listenerCount(Scenes.Events.POST_UPDATE)).toBe(1);
            } else expect(events.listenerCount(Scenes.Events.POST_UPDATE)).toBe(0);
            expect(scene.input.removeDebug).toHaveBeenCalledWith(enemy.owner);
        }
    );
});
