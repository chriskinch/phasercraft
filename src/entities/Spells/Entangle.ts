import store from "@store";
import { SPELL_VALUES, entangleHotTicks, scaledSpellValue } from "@/lib/spellValues";
import { levelFactor } from "@/lib/levelScaling";
import { spellDefDefaults } from "@/types/game";
import type { PlayerStats, SpellOptions, TargetType } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import { rootEnemy } from "@entities/Enemy/roots";
import { applyCC } from "@entities/Enemy/applyCC";
import type { GameSceneLike } from "@/types/scene";
import Spell from "./Spell";
import { healFromSpell } from "./spellHealAugments";
import { spellSource } from "@entities/Enemy/events";
import { playerEffectBonuses, playerEffectDuration } from "@helpers/playerEffectBonuses";

const RING_COLOUR = 0x6fbf5a;
const ROOT_COLOUR = 0x4a7a2e;
const RING_FADE_MS = 450;
const ROOT_BLADES = 5;

/**
 * Roots up to `cap` of the nearest living enemies around a ground point, hits
 * them for a fixed (non-crit) amount and heals the caster over time for each one
 * successfully rooted. Roots are owned by this spell through the shared enemy
 * root helper (#698); the heal is a single refreshable HoT, never stacked.
 */
class Entangle extends Spell {
    public type = "magic";
    // No placement ring while primed; it appears when the player taps ground or a mob.
    public hidePrimeRing = true;
    public duration: number;
    // Per-root, per-tick heal multiplier for the learned level (the `power` aspect).
    public healFactor = 1;
    // HoT ticks per cast: whole ticks with the effect-duration bonus.
    public hotTicks: number = SPELL_VALUES.Entangle.hotTicks;
    private releaseHot?: () => void;
    public hotTimer?: Phaser.Time.TimerEvent;
    public vfx: Phaser.GameObjects.Graphics[] = [];
    public vfxTweens: Phaser.Tweens.Tween[] = [];
    public vfxTimers: Phaser.Time.TimerEvent[] = [];

    constructor(config: SpellOptions) {
        super({
            name: "entangle",
            ...spellDefDefaults("Entangle"),
            aoeRadius: SPELL_VALUES.Entangle.radius,
            ...config,
        });
        this.hasAnimation = true;
        this.duration = SPELL_VALUES.Entangle.duration;
        this.applyLevel();
        // A dead player must not keep healing from a HoT started before death.
        this.scene.events.on("player:dead", this.clearHot, this);
    }

    applyLevel(): void {
        this.duration = playerEffectDuration(
            this.spellType,
            SPELL_VALUES.Entangle.duration,
            this.level
        );
        this.healFactor = levelFactor(this.spellType, "power", this.level);
        this.hotTicks = entangleHotTicks(this.level, playerEffectBonuses().durationPct);
    }

    // Player stats with banes (e.g. weaken) applied, as Spell.setValue reads them.
    private stats(): PlayerStats {
        return this.player.banes.modify(store.getState().game.stats);
    }

    effect(target: TargetType | undefined): void {
        const point = target && "x" in target && "y" in target ? target : undefined;
        if (!point) return;
        const x = point.x as number;
        const y = point.y as number;
        const radius = this.aoeRadius ?? SPELL_VALUES.Entangle.radius;
        const stats = this.stats();
        // Fixed by level: no level factor (spell undefined) and never a crit.
        const hit = scaledSpellValue(SPELL_VALUES.Entangle.hit, stats, undefined, this.level);

        const nearest = ((this.scene as GameSceneLike).enemies.getChildren() as Enemy[])
            .filter((enemy) => enemy.alive && enemy.active)
            .map((enemy) => ({ enemy, distance: Math.hypot(enemy.x - x, enemy.y - y) }))
            .filter(({ distance }) => distance <= radius)
            .sort((a, b) => a.distance - b.distance)
            .slice(0, SPELL_VALUES.Entangle.cap);

        const rooted: Enemy[] = [];
        for (const { enemy } of nearest) {
            enemy.hit({
                power: hit,
                type: this.type,
                crit: false,
                source: spellSource(this.spellType),
            });
            // A hit that kills ends the contribution: only survivors are rooted.
            if (!enemy.alive) continue;
            rootEnemy(enemy, this, this.duration);
            rooted.push(enemy);
        }

        this.showRoots(x, y, radius, rooted);
        this.startHot(rooted.length, stats);
    }

