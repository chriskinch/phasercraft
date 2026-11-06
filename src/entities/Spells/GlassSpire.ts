import type { Scene } from "phaser";
import { SPELL_VALUES } from "@/lib/spellValues";
import { levelFactor } from "@/lib/levelScaling";
import { spellDefDefaults, type SpellOptions, type TargetType } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";
import type Enemy from "@entities/Enemy/Enemy";
import { spellSource } from "@entities/Enemy/events";
import Turret from "@entities/Construct/Turret";
import Spell from "./Spell";

import {
    GLASS_SPIRE_TEXTURE as SPIRE,
    GLASS_SPIRE_HOVER,
    GLASS_SPIRE_FRAME,
    GLASS_SPIRE_FRAME_RATE,
} from "@config/glassSpire";
const SHARD = "glass-spire-shard";

// The spire is a baked spritesheet; only its projectile uses a generated texture.
function ensureTextures(scene: Scene): void {
    if (scene.textures.exists(SHARD)) return;
    const art = scene.make.graphics({ x: 0, y: 0 });
    art.fillStyle(0xc4a9ec, 1);
    art.fillTriangle(0, 0, 12, 3, 0, 6);
    art.fillStyle(0x6f528e, 1);
    art.fillTriangle(0, 6, 12, 3, 3, 3);
    art.generateTexture(SHARD, 12, 6);
    art.destroy();
}

export default class GlassSpire extends Spell {
    public lifespan = SPELL_VALUES.GlassSpire.lifespan;
    public item?: Turret;

    constructor(config: SpellOptions) {
        super({ name: "glassspire", ...spellDefDefaults("GlassSpire"), ...config });
        this.hasAnimation = false;
        this.applyLevel();
    }

    applyLevel(): void {
        this.lifespan =
            SPELL_VALUES.GlassSpire.lifespan * levelFactor(this.spellType, "lifespan", this.level);
    }

    effect(target?: TargetType): void {
        if (!target || !("x" in target) || !("y" in target)) return;
        const scene = this.scene as GameSceneLike;
        if (!scene.constructs) return;
        ensureTextures(scene);
        if (!scene.anims.exists(GLASS_SPIRE_HOVER)) {
            scene.anims.create({
                key: GLASS_SPIRE_HOVER,
                frames: scene.anims.generateFrameNumbers(SPIRE, {
                    start: 0,
                    end: GLASS_SPIRE_FRAME.count - 1,
                }),
                frameRate: GLASS_SPIRE_FRAME_RATE,
                repeat: -1,
            });
        }
        this.item?.destroy();
        this.item = new Turret({
            scene,
            x: target.x,
            y: target.y,
            owner: this.player,
            constructs: scene.constructs,
            enemies: scene.enemies,
            key: SPIRE,
            lifespan: this.lifespan,
            range: SPELL_VALUES.GlassSpire.range,
            cadence: SPELL_VALUES.GlassSpire.interval * 1000,
            projectile: { key: SHARD, speed: 350 },
            onImpact: (enemy) => this.hitShard(enemy),
        });
        this.item.setOrigin(0.5, GLASS_SPIRE_FRAME.foot / GLASS_SPIRE_FRAME.height);
        this.item.play(GLASS_SPIRE_HOVER);
    }

    hitShard(enemy: Enemy): void {
        const value = this.setValue(SPELL_VALUES.GlassSpire.damage);
        enemy.hit({
            power: value.amount * (enemy.isRooted() ? SPELL_VALUES.GlassSpire.rootedMultiplier : 1),
            type: "magic",
            crit: value.crit,
            source: spellSource(this.spellType),
        });
    }

    cleanup(): void {
        this.item?.destroy();
        this.item = undefined;
        super.cleanup();
    }

    setAnimation(): void {}
    animationUpdate(): void {}
}
