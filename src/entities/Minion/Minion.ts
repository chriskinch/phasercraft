import { Events as PhaserEvents, GameObjects, Math as PhaserMath, Physics, Scenes } from "phaser";
import type { Scene } from "phaser";
import Health from "@entities/Resources/Health";
import Monster from "@entities/Enemy/Monster";
import { animationKeys } from "@entities/Enemy/animationKeys";
import Weapon from "@entities/Weapon";
import Projectile from "@entities/Weapons/Projectile";
import { playSfx } from "@services/sfx";
import type Enemy from "@entities/Enemy/Enemy";
import type { GameSceneLike } from "@/types/scene";

// Every minion carries this tag; sources add their own (e.g. "undead").
export const MINION_TAG = "minion";

// Behaviour defaults (world px) when a source does not set its own.
export const MINION_DEFAULTS = {
    // Picks the nearest enemy within this distance of itself.
    aggro_radius: 200,
    // Trails this far behind the player.
    follow_distance: 40,
    // Further than this from the player, it drops its target and runs back
    // until it is within half this distance again.
    leash_radius: 300,
    // Further than this (stuck, or left behind off screen), it reappears
    // behind the player.
    teleport_radius: 800,
} as const;

// Close enough to its trailing point to stand still (px), so it does not jitter.
const ARRIVE_SLACK = 8;
// The corpse fades out over this long, then is destroyed.
const DEATH_FADE_MS = 1000;
// Formation: each further minion trails this much (radians) further round the
// player than the last, alternating sides.
const FORMATION_STEP = 0.5;

export type MinionCombatType = "melee" | "ranged";

export interface MinionStats {
    // Damage per attack.
    damage: number;
    health_max: number;
    // Move speed (px/s).
    speed: number;
    // Seconds between attacks.
    attack_speed: number;
    // Attack reach (px).
    range: number;
}

export interface MinionProjectile {
    key: string;
    frame?: string | number;
    speed: number;
}

/**
 * One minion as its summon source defines it. Stats come resolved: the source
 * scales them from its owner and spell level before summoning.
 */
export interface MinionDefinition {
    // The summon source (cap bookkeeping); also one of the minion's tags.
    source: string;
    // Monster sprite/animation key (idle, walk, death; see animationKeys).
    key: string;
    stats: MinionStats;
    // Extra tags for spells that look minions up (MINION_TAG and `source` are implied).
    tags?: readonly string[];
    combat_type?: MinionCombatType;
    // Ranged minions fire this; melee ones swing.
    projectile?: MinionProjectile;
    // Draws the sprite (only) this many times over: never the body (#631).
    sprite_scale?: number;
    // Lifespan in seconds; null/omitted = unlimited (no timer: lives until it
    // is killed, replaced, or the scene ends).
    duration?: number | null;
    // Runs on every hit this minion lands (e.g. applies a bane via enemy.banes).
    onHit?: (enemy: Enemy, minion: Minion) => void;
    aggro_radius?: number;
    follow_distance?: number;
    leash_radius?: number;
    teleport_radius?: number;
}

export interface MinionOptions extends MinionDefinition {
    scene: Scene;
    x: number;
    y: number;
    // Formation slot (0 = straight behind the player).
    slot?: number;
}

type Point = { x: number; y: number };

/**
 * An allied creature that fights for the player (#731). Trails the player,
 * attacks the player's selected enemy (else the nearest one it sees), runs
 * back when leashed, and dies when its health runs out. Spawned through
 * `Allies.summon`, which enforces the per-source cap and owns the colliders.
 */
class Minion extends GameObjects.Container {
    public monster: Monster;
    public health: Health;
    public weapon: Weapon;
    public body!: Physics.Arcade.Body;
    public source: string;
    public tags: ReadonlySet<string>;
    public stats: MinionStats;
    public combat_type: MinionCombatType;
    public alive = true;
    public target: Enemy | null = null;
    public returning = false;
    public attack_ready = true;
    // Spawn order, set by Allies: lower = older (replace-oldest).
    public order = 0;
    public slot: number;
    public lifespan_timer: Phaser.Time.TimerEvent | null = null;
    public attack_timer: Phaser.Time.TimerEvent | null = null;
    public fade: Phaser.Tweens.Tween | null = null;
    // Unit vector from the player towards where the minion trails.
    public trail: Point;
    public readonly aggro_radius: number;
    public readonly follow_distance: number;
    public readonly leash_radius: number;
    public readonly teleport_radius: number;
    private projectile?: MinionProjectile;
    private onHit?: (enemy: Enemy, minion: Minion) => void;
    // Captured: cleanup() can run on SHUTDOWN after `this.scene` is cleared.
    private scene_events: PhaserEvents.EventEmitter;
    private cleaned = false;

