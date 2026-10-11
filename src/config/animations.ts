import type { Game } from "phaser";
import {
    BESTIARY_ATLAS,
    BESTIARY_CREATURES,
    BESTIARY_FRAME_HEIGHT,
    BESTIARY_FRAME_WIDTH,
    bestiaryAnimations,
} from "./bestiaryAnimations";

interface AnimationConfig {
    key: string;
    frames: { start: number; end: number };
    repeat: number;
}

interface EnemyType {
    frame: string;
    frameWidth: number;
    frameHeight: number;
    animations: AnimationConfig[];
}

interface EnemyConfig {
    atlas: string;
    types: EnemyType[];
}

export default function createAnimations(scene: Phaser.Scene): void {
    scene.anims.create({
        key: "attack",
        frames: scene.anims.generateFrameNumbers("attack-swoosh", { start: 0, end: 3 }),
        frameRate: 12,
        repeat: 0,
        showOnStart: true,
        hideOnComplete: true,
    });

    // Enemy ranged bolt impact — plays the whole bolt sheet like the
    // player's fireball impact.
    scene.anims.create({
        key: "enemy-bolt-impact",
        frames: scene.anims.generateFrameNumbers("enemy-bolt", { start: 0, end: 5 }),
        frameRate: 24,
        repeat: 0,
    });

    scene.anims.create({
        key: "coin",
        frames: scene.anims.generateFrameNumbers("coin-spin", { start: 0, end: 7 }),
        frameRate: 10,
        repeat: -1,
    });

    scene.anims.create({
        key: "gem",
        frames: scene.anims.generateFrameNumbers("gem-shine", { start: 0, end: 7 }),
        frameRate: 24,
        repeat: -1,
        repeatDelay: 2000,
    });

    const enemies: EnemyConfig = {
        atlas: "enemy",
        types: [
            {
                frame: "baby-ghoul",
                frameWidth: 24,
                frameHeight: 30,
                animations: [
                    {
                        key: "baby-ghoul-idle",
                        frames: { start: 12, end: 17 },
                        repeat: -1,
                    },
                    {
                        key: "baby-ghoul-right-up",
                        frames: { start: 0, end: 5 },
                        repeat: -1,
                    },
                    {
                        key: "baby-ghoul-left-down",
                        frames: { start: 6, end: 11 },
                        repeat: -1,
                    },
                    {
                        key: "baby-ghoul-death",
                        frames: { start: 18, end: 21 },
                        repeat: 0,
                    },
                ],
            },
            {
                frame: "imp",
                frameWidth: 24,
                frameHeight: 30,
                animations: [
                    {
                        key: "imp-right-up",
                        frames: { start: 0, end: 5 },
                        repeat: -1,
                    },
                    {
                        key: "imp-left-down",
                        frames: { start: 6, end: 11 },
                        repeat: -1,
                    },
                    {
                        key: "imp-idle",
                        frames: { start: 0, end: 5 },
                        repeat: -1,
                    },
                    {
                        key: "imp-death",
                        frames: { start: 12, end: 15 },
                        repeat: 0,
                    },
                ],
            },
            {
                frame: "ghoul",
                frameWidth: 24,
                frameHeight: 32,
                animations: [
                    {
                        key: "ghoul-right-up",
                        frames: { start: 0, end: 5 },
                        repeat: -1,
                    },
                    {
                        key: "ghoul-left-down",
                        frames: { start: 6, end: 11 },
                        repeat: -1,
                    },
                    {
                        key: "ghoul-idle",
                        frames: { start: 0, end: 5 },
                        repeat: -1,
                    },
                    {
                        key: "ghoul-death",
                        frames: { start: 12, end: 16 },
                        repeat: 0,
                    },
                ],
            },
            {
                frame: "satyr",
                frameWidth: 24,
                frameHeight: 32,
                animations: [
                    {
                        key: "satyr-right-up",
                        frames: { start: 0, end: 5 },
                        repeat: -1,
                    },
                    {
                        key: "satyr-left-down",
                        frames: { start: 6, end: 11 },
                        repeat: -1,
                    },
                    {
                        key: "satyr-idle",
                        frames: { start: 0, end: 5 },
                        repeat: -1,
                    },
                    {
                        key: "satyr-death",
                        frames: { start: 12, end: 16 },
                        repeat: 0,
                    },
                ],
            },
            {
                frame: "egbert",
                frameWidth: 24,
                frameHeight: 30,
                animations: [
                    {
                        key: "egbert-right-up",
                        frames: { start: 0, end: 5 },
                        repeat: -1,
                    },
                    {
                        key: "egbert-left-down",
                        frames: { start: 6, end: 11 },
                        repeat: -1,
                    },
                    {
                        key: "egbert-idle",
                        frames: { start: 0, end: 5 },
                        repeat: -1,
                    },
                    {
                        key: "egbert-death",
                        frames: { start: 12, end: 15 },
                        repeat: 0,
                    },
                ],
            },
            {
                frame: "slime",
                frameWidth: 30,
                frameHeight: 32,
                animations: [
                    {
                        key: "slime-right-up",
                        frames: { start: 0, end: 3 },
                        repeat: -1,
                    },
                    {
                        key: "slime-left-down",
                        frames: { start: 4, end: 7 },
                        repeat: -1,
                    },
                    {
                        key: "slime-idle",
                        frames: { start: 0, end: 3 },
                        repeat: -1,
                    },
                    {
                        key: "slime-death",
                        frames: { start: 8, end: 11 },
                        repeat: 0,
                    },
                ],
            },
            {
                frame: "skeleton",
                frameWidth: 24,
                frameHeight: 32,
                animations: [
                    {
                        key: "skeleton-right-up",
                        frames: { start: 0, end: 5 },
                        repeat: -1,
                    },
                    {
                        key: "skeleton-left-down",
                        frames: { start: 6, end: 11 },
                        repeat: -1,
                    },
                    {
                        key: "skeleton-idle",
                        frames: { start: 0, end: 5 },
                        repeat: -1,
                    },
                    {
                        key: "skeleton-death",
                        frames: { start: 12, end: 16 },
                        repeat: 0,
                    },
                ],
            },
        ],
    };

    enemies.types.forEach((enemy) => {
        scene.textures.addSpriteSheetFromAtlas(enemy.frame, {
            atlas: enemies.atlas,
            frame: enemy.frame,
            frameWidth: enemy.frameWidth,
            frameHeight: enemy.frameHeight,
        });
        enemy.animations.forEach((animation) => {
            scene.anims.create({
                key: animation.key,
                frames: scene.anims.generateFrameNames(enemy.frame, animation.frames),
                frameRate: 12,
                repeat: animation.repeat,
            });
        });
    });

    // Phase 17 creatures (#621): same per-creature spritesheet and four core
    // animations as above, plus any spawn/attack/cast one-shots, laid out by
    // scripts/build-enemy-sheets.ts.
    BESTIARY_CREATURES.forEach((id) => {
        scene.textures.addSpriteSheetFromAtlas(id, {
            atlas: BESTIARY_ATLAS,
            frame: id,
            frameWidth: BESTIARY_FRAME_WIDTH,
            frameHeight: BESTIARY_FRAME_HEIGHT,
        });
        bestiaryAnimations(id).forEach((animation) => {
            scene.anims.create({
                key: animation.key,
                frames: scene.anims.generateFrameNames(id, animation.frames),
                frameRate: 12,
                repeat: animation.repeat,
            });
        });
    });
}