    // One HoT per caster: a new successful cast replaces it. Casting on nothing
    // leaves any running HoT alone.
    private startHot(contributors: number, stats: PlayerStats): void {
        if (!contributors) return;
        this.clearHot();
        const { hot, hotInterval } = SPELL_VALUES.Entangle;
        const { hotTicks } = this;
        const perTick =
            contributors *
            scaledSpellValue(hot, stats, this.spellType, this.level, playerEffectBonuses());
        let remaining = hotTicks;
        const start = () => {
            this.hotTimer?.remove();
            remaining = hotTicks;
            this.hotTimer = this.scene.time.addEvent({
                delay: hotInterval * 1000,
                repeat: hotTicks - 1,
                callback: () => {
                    healFromSpell(this, this.player, perTick, false);
                    if (--remaining === 0) this.clearHot();
                },
            });
        };
        start();
        this.releaseHot = this.player.boons.registerHot(start);
    }

    clearHot(): void {
        this.releaseHot?.();
        this.releaseHot = undefined;
        this.hotTimer?.remove();
        this.hotTimer = undefined;
    }

    // Spell calls this hook inside super(), before subclass fields exist; the
    // roots are drawn in showRoots() so there is no spritesheet to register.
    setAnimation(): void {}
    startAnimation(): void {}
    animationUpdate(): void {}

    // A ring marks the area; a tuft of thorny roots sits at each rooted enemy's
    // feet until its root wears off. World space, below the fixed mobile controls.
    showRoots(x: number, y: number, radius: number, rooted: Enemy[]): void {
        this.clearVfx();
        const ring = this.scene.add.graphics().setDepth(990);
        ring.lineStyle(3, RING_COLOUR, 0.9);
        ring.strokeCircle(x, y, radius);
        this.vfx.push(ring);
        this.vfxTweens.push(
            this.scene.tweens.add({ targets: ring, alpha: 0, duration: RING_FADE_MS })
        );

        if (!rooted.length) return;
        // One tuft per enemy, gone when that enemy's own root ends (a boss's is shorter).
        for (const enemy of rooted) {
            const tuft = this.scene.add.graphics().setDepth(990);
            tuft.lineStyle(3, ROOT_COLOUR, 1);
            for (let i = 0; i < ROOT_BLADES; i++) {
                const lean = (i - (ROOT_BLADES - 1) / 2) * 7;
                tuft.lineBetween(enemy.x + lean, enemy.y + 14, enemy.x + lean * 1.6, enemy.y - 6);
            }
            this.vfx.push(tuft);
            this.vfxTimers.push(
                this.scene.time.delayedCall(applyCC(enemy, this.duration) * 1000, () => {
                    tuft.destroy();
                    this.vfx = this.vfx.filter((graphic) => graphic !== tuft);
                })
            );
        }
    }

    clearVfx(): void {
        this.vfxTweens.forEach((tween) => tween.remove());
        this.vfxTweens = [];
        this.vfxTimers.forEach((timer) => timer.remove());
        this.vfxTimers = [];
        this.vfx.forEach((graphic) => graphic.destroy());
        this.vfx = [];
    }

    cleanup(): void {
        // After a destroy-first pass the scene is gone: everything was released.
        if (this.scene) this.scene.events.off("player:dead", this.clearHot, this);
        this.clearHot();
        this.clearVfx();
        super.cleanup();
    }
}

export default Entangle;
