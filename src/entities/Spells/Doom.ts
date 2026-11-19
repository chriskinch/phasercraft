import { GameObjects } from "phaser";
import store from "@store";
import { FONTS, pixelFontSize } from "@config/fonts";
import { SPELL_VALUES, scaledSpellValue } from "@/lib/spellValues";
import { spellDefDefaults, type SpellOptions, type TargetType } from "@/types/game";
import { ENEMY_KILLED, type DeathContext } from "@entities/Enemy/death";
import { spellSource } from "@entities/Enemy/events";
import type Enemy from "@entities/Enemy/Enemy";
import Spell from "./Spell";

// The `doom` effect outlives the delay by this much, so it is still on the
// enemy for the hit and, after a lethal one, for the death snapshot (#721).
// Doom removes it itself once the hit (or the death) has landed.
export const DOOM_GRACE_MS = 1000;

interface PendingDoom {
    label: GameObjects.BitmapText;
    timer?: Phaser.Time.TimerEvent;
    refund: number;
    expired: boolean;
    onDestroy(): void;
}

/** A source-owned delayed hit. Generic bane consumption cancels it and refunds the cost. */
class Doom extends Spell {
    public manualTarget = true;
    private pending = new Map<Enemy, PendingDoom>();

    constructor(config: SpellOptions) {
        super({ name: "doom", ...spellDefDefaults("Doom"), ...config });
        this.hasAnimation = false;
        this.scene.events.on(ENEMY_KILLED, this.onEnemyKilled, this);
    }

    effect(target: TargetType | undefined): void {
        const enemy = target as Enemy | undefined;
        if (!enemy?.alive || enemy.active === false || enemy.health.getValue() <= 0) return;
        // The normal cooldown exceeds the delay. Replacement still cancels the old
        // application safely if a loadout/dev action allows an early recast.
        this.finish(enemy, false);
        const label = this.scene.add
            .bitmapText(0, -55, FONTS.outline, "DOOM", pixelFontSize(2))
            .setOrigin(0.5)
            .setTint(0xbb88ff);
        enemy.add(label);
        const entry: PendingDoom = {
            label,
            refund: this.typedCost / 2,
            expired: false,
            onDestroy: () => this.finish(enemy, false),
        };
        this.pending.set(enemy, entry);
        enemy.once(GameObjects.Events.DESTROY, entry.onDestroy);
        // A debuff with no stat delta; consuming it cancels the hit and refunds.
        const delayMs = SPELL_VALUES.Doom.duration * 1000;
        enemy.effects.apply({
            id: "doom",
            source: this,
            durationMs: delayMs + DOOM_GRACE_MS,
            onConsumed: () => this.finish(enemy, true),
        });
        entry.timer = this.scene.time.delayedCall(delayMs, () => this.expire(enemy, entry));
    }

    private expire(enemy: Enemy, entry: PendingDoom): void {
        if (this.pending.get(enemy) !== entry || entry.expired) return;
        entry.expired = true;
        // Enemy.update observes zero health on a later frame. Preserve the paid
        // application until its death event, but never hit a zero-health target.
        if (enemy.alive && enemy.active !== false && enemy.health.getValue() <= 0) return;
        if (!enemy.alive || enemy.active === false || !enemy.effects.has("doom", this)) {
            this.finish(enemy, false);
            return;
        }
        const state = store.getState().game;
        const stats = this.player.banes.modify(state.stats);
        const crit = Math.random() * 100 < (state.base_stats.critical_chance ?? 0);
        const power = scaledSpellValue(SPELL_VALUES.Doom.damage, stats, this.spellType, this.level);
        enemy.hit({
            power: power * (crit ? 1.5 : 1),
            type: "magic",
            crit,
            source: spellSource(this.spellType),
        });
        if (this.pending.get(enemy) !== entry) return;
        if (!this.awaitingDeath(enemy)) this.finish(enemy, false);
    }

    private awaitingDeath(enemy: Enemy): boolean {
        return enemy.alive && enemy.active !== false && enemy.health.getValue() <= 0;
    }

    private onEnemyKilled(context: DeathContext): void {
        for (const enemy of this.pending.keys()) {
            if (enemy.uuid === context.id) {
                this.finish(enemy, true);
                return;
            }
        }
    }

    private finish(enemy: Enemy, refund: boolean): void {
        const entry = this.pending.get(enemy);
        if (!entry) return;
        // Remove bookkeeping before callbacks/resource events can reenter.
        this.pending.delete(enemy);
        enemy.off(GameObjects.Events.DESTROY, entry.onDestroy);
        entry.timer?.remove(false);
        enemy.effects?.remove({ id: "doom", source: this });
        entry.label.destroy();
        if (refund) this.player.resource.adjustValue(entry.refund);
    }

    cleanup(): void {
        this.scene?.events.off(ENEMY_KILLED, this.onEnemyKilled, this);
        for (const enemy of this.pending.keys()) this.finish(enemy, false);
        super.cleanup();
    }

    setAnimation(): void {}
    animationUpdate(): void {}
}

export default Doom;
