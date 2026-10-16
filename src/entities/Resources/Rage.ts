import Resource from "./Resource";
import type { ResourceOptions } from "./Resource";
import type Player from "@entities/Player/Player";

interface RageOptions extends ResourceOptions {
    resource_max?: number;
    resource_value?: number;
    resource_regen_rate?: number;
    resource_regen_value?: number;
}

class Rage extends Resource {
    // Captured: cleanup() can run after destroy() has cleared `this.scene`.
    private scene_events!: Phaser.Events.EventEmitter;

    constructor(config: RageOptions) {
        const defaults = {
            name: "rage",
            resource_max: 100,
            resource_value: 0,
            resource_regen_rate: 0,
            resource_regen_value: 3,
            colour: 0xb93f3c,
        };
        super({ ...defaults, ...config });
        this.scene_events = this.scene.events;
        this.scene_events.on("player:attacked", this.generate, this);
        this.scene_events.on("player:attack", this.generate, this);
    }

    // Also release the scene listeners (a swapped-out Rage bar on respec must
    // stop generating). Idempotent: off() is a no-op once removed.
    cleanup(): void {
        super.cleanup();
        this.scene_events?.off("player:attacked", this.generate, this);
        this.scene_events?.off("player:attack", this.generate, this);
    }

    generate(): void {
        super.adjustValue(5);
    }
}

export default Rage;
