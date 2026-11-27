import { initializePickup, activatePickup, cleanupPickup, cancelDespawn } from "./pickup";
import { GameObjects, Scene, Physics, Time, Events } from "phaser";
import store from "@store";
import { playSfx } from "@services/sfx";
import { addPassiveScroll, advancePassivePity, recordDrop } from "@store/gameReducer";
import getRandomVelocity from "@helpers/getRandomVelocity";
import { rollPassiveDrop } from "@/lib/passiveDrops";
import { PASSIVE_DEFS } from "@/types/game";
import type { PassiveTier, PassiveType } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";
import type { LootSource } from "@/lib/bestiary";

// Texture key of a tier's world-drop sprite (= the file's basename, loaded by
// LoadScene from passiveDropImage).
export const passiveDropTexture = (tier: PassiveTier): string => `passive-drop-${tier}`;

interface PassiveScrollConfig {
    scene: Scene;
    x: number;
    y: number;
    // Which passive dropped; defaults to a roll at `difficulty` (and `boss`)
    // and the saved legendary pity, which the roll advances.
    passive?: PassiveType;
    // The dropping enemy's difficulty multiplier: pushes the tier roll up.
    difficulty?: number;
    // A boss or miniboss: the tier roll is floored at epic.
    boss?: boolean;
    // The species and loot-table entry it dropped from (#636), if any.
    source?: LootSource;
}

// A passive scroll (#894) dropped in the world: the sealed charter (#893), its
// ribbon and seal in the dropped passive's tier colour; which passive it is shows
// once it is in the Scrolls tab. Collected by walking over it; picking it up adds one unread
// passive scroll to the save.
class PassiveScroll extends GameObjects.Sprite {
    public source?: LootSource;
    public body!: Physics.Arcade.Body;
    public activateTimer?: Time.TimerEvent;
    public despawnTimer?: Time.TimerEvent;
    public pickupEvents?: Events.EventEmitter;
    public collider?: Physics.Arcade.Collider;
    public passive: PassiveType;

    constructor(config: PassiveScrollConfig) {
        const passive = config.passive ?? PassiveScroll.roll(config);
        super(config.scene, config.x, config.y, passiveDropTexture(PASSIVE_DEFS[passive].tier));
        this.passive = passive;
        this.source = config.source;
        config.scene.physics.world.enable(this);
        config.scene.add.existing(this).setDepth((this.scene as GameSceneLike).depth_group.LOOT);

        this.body.setVelocity(getRandomVelocity(25, 50), getRandomVelocity(25, 50)).setDrag(100);
        this.body.immovable = true;

        initializePickup(this);
        this.once("loot:collect", this.collect, this);
    }

    // Roll the drop at the saved legendary pity and advance it now, at loot time
    // (#900): a scroll left on the ground still counts. A passive named in the
    // config is not a roll and leaves the pity alone.
    static roll(config: Pick<PassiveScrollConfig, "difficulty" | "boss">): PassiveType {
        const pity = store.getState().game.passivePity;
        const passive = rollPassiveDrop(
            config.difficulty ?? 1,
            config.boss ?? false,
            Math.random,
            pity
        );
        store.dispatch(advancePassivePity(passive));
        return passive;
    }

    activate(): void {
        activatePickup(this);
    }

    // Idempotent: each handle is released once, then dropped.
    cleanup(): void {
        cleanupPickup(this);
    }

    touch(): void {
        this.emit("loot:collect", this);
    }

    collect(): void {
        cancelDespawn(this);
        store.dispatch(addPassiveScroll(this.passive));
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

export default PassiveScroll;
