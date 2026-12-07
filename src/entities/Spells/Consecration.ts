import { CONSECRATION_RADIUS, SPELL_VALUES } from "@/lib/spellValues";
import { consecrationRadius } from "@/lib/augments";
import { playerAugments } from "@helpers/playerAugments";
import { playerEffectDuration } from "@helpers/playerEffectBonuses";
import Spell from "./Spell";
import { healFromSpell } from "./spellHealAugments";
import { applyPassiveBurn } from "./spellHitAugments";
import AreaEffect from "../Weapons/AreaEffect";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions } from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import { spellSource } from "@entities/Enemy/events";

class Consecration extends Spell {
    public type: string;
    public range: number;
    public cap: number;
    public lifespan: number;
    public item!: AreaEffect;

    constructor(config: SpellOptions) {
        const defaults = {
            name: "consecration",
            ...spellDefDefaults("Consecration"),
            type: "magic",
            range: CONSECRATION_RADIUS,
            cap: 5,
            lifespan: SPELL_VALUES.Consecration.lifespan,
        };

        super({ ...defaults, ...config });

        this.hasAnimation = false;
        this.type = "magic";
        this.range = CONSECRATION_RADIUS;
        this.cap = 5;
        this.lifespan = SPELL_VALUES.Consecration.lifespan;
        this.applyLevel();
    }

    // The zone's lifespan takes the effect-duration bonus in whole ticks;
    // re-derived live (watchEffectDurations).
    applyLevel(): void {
        this.lifespan = playerEffectDuration(
            this.spellType,
            SPELL_VALUES.Consecration.lifespan,
            this.level,
            SPELL_VALUES.Consecration.interval,
            "lifespan"
        );
    }

    // Sanctified Ground / Hallowed Trail (read live at cast): the zone's radius.
    zoneRadius(): number {
        return consecrationRadius(playerAugments(), this.range);
    }

    areaEffect(): void {
        const radius = this.zoneRadius();
        // Hallowed Trail (read live at cast): the zone follows the player for
        // its lifespan; AreaEffect releases the per-frame listener on cleanup.
        const follow = this.hasAugment("hallowedTrail") ? this.player : undefined;
        this.item = new AreaEffect(
            this.scene,
            this.player.x,
            this.player.y + 14,
            this.lifespan,
            radius,
            { visualScale: radius / this.range, follow }
        );
        this.item.on("enemy:area:overlap", this.effect, this);
        this.item.on("player:area:overlap", this.playerEffect, this);
    }

    effect(target?: Enemy): void {
        if (target?.body) {
            const value = this.setValue(SPELL_VALUES.Consecration.damage);
            target.hit({
                power: value.amount * SPELL_VALUES.Consecration.damageMultiplier,
                type: this.type,
                source: spellSource(this.spellType),
            });
            // Sanctified Ground: each pulse burns an enemy inside the zone.
            // applyPassiveBurn skips an already-burning target (never
            // downgrades, never stacks), so it re-applies once the burn ends.
            const sanctified = this.augmentParams("sanctifiedGround");
            if (sanctified && target.alive) applyPassiveBurn(target, sanctified);
        } else {
            this.areaEffect();
        }
    }

    playerEffect(): void {
        const value = this.setValue(SPELL_VALUES.Consecration.healing);
        healFromSpell(this, this.player, value.amount);
    }

    // Override and remove the default spell animation functions.
    setAnimation(): void {}
    animationUpdate(): void {}
    startAnimation(): void {}
}

export default Consecration;