    constructor(config: MinionOptions) {
        super(config.scene, config.x, config.y);
        const { scene } = config;

        this.source = config.source;
        this.tags = new Set([MINION_TAG, config.source, ...(config.tags ?? [])]);
        this.stats = { ...config.stats };
        this.combat_type = config.combat_type ?? "melee";
        this.projectile = config.projectile;
        this.onHit = config.onHit;
        this.slot = config.slot ?? 0;
        this.aggro_radius = config.aggro_radius ?? MINION_DEFAULTS.aggro_radius;
        this.follow_distance = config.follow_distance ?? MINION_DEFAULTS.follow_distance;
        this.leash_radius = config.leash_radius ?? MINION_DEFAULTS.leash_radius;
        this.teleport_radius = config.teleport_radius ?? MINION_DEFAULTS.teleport_radius;
        this.trail = this.trailFrom((scene as GameSceneLike).player, config);

        this.monster = new Monster({ scene, key: config.key, x: 0, y: 0, target: null });
        this.add(this.monster);
        this.setSize(this.monster.width, this.monster.height);
        scene.physics.world.enable(this);
        scene.add.existing(this);
        this.body.collideWorldBounds = true;
        this.body.setFriction(0, 0).setBounce(0.2);

        this.health = new Health({
            container: this,
            scene,
            x: -14,
            y: -30,
            health_max: this.stats.health_max,
            health_value: this.stats.health_max,
            health_regen_rate: 0,
            health_regen_value: 0,
        });
        this.add(this.health);

        // Sprite only, grown up from its feet (as Enemy.scaleSprite).
        const scale = config.sprite_scale ?? 1;
        if (scale !== 1) {
            this.monster.setScale(scale);
            this.monster.y = (this.monster.height * (1 - scale)) / 2;
        }

        this.weapon = new Weapon({ scene, key: "weapon-swooch" });
        this.add(this.weapon);

        this.startLifespan(config.duration);

        this.scene_events = scene.events;
        this.once(GameObjects.Events.DESTROY, this.cleanup, this);
        this.scene_events.once(Scenes.Events.SHUTDOWN, this.cleanup, this);
    }

    /**
     * A timed minion expires `duration` seconds from now (scene clock, so
     * pause-aware). Unlimited (null/undefined): no timer at all.
     */
    startLifespan(duration: number | null | undefined): void {
        if (duration == null) return;
        this.lifespan_timer = this.scene.time.delayedCall(duration * 1000, this.expire, [], this);
    }

    hasTag(tag: string): boolean {
        return this.tags.has(tag);
    }

    update(): void {
        if (!this.alive) return;
        const scene = this.scene as GameSceneLike;
        const player = scene.player;
        if (!player) return;

        const to_player = PhaserMath.Distance.BetweenPoints(this, player);
        if (to_player > this.teleport_radius) {
            this.teleportBehind(player);
            this.returning = false;
        } else if (to_player > this.leash_radius) {
            this.returning = true;
        } else if (this.returning && to_player <= this.leash_radius / 2) {
            this.returning = false;
        }

        this.target = this.returning ? null : this.pickTarget(scene);
        if (this.target) this.engage(this.target);
        else this.follow(player);
        this.animate();
    }

    /**
     * The player's selected enemy when there is one within `leash_radius` of
     * the player; else the current target while it is alive and in sight;
     * else the nearest live enemy within `aggro_radius`. Null with none.
     */
    pickTarget(scene: GameSceneLike): Enemy | null {
        // Only while it is within the leash of the player: chasing one further
        // out would leash the minion back, then chase again, over and over.
        const selected = scene.selected;
        if (
            selected?.alive &&
            scene.player &&
            PhaserMath.Distance.BetweenPoints(scene.player, selected) <= this.leash_radius
        )
            return selected;
        const current = this.target;
        if (current?.alive && PhaserMath.Distance.BetweenPoints(this, current) <= this.aggro_radius)
            return current;

        let nearest: Enemy | null = null;
        let best = this.aggro_radius;
        const enemies = scene.active_enemies?.children;
        if (!enemies) return null;
        for (const child of enemies) {
            const enemy = child as Enemy;
            if (!enemy.alive) continue;
            const distance = PhaserMath.Distance.BetweenPoints(this, enemy);
            if (distance <= best) {
                best = distance;
                nearest = enemy;
            }
        }
        return nearest;
    }

    // In reach: stand and attack when ready. Out of reach: close in.
    engage(target: Enemy): void {
        const distance = PhaserMath.Distance.BetweenPoints(this, target);
        if (distance <= this.stats.range) {
            this.body.setVelocity(0, 0);
            if (this.attack_ready) this.attack(target);
            return;
        }
        this.scene.physics.moveToObject(this, target, this.stats.speed);
    }

    // Trails the player: a point `follow_distance` behind them (opposite the
    // way they are moving, kept while they stand still), fanned out by slot.
    follow(player: GameSceneLike["player"]): void {
        const velocity = player.body?.velocity;
        if (velocity && (velocity.x !== 0 || velocity.y !== 0)) {
            const length = Math.hypot(velocity.x, velocity.y);
            this.trail = { x: -velocity.x / length, y: -velocity.y / length };
        }
        const point = this.trailPoint(player);
        if (PhaserMath.Distance.BetweenPoints(this, point) <= ARRIVE_SLACK) {
            this.body.setVelocity(0, 0);
            return;
        }
        this.scene.physics.moveToObject(this, point, this.stats.speed);
    }

