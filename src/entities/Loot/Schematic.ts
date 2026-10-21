import { GameObjects, Scene, Physics, Time } from "phaser";
import store from "@store";
import { playSfx } from "@services/sfx";
import { addCoins, learnRecipe, recordDrop } from "@store/gameReducer";
import getRandomVelocity from "@helpers/getRandomVelocity";
import coinValue from "@helpers/coinValue";
import Gem, { GEM_BASE_VALUE } from "@entities/Loot/Gem";
import { rollSchematic } from "@/lib/schematicDrops";
import { recipeById } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";
import type { LootSource } from "@/lib/bestiary";

// Phaser texture key for a schematic book (loaded in LoadScene): one per recipe
// quality, coloured like the item it teaches (helpers/schematicSprites.ts).
export const schematicTextureKey = (quality: string) => `schematic-${quality}`;

interface SchematicConfig {
    scene: Scene;
    x: number;
    y: number;
    // The recipe this schematic teaches, rolled when it dropped.
    recipeId: string;
    // The dropper's payout multiplier, for the coins paid if the recipe is
    // already known by the time it is picked up.
    coin_multiplier?: number;
    // The bestiary entry and loot-table entry it dropped from (#636), if any.
    source?: LootSource;
}

interface DropConfig {
    scene: Scene;
    x: number;
    y: number;
    // The dropper's species tier: weights which recipe the schematic teaches.
    tier: number;
    coin_multiplier?: number;
    source?: LootSource;
}

/**
 * Drops a schematic from a kill: the recipe is rolled now against the recipes
 * known, weighted by the dropper's tier, so the book shows its quality colour on
 * the ground. With nothing left to learn it drops a gem instead.
 */
export const dropSchematic = ({ tier, ...config }: DropConfig): Schematic | Gem => {
    const recipeId = rollSchematic(store.getState().game.recipes, tier);
    // The gem stand-in is not a schematic drop, so it reveals nothing (#636).
    const { source, ...rest } = config;
    return recipeId ? new Schematic({ ...config, recipeId }) : new Gem(rest);
};

// A Blacksmith schematic (Step 4b) dropped in the world. Collected by walking
// over it, like a scroll; picking it up teaches its recipe. If that recipe was
// learnt since it dropped (a second copy), it pays a gem's worth of coins instead.
class Schematic extends GameObjects.Sprite {
    public body!: Physics.Arcade.Body;
    public activateTimer?: Time.TimerEvent;
    public collider?: Physics.Arcade.Collider;
    public recipeId: string;
    public coin_multiplier?: number;
    public source?: LootSource;

    constructor(config: SchematicConfig) {
        const quality = recipeById(config.recipeId)?.result.quality ?? "fine";
        super(config.scene, config.x, config.y, schematicTextureKey(quality));
        this.recipeId = config.recipeId;
        this.coin_multiplier = config.coin_multiplier;
        this.source = config.source;
        config.scene.physics.world.enable(this);
        config.scene.add.existing(this).setDepth((this.scene as GameSceneLike).depth_group.LOOT);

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
        const known = store.getState().game.recipes.includes(this.recipeId);
        store.dispatch(
            known
                ? addCoins(coinValue(GEM_BASE_VALUE, this.coin_multiplier))
                : learnRecipe(this.recipeId)
        );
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

export default Schematic;
