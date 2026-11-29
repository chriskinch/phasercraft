import { SPELL_VALUES } from "@/lib/spellValues";
import { chainOfLightJumps, judgementHeal } from "@/lib/augments";
import { playerAugments } from "@helpers/playerAugments";
import Spell from "./Spell";
import { healFromSpell } from "./spellHealAugments";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import type { GameSceneLike } from "@/types/scene";
import { spellSource } from "@entities/Enemy/events";

const BEAM_COLOUR = 0xffd27a;
const CORE_COLOUR = 0xffffff;
const BEAM_DEPTH = 990;
const BEAM_FADE_MS = 300;

type Point = { x: number; y: number };

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

class Smite extends Spell {
    public type: string;
    // Chain of Light beams and their fade tweens, released in cleanup().
    private beams: Phaser.GameObjects.Graphics[] = [];
    private beamTweens: Phaser.Tweens.Tween[] = [];

    constructor(config: SpellOptions) {
        const defaults = {
            name: "smite",
            ...spellDefDefaults("Smite"),
            type: "magic",
        };

        super({ ...defaults, ...config });
        this.type = "magic";
    }

    effect(target: Enemy): void {
        this.strike(target, 1);
        // Chain of Light: read live, so a swap applies on the next cast.
        const chain = chainOfLightJumps(playerAugments());
        if (!chain) return;
        const hit = new Set<Enemy>([target]);
        let from: Point = { x: target.x, y: target.y };
        for (let jump = 0; jump < chain.jumps; jump++) {
            const next = this.nearestUnhit(from, hit, chain.range);
            if (!next) break;
            hit.add(next);
            const to = { x: next.x, y: next.y };
            this.drawBeam(from, to);
            from = to;
            this.strike(next, chain.scale);
        }
    }

    // One Smite hit on `target` at `scale` of its damage and healing, each
    // with its own crit roll (a chained jump is its own strike).
    private strike(target: Enemy, scale: number): void {
        const value = this.setValue(SPELL_VALUES.Smite.damage);
        const heal = this.setValue(SPELL_VALUES.Smite.healing);
        // Judgement: read live. The heal is multiplied, and the overheal becomes
        // a shield (so every chained jump counts). One conversion: Radiance (same
        // school) shields first, Judgement only the remainder, up to its own cap.
        const judgement = judgementHeal(playerAugments());
        const shieldBefore = judgement ? this.player.shieldValue() : 0;
        const overheal = healFromSpell(
            this,
            this.player,
            heal.amount * scale * (judgement?.multiplier ?? 1),
            heal.crit
        );
        if (judgement && overheal > 0) {
            const converted = this.player.shieldValue() - shieldBefore;
            this.player.topUpShield(judgement.shieldMaxHpPct, overheal - converted);
        }
        target.hit({
            power: value.amount * scale,
            type: this.type,
            crit: value.crit,
            source: spellSource(this.spellType),
        });
    }

    // The nearest live enemy not yet hit within `range` of `from`, else null.
    private nearestUnhit(from: Point, hit: Set<Enemy>, range: number): Enemy | null {
        let best: Enemy | null = null;
        let bestDistance = range;
        for (const enemy of (this.scene as GameSceneLike).enemies.getChildren() as Enemy[]) {
            if (!enemy.alive || !enemy.active || hit.has(enemy)) continue;
            const d = distance(enemy, from);
            if (d <= bestDistance) {
                best = enemy;
                bestDistance = d;
            }
        }
        return best;
    }

    // A golden beam from `a` to `b` that fades out.
    private drawBeam(a: Point, b: Point): void {
        const beam = this.scene.add.graphics().setDepth(BEAM_DEPTH);
        for (const [width, colour] of [
            [5, BEAM_COLOUR],
            [2, CORE_COLOUR],
        ] as const) {
            beam.lineStyle(width, colour, 1);
            beam.lineBetween(a.x, a.y, b.x, b.y);
        }
        this.beams.push(beam);
        const tween = this.scene.tweens.add({
            targets: beam,
            alpha: 0,
            duration: BEAM_FADE_MS,
            onComplete: () => {
                beam.destroy();
                this.beams = this.beams.filter((g) => g !== beam);
                this.beamTweens = this.beamTweens.filter((t) => t !== tween);
            },
        });
        this.beamTweens.push(tween);
    }

    animationUpdate(): void {
        if (
            this.target &&
            typeof this.target === "object" &&
            "x" in this.target &&
            "y" in this.target
        ) {
            this.x = this.target.x as number;
            this.y = (this.target.y as number) - 40;
        }
    }

    // Idempotent: runs on SHUTDOWN and on destroy.
    cleanup(): void {
        this.beamTweens.splice(0).forEach((tween) => tween.remove());
        this.beams.splice(0).forEach((beam) => beam.destroy());
        super.cleanup();
    }
}

export default Smite;
