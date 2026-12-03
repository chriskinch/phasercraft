import { SPELL_VALUES } from "@/lib/spellValues";
import { shatterguardAbsorbMultiplier, shatterguardBlastDamage } from "@/lib/augments";
import Spell from "./Spell";
import { spellDefDefaults } from "@/types/game";
import type { SpellOptions } from "@/types/game";
import type { AugmentParams } from "@/types/augments";
import type Player from "@entities/Player/Player";
import type Enemy from "@entities/Enemy/Enemy";
import type { GameSceneLike } from "@/types/scene";
import { spellSource } from "@entities/Enemy/events";
import targetVector from "@helpers/targetVector";

const BLAST_COLOUR = 0x8bc2f8;
const BLAST_MS = 400;

// One barrier layer raised on the shared shield. Damage the shield absorbs
// while it is up counts toward it, up to its own `portion`, so absorb by
// another shield source (Radiance, Judgement, Steadfast, Stonehide) never
// counts twice. `amount`, `remaining` (layers still to raise after this one)
// and `shatter` (Shatterguard's params) are fixed at the cast.
interface BarrierLayer {
    target: Player;
    amount: number;
    remaining: number;
    shatter: AugmentParams<"shatterguard"> | null;
    portion: number;
    absorbed: number;
}

class ManaShield extends Spell {
    public type: string;
    // The layer up now (none between casts); released in cleanup().
    private layer: BarrierLayer | null = null;
    // Shatterguard's blast rings while they play; destroyed in cleanup().
    private blasts: Phaser.GameObjects.Arc[] = [];

    constructor(config: SpellOptions) {
        const defaults = {
            name: "manashield",
            ...spellDefDefaults("ManaShield"),
            type: "magic",
            cooldownDelay: true,
            loop: true,
        };
        super({ ...defaults, ...config });
        this.setTint(0x8bc2f8).setAlpha(0.5);
        this.type = "magic";
    }

    // Augments are read live at the cast. Shatterguard's trade-off shrinks
    // every layer (×0.6) and arms its blast.
    effect(target: Player): void {
        this.setVisible(true);
        const value = this.setValue(SPELL_VALUES.ManaShield.shield);
        const shatter = this.augmentParams("shatterguard");
        const amount = value.amount * shatterguardAbsorbMultiplier(shatter);
        // Layered Ward (legendary): the shield holds extra charges, each a full
        // layer raised once the last one breaks.
        const charges = Math.max(1, this.augmentParams("layeredWard")?.charges ?? 1);
        this.raiseLayer(target, amount, charges - 1, shatter);
    }

    // Raise one layer on `target`'s shield; `remaining` more are raised one by
    // one as each breaks (a multi-charge barrier passes > 0).
    private raiseLayer(
        target: Player,
        amount: number,
        remaining: number,
        shatter: AugmentParams<"shatterguard"> | null
    ): void {
        const shield = target.shield;
        const before = shield.getValue();
        shield.adjustValue(amount);
        const portion = shield.getValue() - before;
        this.layer = { target, amount, remaining, shatter, portion, absorbed: 0 };
        shield.on("shield:absorbed", this.onAbsorbed, this);
        shield.once("shield:depleted", this.breakLayer, this);
    }

    // `Player.takeDamage` reports each absorb before the shield drops, so the
    // breaking hit is counted by the time "shield:depleted" fires.
    private onAbsorbed(amount: number): void {
        const layer = this.layer;
        if (layer) layer.absorbed = Math.min(layer.portion, layer.absorbed + amount);
    }

    // The shield ran out: the layer breaks. Shatterguard blasts what it
    // absorbed; then the next layer rises, or the barrier ends.
    private breakLayer(): void {
        const layer = this.releaseLayer();
        if (layer?.shatter) this.shatter(layer.absorbed, layer.shatter);
        if (layer && layer.remaining > 0)
            this.raiseLayer(layer.target, layer.amount, layer.remaining - 1, layer.shatter);
        else this.end();
    }

    // Detach the current layer's listeners and return it. Idempotent.
    private releaseLayer(): BarrierLayer | null {
        const layer = this.layer;
        this.layer = null;
        layer?.target.shield.off("shield:absorbed", this.onAbsorbed, this);
        layer?.target.shield.off("shield:depleted", this.breakLayer, this);
        return layer;
    }

    // Shatterguard: `blastPct` % of the absorbed damage hits every enemy within
    // `radiusPx` of the player (magic, no crit roll: the absorb already rolled).
    private shatter(absorbed: number, params: AugmentParams<"shatterguard">): void {
        const power = shatterguardBlastDamage(absorbed, params);
        if (!(power > 0)) return;
        const scene = this.scene as GameSceneLike;
        // Snapshot first: a lethal hit removes the enemy from the live group.
        const inRange = (scene.enemies.getChildren() as Enemy[]).filter(
            (enemy) =>
                !!enemy?.health &&
                enemy.active &&
                targetVector(this.player, enemy).range < params.radiusPx
        );
        for (const enemy of inRange) {
            if (!enemy.active) continue;
            enemy.hit({ power, type: "magic", crit: false, source: spellSource(this.spellType) });
        }
        this.playBlast(params.radiusPx);
    }

    // A barrier-blue ring bursting from the player out to the blast radius.
    private playBlast(radius: number): void {
        const ring = this.scene.add
            .circle(this.player.x, this.player.y, 4)
            .setStrokeStyle(4, BLAST_COLOUR, 1)
            .setFillStyle(BLAST_COLOUR, 0.25)
            .setDepth(this.player.y + 1);
        this.blasts.push(ring);
        this.scene.tweens.add({
            targets: ring,
            radius,
            alpha: 0,
            duration: BLAST_MS,
            onComplete: () => this.removeBlast(ring),
        });
    }

    private removeBlast(ring: Phaser.GameObjects.Arc): void {
        this.blasts = this.blasts.filter((r) => r !== ring);
        ring.destroy();
    }

    end(): void {
        this.cooldownTimer = this.setCooldown();
        this.monitorSpell();
        this.setVisible(false);
    }

    // Idempotent: runs on SHUTDOWN and on destroy.
    cleanup(): void {
        this.releaseLayer();
        for (const ring of this.blasts.splice(0)) {
            this.scene?.tweens.killTweensOf(ring);
            ring.destroy();
        }
        super.cleanup();
    }

    animationUpdate(): void {
        const centre = this.targetCentre();
        if (centre) this.setPosition(centre.x, centre.y);
    }
}

export default ManaShield;
