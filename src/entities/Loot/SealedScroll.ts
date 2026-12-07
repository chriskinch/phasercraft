import { initializePickup, activatePickup, cleanupPickup, cancelDespawn } from "./pickup";
import { GameObjects, Scene, Physics, Time, Events } from "phaser";
import store from "@store";
import { playSfx } from "@services/sfx";
import { addSealedScroll, recordDrop } from "@store/gameReducer";
import getRandomVelocity from "@helpers/getRandomVelocity";
import { rollSealSchool, speciesScrollSchools } from "@/lib/sealedScrolls";
import { sealedDrop, type LootSource } from "@/lib/bestiary";
import type { SchoolType } from "@/config/classes";
import type { EnemyType } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";

// Texture key of a school's world-drop sprite (= the file's basename, loaded by
// LoadScene from sealedDropImage).
export const sealedDropTexture = (school: SchoolType): string => `sealed-drop-${school}`;

interface SealedScrollConfig {
    scene: Scene;
    x: number;
    y: number;
    // Which school's seal dropped; defaults to a roll for `species`.
    school?: SchoolType;
    // The dropping creature's species: its scroll schools.
    species?: EnemyType;
    // A boss or miniboss: the seal is one of the player's schools.
    boss?: boolean;
    // The species and loot-table entry it dropped from, if any.
    source?: LootSource;
}

// A sealed scroll (scroll discovery, #1061) dropped in the world: the spell
// scroll with its wax seal in the school's colour. Which spell it holds is
// picked from an offer at the Arcanum. Collected by walking over it; picking it
// up adds one seal of its school to the save (and advances the seal pity).
class SealedScroll extends GameObjects.Sprite {
    public source?: LootSource;
    public body!: Physics.Arcade.Body;
    public activateTimer?: Time.TimerEvent;
    public despawnTimer?: Time.TimerEvent;
    public pickupEvents?: Events.EventEmitter;
    public collider?: Physics.Arcade.Collider;
    public school: SchoolType;

    constructor(config: SealedScrollConfig) {
        const school = config.school ?? SealedScroll.roll(config);
        super(config.scene, config.x, config.y, sealedDropTexture(school));
        this.school = school;
        this.source = config.source;
        config.scene.physics.world.enable(this);
        config.scene.add.existing(this).setDepth((this.scene as GameSceneLike).depth_group.LOOT);

        this.body.setVelocity(getRandomVelocity(25, 50), getRandomVelocity(25, 50)).setDrag(100);
        this.body.immovable = true;

        initializePickup(this);
        this.once("loot:collect", this.collect, this);
    }

    // The seal's school, at the saved pity. Pity advances on pickup
    // (addSealedScroll), so a seal left on the ground doesn't count.
    static roll(config: Pick<SealedScrollConfig, "species" | "boss">): SchoolType {
        const { character, ascension, sealPity } = store.getState().game;
        return rollSealSchool({
            speciesSchools: config.species ? speciesScrollSchools(config.species) : [],
            character,
            ascension,
            pity: sealPity,
            boss: config.boss ?? false,
        });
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
        store.dispatch(addSealedScroll(this.school));
        if (this.source) {
            // The loot-table row ("scroll") and the school, for the Bestiary.
            store.dispatch(recordDrop(this.source.entry, this.source.drop));
            store.dispatch(recordDrop(this.source.entry, sealedDrop(this.school)));
        }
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

export default SealedScroll;
