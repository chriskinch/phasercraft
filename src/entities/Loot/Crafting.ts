import { initializePickup, activatePickup, cleanupPickup, cancelDespawn } from "./pickup";
import { GameObjects, Scene, Physics, Time, Events } from "phaser";
import store from "@store";
import { playSfx } from "@services/sfx";
import { addComponent, recordDrop } from "@store/gameReducer";
import getRandomVelocity from "@helpers/getRandomVelocity";
import type { GameSceneLike } from "@/types/scene";
import type { LootSource } from "@/lib/bestiary";
import { MONSTER_PART_SOURCES } from "@/types/game";
import type { ComponentType } from "@/types/game";

// Monster parts (#630) live in their own gutter-padded atlas; the base parts
// stay in `crafting`.
export const MONSTER_PARTS_ATLAS = "monster-parts";
export const craftingTexture = (key: string): string =>
    Object.hasOwn(MONSTER_PART_SOURCES, key) ? MONSTER_PARTS_ATLAS : "crafting";

interface CraftingConfig {
    scene: Scene;
    x: number;
    y: number;
    key: string;
    // The species and loot-table entry it dropped from (#636), if any.
    source?: LootSource;
}

class Crafting extends GameObjects.Sprite {
    public source?: LootSource;
    public name: string;
    public body!: Physics.Arcade.Body;
    public activateTimer?: Time.TimerEvent;
    public despawnTimer?: Time.TimerEvent;
    public pickupEvents?: Events.EventEmitter;
    public collider?: Physics.Arcade.Collider;

    constructor(config: CraftingConfig) {
        super(config.scene, config.x, config.y, craftingTexture(config.key), config.key);
        this.source = config.source;
        config.scene.physics.world.enable(this);
        config.scene.add.existing(this).setDepth((this.scene as GameSceneLike).depth_group.LOOT);

        this.name = config.key;

        // this.anims.play('coin');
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
        store.dispatch(addComponent(this.name as ComponentType));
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

export default Crafting;
