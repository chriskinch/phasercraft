import { GameObjects, type Scene, type Time, type Tweens } from "phaser";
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
const FADE_MS = 250;
const SCALE = 2;
interface SpireVisual {
    item: Turret;
    tween?: Tweens.Tween;
    expiry?: Time.TimerEvent;
}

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
    public hideTargetReticle = true;
    private visual?: SpireVisual;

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
        this.releaseVisual();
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
            muzzle: { x: 0, y: -(GLASS_SPIRE_FRAME.foot - GLASS_SPIRE_FRAME.tip) * SCALE },
            onImpact: (enemy) => this.hitShard(enemy),
        });
        this.item.setOrigin(0.5, GLASS_SPIRE_FRAME.foot / GLASS_SPIRE_FRAME.height);
        // Integer scaling keeps each source pixel exactly 2×2 on the game canvas.
        this.item.setScale(SCALE);
        this.item.play(GLASS_SPIRE_HOVER);
        this.fadePlacement(this.item);
    }

    private fadePlacement(item: Turret): void {
        const visual: SpireVisual = { item };
        this.visual = visual;
        item.setAlpha(0);
        item.once(GameObjects.Events.DESTROY, () => {
            if (this.visual === visual) this.releaseVisual();
        });
        visual.tween = this.scene.tweens.add({
            targets: item,
            alpha: 1,
            duration: FADE_MS,
            onComplete: () => {
                visual.tween = undefined;
            },
        });
        // Finish the visual fade at the existing expiry: firing time, lifespan
        // and in-flight projectile cleanup retain the shared turret's rules.
        visual.expiry = this.scene.time.delayedCall(
            Math.max(0, this.lifespan * 1000 - FADE_MS),
            () => {
                visual.expiry = undefined;
                if (this.visual !== visual || !item.active) return;
                visual.tween?.remove();
                visual.tween = this.scene.tweens.add({
                    targets: item,
                    alpha: 0,
                    duration: FADE_MS,
                    onComplete: () => {
                        visual.tween = undefined;
                    },
                });
            }
        );
    }

    private releaseVisual(): void {
        const visual = this.visual;
        this.visual = undefined;
        if (!visual) return;
        visual.expiry?.remove();
        visual.expiry = undefined;
        visual.tween?.remove();
        visual.tween = undefined;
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
        this.releaseVisual();
        this.item?.destroy();
        this.item = undefined;
        super.cleanup();
    }

    setAnimation(): void {}
    animationUpdate(): void {}
}
