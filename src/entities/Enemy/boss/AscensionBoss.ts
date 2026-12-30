import type { Scene } from "phaser";
import Enemy from "@entities/Enemy/Enemy";
import { TRIAL_BOSS } from "@config/trialBoss";
import { ASCENSION_LEVEL } from "@/config/classes";
import type { EnemyOptions } from "@/types/game";
import { attachTrialNuke, type TrialNukeHandle } from "./trialNuke";

// Same 4×4 grid as the player sheets (Player.createAnimations): walk right,
// walk left, idle, death. Keys follow animationKeys() so Enemy/Monster play them.
const BOSS_ANIMATIONS = [
    { suffix: "right-up", start: 0, end: 3, repeat: -1 },
    { suffix: "left-down", start: 4, end: 7, repeat: -1 },
    { suffix: "idle", start: 8, end: 11, repeat: -1 },
    { suffix: "death", start: 12, end: 15, repeat: 0 },
] as const;

/** Registers the boss's animations once per game (the AnimationManager is global). */
export function createBossAnimations(scene: Scene, key: string = TRIAL_BOSS.texture): void {
    for (const { suffix, start, end, repeat } of BOSS_ANIMATIONS) {
        const animKey = `${key}-${suffix}`;
        if (scene.anims.exists(animKey)) continue;
        scene.anims.create({
            key: animKey,
            frames: scene.anims.generateFrameNumbers(key, { start, end }),
            frameRate: 8,
            repeat,
        });
    }
}

type BossOptions = Pick<EnemyOptions, "scene" | "x" | "y" | "target" | "active_group">;

/**
 * The ascension trial boss (docs/specs/ascension.md, step 6): an Enemy with
 * TRIAL_BOSS's stats, drawn at TRIAL_BOSS.scale, carrying the charging nuke.
 * No loot and no XP: the trial's reward is the ascension itself.
 */
class AscensionBoss extends Enemy {
    override get cc_duration_mult(): number {
        return 0.5;
    }

    override get boss(): boolean {
        return true;
    }

    public nuke: TrialNukeHandle | null = null;

    constructor(config: BossOptions) {
        const { damage, speed, range, attack_speed, health_max, health_regen_rate } = TRIAL_BOSS;
        super({
            ...config,
            key: TRIAL_BOSS.texture,
            type: "Melee",
            attributes: { damage, speed, range, attack_speed, health_max, health_regen_rate },
            loot_table: [],
            coin_multiplier: 0,
            aggro_radius: TRIAL_BOSS.aggro_radius,
            difficulty: TRIAL_BOSS.difficulty,
        });
        this.setScale(TRIAL_BOSS.scale);
        this.xp = 0;
        // Its stats keep their own tuning; its label reads the ascension level (#1153).
        this.level = ASCENSION_LEVEL;
        this.level_label.setText(`Lv ${this.level}`);
        // After the scale: the telegraph sizes itself in world px.
        this.nuke = attachTrialNuke(this);
    }

    update(time: number, delta: number): void {
        super.update(time, delta);
        this.nuke?.update();
    }

    cleanup(): void {
        this.nuke?.cleanup();
        this.nuke = null;
        super.cleanup();
    }
}

export default AscensionBoss;
