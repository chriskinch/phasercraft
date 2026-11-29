import { SPELL_VALUES } from "@/lib/spellValues";
import Spell from "./Spell";
import Projectile from "@entities/Weapons/Projectile";
import targetVector from "@helpers/targetVector";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions, TargetType } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import type { GameSceneLike } from "@/types/scene";
import { multishotTargetCap, ricochetDamage } from "@/lib/augments";
import type { AugmentParams } from "@/types/augments";
import { playerAugments } from "@helpers/playerAugments";
import { spellSource } from "@entities/Enemy/events";

class Multishot extends Spell {
    public type: string;
    public range: number;
    public cap: number;

    constructor(config: SpellOptions) {
        const defaults = {
            name: "multishot",
            ...spellDefDefaults("Multishot"),
            type: "physical",
            range: 250,
            cap: SPELL_VALUES.Multishot.cap,
        };

        super({ ...defaults, ...config });
        this.type = "physical";
        this.range = 250;
        this.cap = SPELL_VALUES.Multishot.cap;
    }

    effect(target?: Enemy): void {
        if (target) {
            const value = this.setValue(SPELL_VALUES.Multishot.damage);
            target.hit({
                power: value.amount,
                type: this.type,
                crit: value.crit,
                source: spellSource(this.spellType),
            });
            // Read live: learned or swapped mid-run, it applies on the next arrow.
            const ricochet = this.augmentParams("ricochet");
            if (ricochet) this.ricochet(target, value, ricochet, [target], ricochet.bounces);
        }
    }

    // Ricochet: after landing, the arrow flies on to the nearest other living
    // enemy within `bounceRange` that this arrow has not hit, for a share of
    // the hit with the same crit roll. `hit` lists the enemies it has struck.
    private ricochet(
        from: Enemy,
        value: { amount: number; crit: boolean },
        params: AugmentParams<"ricochet">,
        hit: Enemy[],
        bouncesLeft: number
    ): void {
        if (bouncesLeft <= 0) return;
        const next = ((this.scene as GameSceneLike).enemies.getChildren() as Enemy[])
            .filter(
                (other) =>
                    !hit.includes(other) &&
                    other.alive &&
                    other.active &&
                    Math.hypot(other.x - from.x, other.y - from.y) <= params.bounceRange
            )
            .sort(
                (a, b) =>
                    Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y)
            )[0];
        if (!next) return;
        new Projectile({
            scene: this.scene,
            x: from.x,
            y: from.y,
            key: "multishot-effect",
            frame: 0,
            speed: 500,
            target: next,
            onImpact: (impacted) => {
                const struck = impacted as Enemy;
                struck.hit({
                    power: ricochetDamage(value.amount, params),
                    type: this.type,
                    crit: value.crit,
                    source: spellSource(this.spellType),
                });
                this.ricochet(struck, value, params, [...hit, struck], bouncesLeft - 1);
            },
        });
    }

    // Like Aimed Shot's castRange: with no enemy inside `range` the cast
    // does not trigger — no arrows, no resource spent, no cooldown.
    castSpell(target?: TargetType): void {
        if (this.enemiesInRange().length === 0) return;
        super.castSpell(target);
    }

    // The base cap plus Split Arrows' extra targets, read live from the
    // active passives so a swap applies on the next cast (shared with the card).
    targetCap(): number {
        return multishotTargetCap(playerAugments(), this.cap);
    }

    // Up to `cap` live enemies within `range`, nearest first.
    enemiesInRange(): Enemy[] {
        // getChildren(): `children.entries` stopped being an array in Phaser 4
        // (children is a plain array there), which made this scan throw.
        return ((this.scene as GameSceneLike).enemies.getChildren() as Enemy[])
            .filter((enemy: Enemy) => {
                enemy.vector = targetVector(this.player, enemy);
                return (enemy.vector?.range ?? 0) < this.range;
            })
            .sort(function (a: Enemy, b: Enemy) {
                return (a.vector?.range ?? 0) - (b.vector?.range ?? 0);
            })
            .slice(0, this.targetCap());
    }

    startAnimation(): void {
        const enemiesInRange = this.enemiesInRange();

        // One homing arrow per target; the damage lands on impact.
        enemiesInRange.forEach((enemy: Enemy) => {
            this.target = enemy;
            new Projectile({
                scene: this.scene,
                x: this.player.x,
                y: this.player.y - 10,
                key: "multishot-effect",
                frame: 0,
                speed: 500,
                target: enemy,
                onImpact: (impacted) => this.effect(impacted as Enemy),
            });
        });
    }
}

export default Multishot;
