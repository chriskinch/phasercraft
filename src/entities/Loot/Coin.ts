import { initializePickup, activatePickup, cleanupPickup, cancelDespawn } from "./pickup";
import { GameObjects, Scene, Physics, Time, Events } from "phaser";
import store from "@store";
import { playSfx } from "@services/sfx";
import { addCoins, recordDrop } from "@store/gameReducer";
import getRandomVelocity from "@helpers/getRandomVelocity";
import coinValue from "@helpers/coinValue";
import type { GameSceneLike } from "@/types/scene";
import type { LootSource } from "@/lib/bestiary";

// What one coin is worth before the dropper's `coin_multiplier` is applied.
export const COIN_BASE_VALUE = 1;

interface CoinConfig {
    scene: Scene;
    x: number;
    y: number;
    // Payout multiplier inherited from the enemy that dropped this coin.
    coin_multiplier?: number;
    // The species and loot-table entry it dropped from (#636), if any.
    source?: LootSource;
}

class Coin extends GameObjects.Sprite {
    public source?: LootSource;
    public body!: Physics.Arcade.Body;
    public activateTimer?: Time.TimerEvent;
    public despawnTimer?: Time.TimerEvent;
    public pickupEvents?: Events.EventEmitter;
    public collider?: Physics.Arcade.Collider;
    public value: number;

    constructor(config: CoinConfig) {
        super(config.scene, config.x, config.y, "coin-spin");
        this.value = coinValue(COIN_BASE_VALUE, config.coin_multiplier);
        this.source = config.source;
        config.scene.physics.world.enable(this);
        config.scene.add.existing(this).setDepth((this.scene as GameSceneLike).depth_group.LOOT);

        this.anims.play("coin");
        this.body.setVelocity(getRandomVelocity(25, 50), getRandomVelocity(25, 50)).setDrag(100);
        this.body.immovable = true;

        initializePickup(this);
        this.once("loot:collect", this.collect, this);
    }

    activate(): void {
        activatePickup(this);
    }

    cleanup(): void {
        cleanupPickup(this);
    }

    touch(): void {
        this.emit("loot:collect", this);
    }

    collect(): void {
        cancelDespawn(this);
        store.dispatch(addCoins(this.value));
        if (this.source) store.dispatch(recordDrop(this.source.entry, this.source.drop));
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

export default Coin;
