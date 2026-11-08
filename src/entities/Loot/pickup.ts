import { Events, GameObjects, Physics, Scenes, Time } from "phaser";
import type { GameSceneLike } from "@/types/scene";

export const PICKUP_RADIUS = 24;
export const LOOT_LIFETIME_MS = 120_000;

interface WorldDrop extends GameObjects.Sprite {
    body: Physics.Arcade.Body;
    activateTimer?: Time.TimerEvent;
    despawnTimer?: Time.TimerEvent;
    collider?: Physics.Arcade.Collider;
    pickupEvents?: Events.EventEmitter;
    activate(): void;
    touch(): void;
    cleanup(): void;
}

export function initializePickup(drop: WorldDrop): void {
    drop.activateTimer = drop.scene.time.delayedCall(500, drop.activate, [], drop);
    drop.despawnTimer = drop.scene.time.delayedCall(LOOT_LIFETIME_MS, () => drop.destroy());
    drop.pickupEvents = drop.scene.events;
    drop.once(GameObjects.Events.DESTROY, drop.cleanup, drop);
    drop.pickupEvents.once(Scenes.Events.SHUTDOWN, drop.cleanup, drop);
}

export function activatePickup(drop: WorldDrop): void {
    // Body dimensions use source pixels: keep the world radius identical for
    // full-size and half-size drops, with the circle centred on the sprite.
    const radius = PICKUP_RADIUS / Math.abs(drop.scaleX);
    drop.body.setCircle(radius, drop.width / 2 - radius, drop.height / 2 - radius);
    drop.collider = drop.scene.physics.add.overlap(
        (drop.scene as GameSceneLike).player,
        drop,
        drop.touch,
        undefined,
        drop
    );
}

export function cancelDespawn(drop: WorldDrop): void {
    drop.despawnTimer?.remove();
    drop.despawnTimer = undefined;
}

export function cleanupPickup(drop: WorldDrop): void {
    drop.activateTimer?.remove();
    drop.activateTimer = undefined;
    cancelDespawn(drop);
    if (drop.collider) drop.scene.physics.world.removeCollider(drop.collider);
    drop.collider = undefined;
    drop.pickupEvents?.off(Scenes.Events.SHUTDOWN, drop.cleanup, drop);
    drop.pickupEvents = undefined;
}
