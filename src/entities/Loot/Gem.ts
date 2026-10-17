import { GameObjects, Scene, Physics, Display, Time } from "phaser";
import store from "@store";
import { playSfx } from "@services/sfx";
import { addCoins, recordDrop } from "@store/gameReducer";
import getRandomVelocity from "@helpers/getRandomVelocity";
import coinValue from "@helpers/coinValue";
import random from "lodash/random";
import type { GameSceneLike } from "@/types/scene";
import type { LootSource } from "@/lib/bestiary";

// What one gem is worth before the dropper's `coin_multiplier` is applied.
export const GEM_BASE_VALUE = 5;

interface GemConfig {
    scene: Scene;
    x: number;
    y: number;
    // Payout multiplier inherited from the enemy that dropped this gem.
    coin_multiplier?: number;
    // The species and loot-table entry it dropped from (#636), if any.
    source?: LootSource;
}

class Gem extends GameObjects.Sprite {
    public source?: LootSource;
    public body!: Physics.Arcade.Body;
    public activateTimer?: Time.TimerEvent;
    public collider?: Physics.Arcade.Collider;
    public value: number;

    constructor(config: GemConfig) {
        super(config.scene, config.x, config.y, "gem-shine");
        this.value = coinValue(GEM_BASE_VALUE, config.coin_multiplier);
        this.source = config.source;
        config.scene.physics.world.enable(this);
        config.scene.add.existing(this).setDepth((this.scene as GameSceneLike).depth_group.UI);

        this.anims.playAfterDelay("gem", random(1000, 2000));
        this.body.setVelocity(getRandomVelocity(35, 70), getRandomVelocity(35, 70)).setDrag(100);
        this.body.immovable = true;

        this.activateTimer = this.scene.time.delayedCall(500, this.activate, [], this);
        this.once("loot:collect", this.collect, this);

        const color = new Display.Color().random(100);
        this.setScale(0.5).setTint(color.color);

        // Lifecycle: the activate timer and the player collider outlive a plain
        // destroy (the gem's own "loot:collect" listener is removed by Phaser).
        // Stale colliders are harmless no-ops but accumulate during a run, so
        // release both when the gem is destroyed (collected, or on shutdown).
        this.once(GameObjects.Events.DESTROY, this.cleanup, this);
    }

    activate(): void {
        this.collider = this.scene.physics.add.collider(
            (this.scene as GameSceneLike).player,
            this,
            this.touch,
            undefined,
            this
        );
    }

    cleanup(): void {
        if (this.activateTimer) this.activateTimer.remove();
        if (this.collider) this.scene.physics.world.removeCollider(this.collider);
    }

    touch(): void {
        this.emit("loot:collect", this);
    }

    collect(): void {
        store.dispatch(addCoins(this.value));
        if (this.source) store.dispatch(recordDrop(this.source.species, this.source.drop));
        playSfx("coin");
        this.scene.tweens.add({
            targets: this,
            y: {
                value: this.y - 25,
                duration: 750,
                ease: "Cubic.easeOut",
            },
            alpha: {
                value: 0,
                duration: 750,
                ease: "Cubic.easeOut",
            },
            onComplete: () => this.destroy(),
        });
    }
}

export default Gem;
