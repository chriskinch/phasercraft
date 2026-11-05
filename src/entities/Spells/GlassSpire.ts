import type { Scene } from "phaser";
import { SPELL_VALUES } from "@/lib/spellValues";
import { levelFactor } from "@/lib/levelScaling";
import { spellDefDefaults, type SpellOptions, type TargetType } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";
import type Enemy from "@entities/Enemy/Enemy";
import { spellSource } from "@entities/Enemy/events";
import Turret from "@entities/Construct/Turret";
import Spell from "./Spell";

const SPIRE = "glass-spire-construct";
const SHARD = "glass-spire-shard";

// Generated once per texture manager. The foot is the placement point; the
// narrow silhouette and bright facet keep the dark glass visible on terrain.
function ensureTextures(scene: Scene): void {
    if (scene.textures.exists(SPIRE)) return;
    const art = scene.make.graphics({ x: 0, y: 0 });
    art.fillStyle(0x241b38, 1);
    art.fillTriangle(2, 42, 13, 1, 24, 42);
    art.fillStyle(0x6f528e, 1);
    art.fillTriangle(13, 1, 13, 40, 24, 42);
    art.lineStyle(1, 0xc4a9ec, 1);
    art.lineBetween(13, 1, 24, 42);
    art.lineBetween(13, 1, 2, 42);
    art.fillStyle(0x49365f, 1);
    art.fillTriangle(0, 43, 6, 26, 10, 43);
    art.fillTriangle(18, 43, 23, 23, 28, 43);
    art.generateTexture(SPIRE, 28, 44);
    art.clear();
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
        this.item.setOrigin(0.5, 1);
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
