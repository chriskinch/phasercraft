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

    effect(target?: Enemy): void {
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

        enemiesInRange.forEach((target: Enemy) => {
            if (target && target.health) {
                target.hit({
                    power: value.amount * mod,
                    type: this.type,
                    crit: value.crit,
                    source: spellSource(this.spellType),
                });
            }
        });
    }

    powerCap(enemies: Enemy[]): number {
        const split = enemies.length < this.cap ? this.cap : enemies.length;
        const spread = this.cap / split;
        return spread;
    }

    animationUpdate(): void {
        this.x = this.player.x;
        this.y = this.player.y;
    }
}

export default Whirlwind;
