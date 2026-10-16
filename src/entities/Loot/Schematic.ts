import { GameObjects, Scene, Physics, Time } from "phaser";
import store from "@store";
import { playSfx } from "@services/sfx";
import { addCoins, learnRecipe } from "@store/gameReducer";
import getRandomVelocity from "@helpers/getRandomVelocity";
import coinValue from "@helpers/coinValue";
import { GEM_BASE_VALUE } from "@entities/Loot/Gem";
import { clampTier, rollSchematic } from "@/lib/schematicDrops";
import type { GameSceneLike } from "@/types/scene";

// Phaser texture key for the world-drop sprite (loaded in LoadScene): one book
// per dropper tier, colour-coded (helpers/schematicSprites.ts).
export const schematicTextureKey = (tier: number) => `schematic-drop-${clampTier(tier)}`;

interface SchematicConfig {
    scene: Scene;
    x: number;
    y: number;
    // The dropper's species tier: weights which recipe the schematic teaches.
    tier: number;
    // The dropper's payout multiplier, for the coins paid when nothing is left to learn.
    coin_multiplier?: number;
}

// A Blacksmith schematic (Step 4b) dropped in the world. Collected by walking
// over it, like a scroll; the recipe it teaches is rolled at pickup against the
// recipes known then, so it never teaches one already learnt. With every recipe
// known it pays out a gem's worth of coins instead.
class Schematic extends GameObjects.Sprite {
    public body!: Physics.Arcade.Body;
    public activateTimer?: Time.TimerEvent;
    public collider?: Physics.Arcade.Collider;
    public tier: number;
    public coin_multiplier?: number;

    constructor(config: SchematicConfig) {
        super(config.scene, config.x, config.y, schematicTextureKey(config.tier));
        this.tier = config.tier;
        this.coin_multiplier = config.coin_multiplier;
        config.scene.physics.world.enable(this);
        config.scene.add.existing(this).setDepth((this.scene as GameSceneLike).depth_group.UI);

        // The loot sprites are 32px; half size matches the other world drops.
        this.setScale(0.5);
        this.body.setVelocity(getRandomVelocity(25, 50), getRandomVelocity(25, 50)).setDrag(100);
        this.body.immovable = true;

        this.activateTimer = this.scene.time.delayedCall(500, this.activate, [], this);
        this.once("loot:collect", this.collect, this);

        // Lifecycle: the activate timer and the player collider outlive a plain
        // destroy (the schematic's own "loot:collect" listener goes with it), so
        // release both when it is destroyed (collected, or on shutdown).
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

    // Idempotent: each handle is released once, then dropped.
    cleanup(): void {
        if (this.activateTimer) this.activateTimer.remove();
        if (this.collider) this.scene.physics.world.removeCollider(this.collider);
        this.activateTimer = undefined;
        this.collider = undefined;
    }

    touch(): void {
        this.emit("loot:collect", this);
    }

    collect(): void {
        const recipe = rollSchematic(store.getState().game.recipes, this.tier);
        store.dispatch(
            recipe ? learnRecipe(recipe) : addCoins(coinValue(GEM_BASE_VALUE, this.coin_multiplier))
        );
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

export default Schematic;
