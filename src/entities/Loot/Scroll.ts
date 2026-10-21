import { GameObjects, Scene, Physics, Time } from "phaser";
import store from "@store";
import { playSfx } from "@services/sfx";
import { addScroll, recordDrop } from "@store/gameReducer";
import getRandomVelocity from "@helpers/getRandomVelocity";
import { SCROLL_DROP_LEVEL, rollScrollSpell } from "@/lib/scrollDrops";
import type { SpellLevel, SpellType } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";
import type { LootSource } from "@/lib/bestiary";

// Phaser texture key for the world-drop sprite (loaded in LoadScene).
export const SCROLL_TEXTURE = "scroll-drop";

interface ScrollConfig {
    scene: Scene;
    x: number;
    y: number;
    // Which spell's scroll dropped; defaults to a roll of the scroll loot table.
    spell?: SpellType;
    level?: SpellLevel;
    // The species and loot-table entry it dropped from (#636), if any.
    source?: LootSource;
}

// A spell scroll (#385) dropped in the world. Every spell shares one generic
// sprite; the spell shows once it is in the Scrolls tab. Collected by walking
// over it, like a special; picking it up adds one unread scroll to the save.
class Scroll extends GameObjects.Sprite {
    public source?: LootSource;
    public body!: Physics.Arcade.Body;
    public activateTimer?: Time.TimerEvent;
    public collider?: Physics.Arcade.Collider;
    public spell: SpellType;
    public level: SpellLevel;

    constructor(config: ScrollConfig) {
        const { character, ascension } = store.getState().game;
        const spell = config.spell ?? rollScrollSpell(character, ascension);
        const level = config.level ?? SCROLL_DROP_LEVEL;
        super(config.scene, config.x, config.y, SCROLL_TEXTURE);
        this.spell = spell;
        this.level = level;
        this.source = config.source;
        config.scene.physics.world.enable(this);
        config.scene.add.existing(this).setDepth((this.scene as GameSceneLike).depth_group.LOOT);

        this.body.setVelocity(getRandomVelocity(25, 50), getRandomVelocity(25, 50)).setDrag(100);
        this.body.immovable = true;

        this.activateTimer = this.scene.time.delayedCall(500, this.activate, [], this);
        this.once("loot:collect", this.collect, this);

        // Lifecycle: the activate timer and the player collider outlive a plain
        // destroy (the scroll's own "loot:collect" listener goes with it), so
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
        store.dispatch(addScroll(this.spell, this.level));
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

export default Scroll;