    trailPoint(player: Point): Point {
        const angle = Math.atan2(this.trail.y, this.trail.x) + formationOffset(this.slot);
        return {
            x: player.x + Math.cos(angle) * this.follow_distance,
            y: player.y + Math.sin(angle) * this.follow_distance,
        };
    }

    teleportBehind(player: Point): void {
        const point = this.trailPoint(player);
        this.body.reset(point.x, point.y);
        this.target = null;
    }

    attack(target: Enemy): void {
        this.attack_ready = false;
        const damage = this.stats.damage;
        if (this.combat_type === "ranged" && this.projectile) {
            new Projectile({
                scene: this.scene,
                x: this.x,
                y: this.y - 10,
                key: this.projectile.key,
                frame: this.projectile.frame,
                speed: this.projectile.speed,
                target,
                onImpact: () => this.land(target, damage),
            });
        } else {
            const angle = PhaserMath.RadToDeg(Math.atan2(target.y - this.y, target.x - this.x));
            this.weapon.setAngle(angle);
            this.weapon.swoosh();
            this.land(target, damage);
        }
        this.attack_timer = this.scene.time.delayedCall(
            this.stats.attack_speed * 1000,
            this.attackReady,
            [],
            this
        );
    }

    // A landed hit: the damage, then the source's on-hit (banes etc.).
    land(target: Enemy, damage: number): void {
        if (!target.alive) return;
        playSfx("hurt");
        target.hit({ power: damage });
        this.onHit?.(target, this);
    }

    attackReady(): void {
        this.attack_ready = true;
        this.attack_timer = null;
    }

    /** Damage from an enemy. Dies at 0. */
    hit(power: number): void {
        if (!this.alive) return;
        this.health.adjustValue(-power, "physical");
        if (this.health.getValue() <= 0) this.die();
    }

    animate(): void {
        const { x, y } = this.body.velocity;
        if (x === 0 && y === 0) {
            this.monster.idle();
            return;
        }
        const keys = animationKeys(this.monster.key);
        this.monster.walk(x < 0 ? keys.walkLeft : keys.walkRight);
    }

    /** Killed: death animation, out of the allied group, fades, then destroyed. */
    die(): void {
        if (!this.alive) return;
        this.alive = false;
        this.target = null;
        this.releaseTimers();
        this.health.remove();
        this.monster.death();
        this.body.setVelocity(0, 0);
        this.scene.physics.world.disable(this);
        // Own emitter: Allies drops it from the group and the cap count.
        this.emit("minion:dead", this);
        this.scene_events.emit("minion:dead", this);
        this.fade = this.scene.tweens.add({
            targets: this,
            alpha: 0,
            duration: DEATH_FADE_MS,
            onComplete: () => {
                this.fade = null;
                this.destroy();
            },
        });
    }

    /** Lifespan over: gone at once (no corpse). */
    expire(): void {
        this.lifespan_timer = null;
        this.dismiss();
    }

    /** Silent removal (lifespan, replaced at the cap). Idempotent. */
    dismiss(): void {
        if (!this.scene) return;
        this.alive = false;
        this.destroy();
    }

    private releaseTimers(): void {
        this.lifespan_timer?.remove(false);
        this.lifespan_timer = null;
        this.attack_timer?.remove(false);
        this.attack_timer = null;
    }

    /**
     * Releases everything registered outside the minion. Idempotent: runs on
     * DESTROY and on scene SHUTDOWN, either first, and from Allies.cleanup().
     * Its own listeners and children go with destroy().
     */
    cleanup(): void {
        if (this.cleaned) return;
        this.cleaned = true;
        this.alive = false;
        this.target = null;
        this.releaseTimers();
        this.fade?.remove();
        this.fade = null;
        this.health?.cleanup();
        this.scene_events.off(Scenes.Events.SHUTDOWN, this.cleanup, this);
    }

    // Initial trail: from the player towards where it spawned (straight
    // behind, below, if it spawned on top of them).
    private trailFrom(player: Point | undefined, at: Point): Point {
        if (!player) return { x: 0, y: 1 };
        const dx = at.x - player.x;
        const dy = at.y - player.y;
        const length = Math.hypot(dx, dy);
        return length > 0 ? { x: dx / length, y: dy / length } : { x: 0, y: 1 };
    }
}

// Slot 0 straight behind; then alternating sides, one step further each pair.
export function formationOffset(slot: number): number {
    if (slot <= 0) return 0;
    const side = slot % 2 === 1 ? 1 : -1;
    return side * Math.ceil(slot / 2) * FORMATION_STEP;
}

export default Minion;
