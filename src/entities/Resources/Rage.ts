import Resource from "./Resource";
import type { ResourceOptions } from "./Resource";
import { PLAYER_DAMAGE_DEALT } from "@entities/Enemy/events";
import type { PlayerDamageEvent } from "@entities/Enemy/events";

const RAGE_PER_HIT = 5;
const MINION_RAGE_SHARE = 0.5;

interface RageOptions extends ResourceOptions {
    resource_max?: number;
    resource_value?: number;
    resource_regen_rate?: number;
    resource_regen_value?: number;
}

class Rage extends Resource {
    // Captured: cleanup() can run after destroy() has cleared `this.scene`.
    private scene_events!: Phaser.Events.EventEmitter;
    // Resource values are whole numbers; carry halves across minion hits.
    private minionRageRemainder = 0;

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
        this.scene_events.on(PLAYER_DAMAGE_DEALT, this.generateFromMinion, this);
    }

    // Also release the scene listeners (a swapped-out Rage bar on respec must
    // stop generating). Idempotent: off() is a no-op once removed.
    cleanup(): void {
        super.cleanup();
        this.scene_events?.off("player:attacked", this.generate, this);
        this.scene_events?.off("player:attack", this.generate, this);
        this.scene_events?.off(PLAYER_DAMAGE_DEALT, this.generateFromMinion, this);
    }

    generate(): void {
        super.adjustValue(RAGE_PER_HIT);
    }

    private generateFromMinion(event: PlayerDamageEvent): void {
        if (event.source.kind !== "minion") return;
        const rage = this.minionRageRemainder + RAGE_PER_HIT * MINION_RAGE_SHARE;
        const whole = Math.floor(rage);
        this.minionRageRemainder = rage - whole;
        super.adjustValue(whole);
    }
}

export default Rage;
