import { SPELL_VALUES } from "@/lib/spellValues";
import { swiftPrayerHealingMultiplier } from "@/lib/augments";
import { playerAugments } from "@helpers/playerAugments";
import Spell from "./Spell";
import { healFromSpell } from "./spellHealAugments";
import type { SpellHealTarget } from "./spellHealAugments";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions, TargetType } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import type { GameSceneLike } from "@/types/scene";
import { spellSource } from "@entities/Enemy/events";
import targetVector from "@helpers/targetVector";

const PULSE_COLOUR = 0xfff2b0;
const PULSE_MS = 400;

class Heal extends Spell {
    public type: string;
    // Overflow's expanding rings while they play; destroyed in cleanup().
    private pulses: Phaser.GameObjects.Arc[] = [];

    constructor(config: SpellOptions) {
        const defaults = {
            name: "heal",
            ...spellDefDefaults("Heal"),
            type: "heal",
            // Wind-up: interruptible by moving, taking a hit, or casting
            // something else; the resource is only charged on completion.
            castTime: 1,
        };

        super({ ...defaults, ...config });
        this.type = "heal";
    }

    // Swift Prayer: no wind-up (read live, so a swap applies on the next cast).
    windUpTime(): number {
        return this.hasAugment("swiftPrayer") ? 0 : (this.castTime ?? 0);
    }

    effect(target: TargetType): void {
        if (!target || !("health" in target)) return;
        const value = this.setValue(SPELL_VALUES.Heal.healing);
        // Swift Prayer's trade-off: the instant heal heals less.
        const amount = value.amount * swiftPrayerHealingMultiplier(playerAugments());
        const overheal = healFromSpell(
            this,
            target as SpellHealTarget,
            amount,
            value.crit,
            this.type
        );
        this.overflowPulse(overheal);
    }

    // Overflow (legendary, read live at cast): healing past max health pulses
    // `damagePct` % of the overheal as damage to every enemy within `radiusPx`
    // of the player. Only Heal's own overheal; no crit roll (already in the heal).
    private overflowPulse(overheal: number): void {
        const overflow = this.augmentParams("overflow");
        if (!overflow || !(overheal > 0)) return;
        const power = (overheal * overflow.damagePct) / 100;
        const scene = this.scene as GameSceneLike;
        // Snapshot first: a lethal hit removes the enemy from the live group.
        const inRange = (scene.enemies.getChildren() as Enemy[]).filter(
            (enemy) =>
                !!enemy?.health &&
                enemy.active &&
                targetVector(this.player, enemy).range < overflow.radiusPx
        );
        for (const enemy of inRange) {
            if (!enemy.active) continue;
            enemy.hit({
                power,
                type: "magic",
                crit: false,
                source: spellSource(this.spellType),
            });
        }
        this.playPulse(overflow.radiusPx);
    }

    // A golden ring expanding from the player to the pulse radius.
    private playPulse(radius: number): void {
        const ring = this.scene.add
            .circle(this.player.x, this.player.y, 4)
            .setStrokeStyle(2, PULSE_COLOUR, 1)
            .setDepth(this.player.y + 1);
        this.pulses.push(ring);
        this.scene.tweens.add({
            targets: ring,
            radius,
            alpha: 0,
            duration: PULSE_MS,
            onComplete: () => this.removePulse(ring),
        });
    }

    private removePulse(ring: Phaser.GameObjects.Arc): void {
        this.pulses = this.pulses.filter((r) => r !== ring);
        ring.destroy();
    }

    cleanup(): void {
        for (const ring of this.pulses.splice(0)) {
            this.scene?.tweens.killTweensOf(ring);
            ring.destroy();
        }
        super.cleanup();
    }

    animationUpdate(): void {
        if (
            this.target &&
            typeof this.target === "object" &&
            "x" in this.target &&
            "y" in this.target
        ) {
            this.x = this.target.x as number;
            this.y = this.target.y as number;
        }
    }
}

export default Heal;
