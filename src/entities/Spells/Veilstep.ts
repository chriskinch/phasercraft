import { restartEffectTimer } from "@entities/UI/restartEffectTimer";
import { SPELL_VALUES } from "@/lib/spellValues";
import { levelFactor } from "@/lib/levelScaling";
import { spellDefDefaults, type SpellOptions, type TargetType } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";
import type Enemy from "@entities/Enemy/Enemy";
import type Player from "@entities/Player/Player";
import { PLAYER_WEAPON_ATTACK, type PlayerWeaponAttack } from "@entities/Player/events";
import type { EffectValue } from "@entities/UI/StatusEffects";
import Boon from "./Boon";
import { veilstepStrikeModifiers } from "./veilstepStrike";
import { spawnDirection } from "@helpers/spawnGeometry";
import { SPAWN_CONE_HALF_ANGLE_DEG, SPAWN_MOVING_SPEED } from "@config/area";

class Veilstep extends Boon {
    public duration = SPELL_VALUES.Veilstep.duration;
    public minCastRange = SPELL_VALUES.Veilstep.minRange;
    public autoTargetPriority = "lowest-health" as const;
    public value: Record<string, EffectValue> = {};
    private expiry?: Phaser.Time.TimerEvent;
    private empowerEvents?: Phaser.Events.EventEmitter;
    private rune?: Phaser.GameObjects.Graphics;
    private cast?: object;

    constructor(config: SpellOptions) {
        super({ name: "veilstep", ...spellDefDefaults("Veilstep"), ...config });
        this.hasAnimation = false;
        this.applyLevel();
    }

    applyLevel(): void {
        this.duration =
            SPELL_VALUES.Veilstep.duration * levelFactor(this.spellType, "duration", this.level);
    }

    // Fail closed before Spell.castSpell can pay resources or start a cooldown.
    castSpell(target?: TargetType): void {
        if (!this.landing(target)) return;
        super.castSpell(target);
    }

    canAutoSelect(target: { x: number; y: number }): boolean {
        const direction = spawnDirection(
            this.player.body.velocity ?? { x: 0, y: 0 },
            SPAWN_MOVING_SPEED
        );
        if (direction) {
            const dx = target.x - this.player.x;
            const dy = target.y - this.player.y;
            const angle = Math.atan2(
                direction.x * dy - direction.y * dx,
                direction.x * dx + direction.y * dy
            );
            if (Math.abs(angle) > (SPAWN_CONE_HALF_ANGLE_DEG * Math.PI) / 180) return false;
        }
        return this.landing(target as Enemy) !== null;
    }

    private landing(target: TargetType | undefined): { x: number; y: number } | null {
        const enemy = target as Enemy | undefined;
        const navigation = (this.scene as GameSceneLike).navigation;
        if (!enemy?.alive || enemy.active === false || !navigation) return null;
        const dx = enemy.x - this.player.x;
        const dy = enemy.y - this.player.y;
        const distance = Math.hypot(dx, dy);
        if (
            !Number.isFinite(distance) ||
            distance < this.minCastRange ||
            distance > (this.castRange ?? 0)
        )
            return null;
        const point = {
            x: enemy.x + (dx / distance) * SPELL_VALUES.Veilstep.rearOffset,
            y: enemy.y + (dy / distance) * SPELL_VALUES.Veilstep.rearOffset,
        };
        const body = this.player.body;
        body.updateFromGameObject();
        const footprint = {
            x: body.x - this.player.x,
            y: body.y - this.player.y,
            width: body.width,
            height: body.height,
        };
        if (footprint.width <= 0 || footprint.height <= 0) return null;
        // The zero-length sweep validates the full landing body, including bounds;
        // the second sweep forbids teleporting through walls or corner-cutting.
        return navigation.firstHit(point, point, footprint) === 1 &&
            navigation.firstHit(this.player, point, footprint) === 1
            ? point
            : null;
    }

    refreshDuration(): void {
        restartEffectTimer(this.expiry);
    }

    effect(target: TargetType | undefined): void {
        const point = this.landing(target);
        if (!point) return;
        this.endEmpower();
        this.player.idle();
        this.player.destination = { x: null, y: null };
        this.player.body.reset(point.x, point.y);
        this.player.boons.addEffect(this);
        const cast = {};
        this.cast = cast;
        this.empowerEvents = this.scene.events;
        this.empowerEvents.on(PLAYER_WEAPON_ATTACK, this.snapshot, this);
        this.empowerEvents.on("player:attack", this.consume, this);
        this.empowerEvents.once("player:dead", this.endEmpower, this);
        this.expiry = this.scene.time.delayedCall(this.duration * 1000, () => {
            if (this.cast === cast) this.endEmpower();
        });
        const rune = this.scene.add.graphics();
        rune.lineStyle(2, 0x9966cc, 0.85);
        rune.strokeEllipse(0, 0, 24, 10);
        rune.lineBetween(-8, 0, 0, -8);
        rune.lineBetween(0, -8, 8, 0);
        rune.setDepth(1001);
        this.player.add(rune);
        this.rune = rune;
    }

    private snapshot(attack: PlayerWeaponAttack): void {
        if (attack.player !== this.player || !this.cast) return;
        const baseCritChance = this.player.stats.critical_chance ?? 0;
        // Keep the callback independent of this boon: projectiles may land after
        // it expires, is consumed at launch, or the player recasts it.
        attack.prepareHit = (enemy, hit) => {
            const banes = enemy.banes?.consumeAll() ?? 0;
            const bonus = veilstepStrikeModifiers(baseCritChance, banes);
            hit.crit = Math.random() * 100 < bonus.critChance;
            hit.damageMultiplier *= bonus.damageMultiplier;
        };
    }

    private consume(player: Player): void {
        if (player === this.player) this.endEmpower();
    }

    endEmpower(): void {
        this.cast = undefined;
        this.expiry?.remove();
        this.expiry = undefined;
        this.empowerEvents?.off(PLAYER_WEAPON_ATTACK, this.snapshot, this);
        this.empowerEvents?.off("player:attack", this.consume, this);
        this.empowerEvents?.off("player:dead", this.endEmpower, this);
        this.empowerEvents = undefined;
        this.rune?.destroy();
        this.rune = undefined;
        this.player.boons.timers[this.name]?.remove();
        delete this.player.boons.timers[this.name];
        if (this.player.boons.contains(this)) this.player.boons.removeEffect(this);
    }

    cleanup(): void {
        this.endEmpower();
        super.cleanup();
    }

    setAnimation(): void {}
    animationUpdate(): void {}
}

export default Veilstep;
