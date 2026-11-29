import { SPELL_VALUES } from "@/lib/spellValues";
import Spell from "./Spell";
import targetVector from "@helpers/targetVector";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import type { GameSceneLike } from "@/types/scene";
import { spellSource } from "@entities/Enemy/events";
class Whirlwind extends Spell {
    public type: string;
    public range: number;
    public cap: number;
    // Cyclone's pending follow-up spins, one timer per cast (a recast inside
    // the window runs its own); removed in cleanup().
    private spinTimers: Phaser.Time.TimerEvent[] = [];

    constructor(config: SpellOptions) {
        const defaults = {
            name: "whirlwind",
            ...spellDefDefaults("Whirlwind"),
            type: "physical",
            range: 120,
            cap: SPELL_VALUES.Whirlwind.cap,
        };

        super({ ...defaults, ...config });

        this.setScale(2);
        this.type = "physical";
        this.range = 120;
        this.cap = SPELL_VALUES.Whirlwind.cap;
    }

    effect(): void {
        this.spin();
        // Cyclone (legendary augment, read live at cast): the cast spins
        // `spins` times, evenly spaced, the first now and the last
        // `durationSec` later. Each spin re-scans and hits like the first; the
        // extra spins are hits, not casts: no cost, cooldown or "spell:cast"
        // (so cast hooks such as Leyline's cut fire once).
        const cyclone = this.augmentParams("cyclone");
        if (!cyclone || cyclone.spins <= 1) return;
        const timer = this.scene.time.addEvent({
            delay: (cyclone.durationSec * 1000) / (cyclone.spins - 1),
            repeat: cyclone.spins - 2,
            callback: () => {
                if (timer.getRepeatCount() === 0) this.dropSpinTimer(timer);
                if (!this.player.alive) return;
                this.spin();
                if (this.hasAnimation) this.startAnimation();
            },
        });
        this.spinTimers.push(timer);
    }

    // One spin: hits every enemy in range now (one crit roll per spin).
    spin(): void {
        // getChildren(): `children.entries` stopped being an array in Phaser 4
        // (children is a plain array there), which made this scan throw.
        const enemiesInRange = ((this.scene as GameSceneLike).enemies.getChildren() as Enemy[])
            .filter((enemy: Enemy) => {
                enemy.vector = targetVector(this.player, enemy);
                if (enemy?.vector?.range && enemy.vector.range < this.range) return enemy;
                return null;
            })
            .sort(function (a: Enemy, b: Enemy) {
                return (a.vector?.range ?? 0) - (b.vector?.range ?? 0);
            });

        // Modified if more the cap. This ensure that the spell is not massively overpowered.
        // TODO: Abstract this capping functionality out as many spells might use.
        const mod = this.powerCap(enemiesInRange);
        const value = this.setValue(SPELL_VALUES.Whirlwind.damage);
        // Lacerate (legendary, read live): every hit adds a stack of the shared
        // enemy bleed (`group` stacking); with Cyclone, each spin is a hit.
        const lacerate = this.augmentParams("lacerate");

        enemiesInRange.forEach((target: Enemy) => {
            if (target && target.health) {
                target.hit({
                    power: value.amount * mod,
                    type: this.type,
                    crit: value.crit,
                    source: spellSource(this.spellType),
                });
                if (lacerate) this.lacerate(target, lacerate.maxStacks);
            }
        });
    }

    // One bleed stack on a hit target, up to the augment's cap (the enemy bleed
    // def's own cap bounds it too). Banes ignores a target the hit just killed.
    private lacerate(target: Enemy, maxStacks: number): void {
        const stacks = target.banes
            .dots()
            .find((dot) => dot.kind === "bleed" && dot.source === "player")?.stacks;
        if ((stacks ?? 0) >= maxStacks) return;
        target.banes.applyDot({ kind: "bleed", source: "player" });
    }

    powerCap(enemies: Enemy[]): number {
        const split = enemies.length < this.cap ? this.cap : enemies.length;
        const spread = this.cap / split;
        return spread;
    }

    private dropSpinTimer(timer: Phaser.Time.TimerEvent): void {
        this.spinTimers = this.spinTimers.filter((t) => t !== timer);
    }

    cleanup(): void {
        for (const timer of this.spinTimers.splice(0)) timer.remove();
        super.cleanup();
    }

    animationUpdate(): void {
        this.x = this.player.x;
        this.y = this.player.y;
    }
}

export default Whirlwind;
