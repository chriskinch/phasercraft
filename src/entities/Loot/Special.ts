import { initializePickup, activatePickup, cleanupPickup, cancelDespawn } from "./pickup";
import { GameObjects, Scene, Physics, Time, Events } from "phaser";
import store from "@store";
import { playSfx } from "@services/sfx";
import { addSpecial, recordDrop } from "@store/gameReducer";
import getRandomVelocity from "@helpers/getRandomVelocity";
import sample from "lodash/sample";
import { SPECIAL_DROP_POOL } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";
import type { LootSource } from "@/lib/bestiary";

// Phaser texture key for a special item's sprite (loaded in LoadScene).
export const specialTextureKey = (id: string) => `special-${id}`;

interface SpecialConfig {
    scene: Scene;
    x: number;
    y: number;
    // Which special dropped; defaults to a random one from SPECIAL_DROP_POOL
    // (never the Soul Prism, which has its own drop entry).
    id?: string;
    // The species and loot-table entry it dropped from (#636), if any.
    source?: LootSource;
}

// A special item (Blacksmith Step 4d) dropped in the world. Collected by
// walking over it, like a gem; picking it up adds one to the owned specials.
class Special extends GameObjects.Sprite {
    public source?: LootSource;
    public body!: Physics.Arcade.Body;
    public activateTimer?: Time.TimerEvent;
    public despawnTimer?: Time.TimerEvent;
    public pickupEvents?: Events.EventEmitter;
    public collider?: Physics.Arcade.Collider;
    public specialId: string;

    constructor(config: SpecialConfig) {
        const id = config.id ?? sample(SPECIAL_DROP_POOL)!.id;
        super(config.scene, config.x, config.y, specialTextureKey(id));
        this.specialId = id;
        this.source = config.source;
        config.scene.physics.world.enable(this);
        config.scene.add.existing(this).setDepth((this.scene as GameSceneLike).depth_group.LOOT);

        // The loot sprites are 32px; half size matches the other world drops.
        this.setScale(0.5);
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
        store.dispatch(addSpecial(this.specialId));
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

export default Special;
