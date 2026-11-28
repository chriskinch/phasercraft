import { SPELL_VALUES } from "@/lib/spellValues";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions } from "@/types/game";
import { spellSource } from "@entities/Enemy/events";
import type Enemy from "@entities/Enemy/Enemy";
import type { GameSceneLike } from "@/types/scene";
import { playSfx } from "@services/sfx";
import Spell from "./Spell";
import { healFromSpell } from "./spellHealAugments";

const FLAME_COLOUR = 0xffb02e;
const CORE_COLOUR = 0xfff3c4;
const DEPTH = 990;
// Perspective squash, matching the target reticle and enemy selection ring.
const SQUASH = 0.5;
const FEET_OFFSET = 12;
const FLASH_MS = 450;

/**
 * Instant self-cast: clears every bane on the player, heals (+25% per kind of bane
 * cleared, counted before clearing) and burns every enemy within `radius`
 * (pack-capped, as BattleStomp).
 */
class Absolution extends Spell {
    public type = "magic";
    public radius: number = SPELL_VALUES.Absolution.radius;
    public cap: number = SPELL_VALUES.Absolution.cap;
    public flashVfx: Phaser.GameObjects.Graphics[] = [];
    public flashTweens: Phaser.Tweens.Tween[] = [];

    constructor(config: SpellOptions) {
        super({
            name: "absolution",
            ...spellDefDefaults("Absolution"),
            aoeRadius: SPELL_VALUES.Absolution.radius,
            ...config,
        });
        this.hasAnimation = false;
    }

    effect(): void {
        const { banes } = this.player;
        // Read the count before clearing; clearing first also means a weaken on
        // the player no longer lowers this heal (setValue reads bane modifiers).
        const kinds = banes.activeKinds().length;
        banes.clearAll();

        const heal = this.setValue(SPELL_VALUES.Absolution.healing);
        healFromSpell(
            this,
            this.player,
            heal.amount * (1 + SPELL_VALUES.Absolution.baneBonus * kinds),
            heal.crit
        );

        this.burn();
        this.showFlash();
    }

    private burn(): void {
        const inside = ((this.scene as GameSceneLike).enemies.getChildren() as Enemy[]).filter(
            (enemy) =>
                enemy.alive &&
                enemy.active &&
                Math.hypot(enemy.x - this.player.x, enemy.y - this.player.y) <= this.radius
        );
        if (!inside.length) return;
        // Same pack cap as Whirlwind / BattleStomp: shrinks the hit above `cap` targets.
        const cap = this.cap / Math.max(this.cap, inside.length);
        const value = this.setValue(SPELL_VALUES.Absolution.damage);
        // Enemy.hit is the damage sink (what a player-damage hook observes).
        for (const enemy of inside) {
            enemy.hit({
                power: value.amount * cap,
                type: this.type,
                crit: value.crit,
                source: spellSource(this.spellType),
            });
        }
    }

    // A ring of sacred flame sweeps out to the radius and fades.
    private showFlash(): void {
        playSfx("explosion");
        const x = this.player.x;
        const y = this.player.y + FEET_OFFSET;
        const flash = this.scene.add.graphics({ x, y }).setDepth(DEPTH);
        flash.lineStyle(4, FLAME_COLOUR, 1);
        flash.strokeCircle(0, 0, this.radius);
        flash.fillStyle(FLAME_COLOUR, 0.3);
        flash.fillCircle(0, 0, this.radius);
        flash.fillStyle(CORE_COLOUR, 0.5);
        flash.fillCircle(0, 0, this.radius * 0.45);
        flash.setScale(0.2, 0.2 * SQUASH);
        this.flashVfx.push(flash);
        const tween = this.scene.tweens.add({
            targets: flash,
            scaleX: 1,
            scaleY: SQUASH,
            alpha: 0,
            duration: FLASH_MS,
            onComplete: () => {
                flash.destroy();
                this.flashVfx = this.flashVfx.filter((g) => g !== flash);
                this.flashTweens = this.flashTweens.filter((t) => t !== tween);
            },
        });
        this.flashTweens.push(tween);
    }

    // Spell calls these hooks inside super(), before subclass fields exist;
    // the VFX are drawn in showFlash(), so there is no spritesheet.
    setAnimation(): void {}
    startAnimation(): void {}
    animationUpdate(): void {}

    clearVfx(): void {
        this.flashTweens.forEach((tween) => tween.remove());
        this.flashTweens = [];
        this.flashVfx.forEach((graphic) => graphic.destroy());
        this.flashVfx = [];
    }

    // Idempotent: runs on SHUTDOWN and on destroy.
    cleanup(): void {
        this.clearVfx();
        super.cleanup();
    }
}

export default Absolution;
