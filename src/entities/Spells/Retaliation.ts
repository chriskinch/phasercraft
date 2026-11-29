import { restartEffectTimer } from "@entities/UI/restartEffectTimer";
import { SPELL_VALUES } from "@/lib/spellValues";
import Boon from "./Boon";
import { spellDefDefaults } from "@/types/game";
import { levelFactor } from "@/lib/levelScaling";
import type { SpellOptions } from "@/types/game";
import type { EffectValue } from "@entities/UI/StatusEffects";
import type { IncomingDamage } from "@entities/Player/Player";
import { spellSource } from "@entities/Enemy/events";
import { applyPassiveBurn } from "./spellHitAugments";
import { playerBoonDuration } from "@helpers/playerEffectBonuses";
import targetVector from "@helpers/targetVector";
import type Enemy from "@entities/Enemy/Enemy";
import type { GameSceneLike } from "@/types/scene";

const NOVA_COLOUR = 0xff8c1a;
const NOVA_MS = 450;
const NOVA_FEET_OFFSET = 12;

// Fraction of melee damage taken that is reflected at the attacker, and removed from the hit (L1).
const BASE_REFLECT = SPELL_VALUES.Retaliation.reflect;

class Retaliation extends Boon {
    public type: string;
    public duration: number;
    // No stat modifiers: the boon only marks the active window.
    public value: Record<string, EffectValue> = {};
    public reflect: number;
    public timer?: Phaser.Time.TimerEvent;
    // Whether the "player:damaged" listener is registered.
    private listening = false;
    private baseDuration!: number;
    // Vengeance: damage stored from reflected hits, released as a nova when the boon ends.
    private stored = 0;
    private novaRings: Phaser.GameObjects.Arc[] = [];

    constructor(config: SpellOptions) {
        const defaults = {
            name: "retaliation",
            ...spellDefDefaults("Retaliation"),
            type: "physical",
            duration: SPELL_VALUES.Retaliation.duration,
            value: {},
        };

        super({ ...defaults, ...config });

        this.hasAnimation = false;
        this.type = "physical";
        this.duration = SPELL_VALUES.Retaliation.duration;
        this.reflect = BASE_REFLECT;
        this.baseDuration = this.duration;
        this.applyLevel();
    }

    applyLevel(): void {
        this.duration = playerBoonDuration(this.spellType, this.baseDuration, this.level);
        this.reflect = BASE_REFLECT * levelFactor(this.spellType, "reflect", this.level);
    }

    refreshDuration(): void {
        restartEffectTimer(this.timer);
    }

    effect(): void {
        this.player.boons.addEffect(this);
        this.player.hero.setTint(0x6699ff);

        if (!this.listening) {
            this.scene.events.on("player:damaged", this.counter, this);
            this.listening = true;
        }

        this.timer?.remove();
        this.timer = this.scene.time.addEvent({
            delay: this.duration * 1000 + 1, // Extra ms to ensure effect is over before clearing
            callback: this.clearEffect,
            callbackScope: this,
        });
    }

    // Any enemy attack (melee or ranged): reflect a share of the damage and
    // take that much less.
    counter(incoming: IncomingDamage): void {
        const { attacker } = incoming;
        if (!attacker?.alive) return;
        const power = Math.min(incoming.damage, Math.ceil(incoming.damage * this.reflect));
        if (power <= 0) return;
        incoming.damage -= power;
        attacker.hit({ power, type: "physical", source: spellSource(this.spellType) });
        // Burning Retort: the reflected hit also burns (never downgrades a burn).
        const burn = this.augmentParams("burningRetort");
        if (burn && attacker.alive) applyPassiveBurn(attacker, burn);
        // Vengeance: store a share of the reflected damage (reflection still happens now).
        const vengeance = this.augmentParams("vengeance");
        if (vengeance) this.stored += power * (vengeance.storePct / 100);
    }

    private stopListening(): void {
        if (!this.listening) return;
        this.scene.events.off("player:damaged", this.counter, this);
        this.listening = false;
    }

    // Vengeance: release the stored damage around the player. Read live: if the
    // augment was swapped out meanwhile the store is simply dropped. No nova if the
    // player is dead.
    private releaseNova(): void {
        const total = this.stored;
        this.stored = 0;
        const vengeance = this.augmentParams("vengeance");
        if (!vengeance || total <= 0 || !this.player.alive) return;
        // Snapshot targets first: a lethal hit removes the enemy from the live group.
        const targets = (
            [...(this.scene as GameSceneLike).enemies.getChildren()] as Enemy[]
        ).filter((enemy) => {
            if (!enemy?.alive) return false;
            enemy.vector = targetVector(this.player, enemy);
            const range = enemy.vector?.range;
            return !!range && range < vengeance.novaRadius;
        });
        for (const enemy of targets) {
            enemy.hit({ power: total, type: "physical", source: spellSource(this.spellType) });
        }
        this.playNovaVfx(vengeance.novaRadius);
    }

    private playNovaVfx(radius: number): void {
        const ring = this.scene.add
            .circle(this.player.x, this.player.y + NOVA_FEET_OFFSET, radius)
            .setStrokeStyle(3, NOVA_COLOUR)
            .setFillStyle(NOVA_COLOUR, 0.25)
            .setScale(0.1);
        this.novaRings.push(ring);
        this.scene.tweens.add({
            targets: ring,
            scale: 1,
            alpha: 0,
            duration: NOVA_MS,
            onComplete: () => {
                this.novaRings = this.novaRings.filter((r) => r !== ring);
                ring.destroy();
            },
        });
    }

    clearEffect(): void {
        this.timer = undefined;
        this.releaseNova();
        this.stopListening();
        if (!this.player.boons.contains(this)) this.player.hero.clearTint();
    }

    cleanup(): void {
        this.timer?.remove();
        this.timer = undefined;
        this.stopListening();
        this.stored = 0;
        for (const ring of this.novaRings.splice(0)) {
            this.scene.tweens?.killTweensOf(ring);
            ring.destroy();
        }
        super.cleanup();
    }

    setAnimation(): void {}
    animationUpdate(): void {}
}

export default Retaliation;
