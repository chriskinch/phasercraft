import {
    Animations,
    Events as PhaserEvents,
    GameObjects,
    Math as PhaserMath,
    Physics,
    Scenes,
} from "phaser";
import type { Scene } from "phaser";
import Health from "@entities/Resources/Health";
import Monster from "@entities/Enemy/Monster";
import { animationKeys } from "@entities/Enemy/animationKeys";
import MovementPath from "@entities/MovementPath";
import Weapon from "@entities/Weapon";
import TimedBanes from "@entities/UI/TimedBanes";
import Projectile from "@entities/Weapons/Projectile";
import { playSfx } from "@services/sfx";
import type Enemy from "@entities/Enemy/Enemy";
import type { KillCredit } from "@entities/Enemy/death";
import type { GameSceneLike } from "@/types/scene";

// Every minion carries this tag; sources add their own (e.g. "undead").
export const MINION_TAG = "minion";

// Behaviour defaults (world px) when a source does not set its own.
export const MINION_DEFAULTS = {
    // Picks the nearest enemy within this distance of itself.
    aggro_radius: 275,
    // Trails this far behind the player.
    follow_distance: 40,
    // Further than this from the player, it drops its target and runs back
    // until it is within half this distance again.
    leash_radius: 300,
    // Further than this (left behind off screen), it reappears behind the player.
    teleport_radius: 800,
    // Making no headway towards where it is heading (snagged on the map or
    // boxed in) for this long (ms), it reappears behind the player too.
    stuck_ms: 1500,
} as const;

// Close enough to its trailing point to stand still (px), so it does not jitter.
const ARRIVE_SLACK = 8;
// Kill credit for an enemy a minion's hit finishes (#701).
const MINION_CREDIT: KillCredit = Object.freeze({ killer: "minion", tags: [] });
// Every way a minion goes (killed, expired, replaced): the death animation
// plays out, its last frame holds for DEATH_HOLD_MS, then the body fades out
// over DEATH_FADE_MS and is destroyed.
export const DEATH_HOLD_MS = 500;
// If the death animation never reports completing, hold anyway after its
// length plus this margin (or DEATH_FALLBACK_MS when its length is unknown).
export const DEATH_FALLBACK_MARGIN_MS = 250;
export const DEATH_FALLBACK_MS = 2000;
export const DEATH_FADE_MS = 1000;
// A frame counts as headway when the minion covers at least this share of
// the distance its speed allows, along the line to where it is heading.
const PROGRESS_RATIO = 0.25;

export type MinionCombatType = "melee" | "ranged";

// A type alias (not an interface) so banes can read it as a stat record.
export type MinionStats = {
    // Damage per attack (named as the player's, so weaken banes bite).
    attack_power: number;
    health_max: number;
    health_regen_rate?: number;
    health_regen_value?: number;
    // Move speed (px/s).
    speed: number;
    // Seconds between attacks.
    attack_speed: number;
    // Attack reach (px).
    range: number;
};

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
    stuck_ms?: number;
    // Gap (px) kept between trailing minions' centres; defaults to the
    // sprite's displayed width, so they never stand on top of each other.
    spacing?: number;
    mode?: MinionMode;
}

export type MinionEnd = "killed" | "expired" | "replaced";

/**
 * How a minion picks its own targets (a focus() overrides either):
 * - "aggressive" (default): the player's selected enemy, else the nearest
 *   enemy it sees — fights mindlessly.
 * - "defend": only the next enemy to attack it or the player while it has no
 *   target, kept until it dies or the minion reaches its leash. Never self-picks.
 */
export type MinionMode = "aggressive" | "defend";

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
    // Banes enemies land on it (onHit), on the same timed path as the player's.
    public banes: TimedBanes<Minion>;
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
    // The pause on the death animation's last frame before the fade.
    public hold_timer: Phaser.Time.TimerEvent | null = null;
    // Fallback for a death animation that never completes.
    public death_timer: Phaser.Time.TimerEvent | null = null;
    // Unit vector from the player towards where the minion trails.
    public trail: Point;
    public readonly aggro_radius: number;
    public readonly follow_distance: number;
    public readonly leash_radius: number;
    public readonly teleport_radius: number;
    public readonly stuck_ms: number;
    public readonly spacing: number;
    // Consecutive time (ms) without headway, and where it stood last frame.
    public stalled_ms = 0;
    public readonly mode: MinionMode;
    // A forced target (focus()), held over the mode until it dies or strays.
    public focused: Enemy | null = null;
    // Defend mode: the next enemy that attacked it or the player while idle.
    public provoker: Enemy | null = null;
    private last_position: Point | null = null;
    // Routes around collision geometry in scenes with navigation (#741).
    private path?: MovementPath;
    private body_offset?: Point;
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
        this.stuck_ms = config.stuck_ms ?? MINION_DEFAULTS.stuck_ms;
        this.mode = config.mode ?? "aggressive";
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
            health_regen_rate: this.stats.health_regen_rate ?? 0,
            health_regen_value: this.stats.health_regen_value ?? 0,
        });
        this.add(this.health);

        // Sprite only, grown up from its feet (as Enemy.scaleSprite).
        const scale = config.sprite_scale ?? 1;
        if (scale !== 1) {
            this.monster.setScale(scale);
            this.monster.y = (this.monster.height * (1 - scale)) / 2;
        }

        // After the sprite scale: its drawn width, not its (unscaled) body.
        // At least 1 px: a zero (or missing) width would stack every minion.
        this.spacing = minimumSpacing(config.spacing ?? this.monster.displayWidth);

        this.weapon = new Weapon({ scene, key: "weapon-swooch" });
        this.add(this.weapon);
        this.banes = new TimedBanes<Minion>(scene, this);

        this.startLifespan(config.duration);

        this.scene_events = scene.events;
        // Only defenders listen: "enemy:attack" is a hit on the player.
        if (this.mode === "defend")
            this.scene_events.on("enemy:attack", this.onPlayerAttacked, this);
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

    /**
     * Adds `seconds` to a timed minion's remaining lifespan (e.g. Grave Pact):
     * the timer restarts at what was left plus `seconds`. Nothing for an
     * unlimited or gone minion.
     */
    extendLifespan(seconds: number): void {
        const timer = this.lifespan_timer;
        if (!this.alive || !timer || seconds <= 0) return;
        const remaining = Math.max(0, timer.getRemaining());
        timer.remove(false);
        this.lifespan_timer = this.scene.time.delayedCall(
            remaining + seconds * 1000,
            this.expire,
            [],
            this
        );
    }

    /**
     * A timed stat boon from `source` (e.g. Shared Power's Power Infusion share):
     * only the stats a minion has apply. Lives in the minion's own effects, so
     * it ends on expiry, `removeBoon`, or the minion's death. A repeat from the
     * same source refreshes it.
     */
    applyBoon(
        source: object,
        durationMs: number,
        stats: Record<string, number | ((base: number) => number)>
    ): void {
        if (!this.alive) return;
        const own = Object.fromEntries(Object.entries(stats).filter(([key]) => key in this.stats));
        this.banes.effects.apply({ id: "boon", source, durationMs, stats: own });
    }

    /** Restarts `source`'s boon at its full duration. Nothing once gone. */
    refreshBoon(source: object): void {
        this.banes.effects.refresh({ id: "boon", source });
    }

    /** Ends `source`'s boon now. Idempotent, safe after death. */
    removeBoon(source: object): void {
        this.banes.effects.remove({ id: "boon", source });
    }

    hasTag(tag: string): boolean {
        return this.tags.has(tag);
    }

    /** Its stats with active banes applied (slow, weaken). */
    get effectiveStats(): MinionStats {
        return this.banes.modify(this.stats);
    }

    update(_time = 0, delta = 0): void {
        if (!this.alive) return;
        const scene = this.scene as GameSceneLike;
        const player = scene.player;
        if (!player) return;

        const to_player = PhaserMath.Distance.BetweenPoints(this, player);
        if (to_player > this.teleport_radius) {
            if (this.mode === "defend") this.clearOrder();
            this.teleportBehind(player);
        } else if (
            to_player > this.leash_radius ||
            (this.mode === "defend" && to_player === this.leash_radius)
        ) {
            this.returning = true;
            if (this.mode === "defend") this.clearOrder();
        } else if (this.returning && to_player <= this.leash_radius / 2) {
            this.returning = false;
        }

        this.target = this.returning ? null : this.pickTarget(scene);
        if (this.target) this.engage(this.target, delta);
        else this.follow(player, delta);
        this.animate();
    }

    /**
     * Forces `target` as this minion's target over its mode, until it dies or
     * strays past the leash (the command seam, e.g. a pet command). Null clears it.
     */
    focus(target: Enemy | null): void {
        this.focused = target;
    }

    // Defenders retain a living target; fresh hits cannot interrupt an order or return.
    onPlayerAttacked(_damage: number, _type: string, attacker?: Enemy): void {
        this.defendAgainst(attacker);
    }

    private defendAgainst(attacker?: Enemy): void {
        if (
            this.mode !== "defend" ||
            !this.alive ||
            this.returning ||
            this.target?.alive ||
            this.focused?.alive ||
            this.provoker?.alive ||
            !attacker?.alive
        )
            return;
        this.provoker = attacker;
    }

    private clearOrder(): void {
        this.target = null;
        this.focused = null;
        this.provoker = null;
    }

    /**
     * A focus() target first. Then, aggressive: the player's selected enemy;
     * else the current target while it is alive and in sight; else the nearest
     * live enemy within `aggro_radius`. Defend: the current target, else the
     * enemy that last provoked it. Defenders can pursue any living target;
     * their own distance from the player ends the order. Aggressive minions
     * only acquire enemies within the player's leash radius.
     */
    pickTarget(scene: GameSceneLike): Enemy | null {
        const player = scene.player;
        if (!player) return null;
        const valid = (enemy: Enemy | null | undefined): enemy is Enemy =>
            !!enemy?.alive && PhaserMath.Distance.BetweenPoints(player, enemy) <= this.leash_radius;

        if (this.focused) {
            if (this.mode === "defend" ? this.focused.alive : valid(this.focused))
                return this.focused;
            this.focused = null;
        }

        if (this.mode === "defend") {
            if (this.target?.alive) return this.target;
            const provoker = this.provoker;
            this.provoker = null;
            return provoker?.alive ? provoker : null;
        }

        const selected = scene.selected;
        if (valid(selected)) return selected;
        const current = this.target;
        if (valid(current) && PhaserMath.Distance.BetweenPoints(this, current) <= this.aggro_radius)
            return current;

        let nearest: Enemy | null = null;
        let best = this.aggro_radius;
        const enemies = scene.active_enemies?.children;
        if (!enemies) return null;
        for (const child of enemies) {
            const enemy = child as Enemy;
            if (!valid(enemy)) continue;
            const distance = PhaserMath.Distance.BetweenPoints(this, enemy);
            if (distance <= best) {
                best = distance;
                nearest = enemy;
            }
        }
        return nearest;
    }

    // In reach: stand and attack when ready. Out of reach: close in.
    engage(target: Enemy, delta = 0): void {
        const distance = PhaserMath.Distance.BetweenPoints(this, target);
        if (distance <= this.stats.range) {
            this.stop();
            if (this.attack_ready) this.attack(target);
            return;
        }
        this.moveToward(target, delta);
    }

    // Trails the player: a point `follow_distance` behind them (opposite the
    // way they are moving, kept while they stand still), fanned out by slot.
    follow(player: GameSceneLike["player"], delta = 0): void {
        const velocity = player.body?.velocity;
        if (velocity && (velocity.x !== 0 || velocity.y !== 0)) {
            const length = Math.hypot(velocity.x, velocity.y);
            this.trail = { x: -velocity.x / length, y: -velocity.y / length };
        }
        const point = this.safeTrailPoint(player);
        if (PhaserMath.Distance.BetweenPoints(this, point) <= ARRIVE_SLACK) {
            this.stop();
            return;
        }
        this.moveToward(point, delta);
    }

    /**
     * Every move the minion makes goes through here (and stop()). With scene
     * navigation it follows a route around collision geometry (MovementPath);
     * without, a straight line. Also watches headway: `stuck_ms` without any
     * (or with its route stalled or unreachable), it reappears behind the player.
     */
    moveToward(point: Point, delta = 0): void {
        const speed = this.effectiveStats.speed;
        if (!(this.scene as GameSceneLike).navigation) {
            if (this.trackStuck(this.madeHeadway(point, speed, delta), delta)) return;
            this.scene.physics.moveToObject(this, point, speed);
            return;
        }
        this.path ??= new MovementPath(this);
        // Replans only when the point has moved more than ARRIVE_SLACK.
        this.path.request(point, ARRIVE_SLACK);
        // Headway counts towards the next waypoint, so a detour is not a snag.
        const progressing = this.madeHeadway(this.path.target ?? point, speed, delta);
        if (this.path.follow(speed, delta)) {
            this.trackStuck(progressing, delta);
            return;
        }
        // The route ended. Within the replanning slack of the point it has
        // arrived; anywhere else it is blocked or the point is unreachable.
        this.body.setVelocity(0, 0);
        if (PhaserMath.Distance.BetweenPoints(this, point) <= ARRIVE_SLACK * 2) {
            this.stop();
            return;
        }
        this.trackStuck(false, delta);
    }

    stop(): void {
        this.body.setVelocity(0, 0);
        this.path?.cancel();
        this.stalled_ms = 0;
        this.last_position = null;
    }

    // Whether it moved towards `point` since last frame (null: unmeasurable).
    private madeHeadway(point: Point, speed: number, delta: number): boolean | null {
        const last = this.last_position;
        this.last_position = { x: this.x, y: this.y };
        if (!last || delta <= 0 || speed <= 0) return null;
        const dx = point.x - last.x;
        const dy = point.y - last.y;
        const length = Math.hypot(dx, dy);
        if (length === 0) return null;
        const headway = ((this.x - last.x) * dx + (this.y - last.y) * dy) / length;
        return headway >= (speed * delta * PROGRESS_RATIO) / 1000;
    }

    // True when it was stuck and has just been moved behind the player.
    // An unmeasurable frame (null) leaves the stuck clock as it is.
    private trackStuck(progressing: boolean | null, delta: number): boolean {
        if (progressing === null) return false;
        if (progressing) {
            this.stalled_ms = 0;
            return false;
        }
        this.stalled_ms += delta;
        if (this.stalled_ms < this.stuck_ms) return false;
        const player = (this.scene as GameSceneLike).player;
        if (!player) return false;
        this.teleportBehind(player);
        return true;
    }

    trailPoint(player: Point): Point {
        const { offset, radius } = formationSlot(this.slot, this.follow_distance, this.spacing);
        const angle = Math.atan2(this.trail.y, this.trail.x) + offset;
        return {
            x: player.x + Math.cos(angle) * radius,
            y: player.y + Math.sin(angle) * radius,
        };
    }

    /**
     * Its trail point, pulled in towards the player to where its body first
     * meets collision geometry or the world edge on the way out (scenes with
     * navigation), so it never trails, or reappears, inside an obstacle. With
     * the player's own spot blocked for its body, the player's position.
     */
    safeTrailPoint(player: Point): Point {
        const point = this.trailPoint(player);
        const navigation = (this.scene as GameSceneLike).navigation;
        if (!navigation) return point;
        const from = { x: player.x, y: player.y };
        const hit = navigation.firstHit(from, point, this.bodyRect());
        if (hit >= 1) return point;
        const distance = Math.hypot(point.x - from.x, point.y - from.y) || 1;
        // Just short of the contact (as Charge), so it is not touching it.
        const t = Math.max(0, hit - 0.001 / distance);
        return { x: from.x + (point.x - from.x) * t, y: from.y + (point.y - from.y) * t };
    }

    // Its body relative to its position, as navigation sweeps it (cached:
    // the body's offset from the container does not change).
    private bodyRect(): { x: number; y: number; width: number; height: number } {
        if (!this.body_offset) {
            this.body.updateFromGameObject();
            this.body_offset = { x: this.body.x - this.x, y: this.body.y - this.y };
        }
        return { ...this.body_offset, width: this.body.width, height: this.body.height };
    }

    teleportBehind(player: Point): void {
        const point = this.safeTrailPoint(player);
        this.path?.cancel();
        this.body.reset(point.x, point.y);
        // Stuck recovery keeps a defender's living target/order. A distance
        // emergency already cleared it in update() because it crossed the leash.
        if (this.mode !== "defend") this.target = null;
        this.returning = false;
        this.stalled_ms = 0;
        this.last_position = null;
    }

    attack(target: Enemy): void {
        this.attack_ready = false;
        const damage = this.effectiveStats.attack_power;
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
        target.hit({ power: damage, by: MINION_CREDIT });
        this.onHit?.(target, this);
    }

    attackReady(): void {
        this.attack_ready = true;
        this.attack_timer = null;
    }

    /** Damage from an enemy. Dies at 0. */
    hit(power: number, attacker?: Enemy): void {
        this.takeDamage(power, "physical", attacker);
    }

    // BaneHolder: a hit or a DoT tick, shown as `type` combat text.
    takeDamage(damage: number, type = "physical", attacker?: Enemy): void {
        if (!this.alive) return;
        this.defendAgainst(attacker);
        this.health.adjustValue(-damage, type);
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

    /** Killed: health ran out. */
    die(): void {
        this.perish("killed");
    }

    /** Lifespan over. */
    expire(): void {
        this.lifespan_timer = null;
        this.perish("expired");
    }

    /** Replaced at its source's cap. */
    dismiss(): void {
        this.perish("replaced");
    }

    /**
     * Every way a minion goes: at once dead to the game (not alive, out of
     * the allied group, no body, no timers or banes, so nothing targets or
     * hits it). Then the creature death animation plays to its end, its last
     * frame holds for DEATH_HOLD_MS, the body fades out over DEATH_FADE_MS,
     * and it is destroyed. Idempotent.
     */
    perish(end: MinionEnd): void {
        if (!this.alive || !this.scene) return;
        this.alive = false;
        this.target = null;
        this.focused = null;
        this.provoker = null;
        this.releaseTimers();
        this.banes.cleanup();
        this.scene_events.off("enemy:attack", this.onPlayerAttacked, this);
        this.health.remove();
        this.monster.death();
        this.path?.cancel();
        this.body.setVelocity(0, 0);
        this.scene.physics.world.disable(this);
        // Own emitter: Allies drops it from the group and the cap count.
        this.emit("minion:dead", this, end);
        this.scene_events.emit("minion:dead", this, end);
        // Hold once the death animation completes (straight away if none plays).
        const anims = this.monster.anims;
        const death = animationKeys(this.monster.key).death;
        if (anims?.isPlaying && anims.currentAnim?.key === death) {
            // Whichever comes first: the animation completing or the fallback.
            this.monster.once(this.deathCompleteEvent(), this.holdCorpse, this);
            const length = anims.currentAnim.duration;
            const wait =
                Number.isFinite(length) && length > 0
                    ? length + DEATH_FALLBACK_MARGIN_MS
                    : DEATH_FALLBACK_MS;
            this.death_timer = this.scene.time.delayedCall(wait, this.holdCorpse, [], this);
        } else {
            this.holdCorpse();
        }
    }

    // The death animation is done (or the fallback fired): hold its last
    // frame, then fade. The first caller wins; the other trigger is cancelled.
    holdCorpse(): void {
        this.monster?.off(this.deathCompleteEvent(), this.holdCorpse, this);
        this.death_timer?.remove(false);
        this.death_timer = null;
        if (this.cleaned || !this.scene || this.hold_timer || this.fade) return;
        this.hold_timer = this.scene.time.delayedCall(DEATH_HOLD_MS, this.fadeOut, [], this);
    }

    fadeOut(): void {
        this.hold_timer = null;
        if (this.cleaned || !this.scene) return;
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

    private deathCompleteEvent(): string {
        return Animations.Events.ANIMATION_COMPLETE_KEY + animationKeys(this.monster.key).death;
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
        this.monster?.off(this.deathCompleteEvent(), this.holdCorpse, this);
        this.death_timer?.remove(false);
        this.death_timer = null;
        this.hold_timer?.remove(false);
        this.hold_timer = null;
        this.fade?.remove();
        this.fade = null;
        this.banes?.cleanup();
        this.health?.cleanup();
        this.path?.cleanup();
        this.focused = null;
        this.provoker = null;
        this.scene_events.off("enemy:attack", this.onPlayerAttacked, this);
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

/**
 * Where formation `slot` trails: an angle off straight-behind and a distance
 * from the player. Rings of minions behind the player, the first at
 * `follow_distance`, each next one `spacing` further out; within a ring,
 * slot 0 straight behind, then alternating sides, `spacing` apart (chord),
 * never more than 90° round from behind. Neighbours are always at least
 * `spacing` apart, so minions `spacing` wide do not overlap.
 */
export function formationSlot(
    slot: number,
    follow_distance: number,
    spacing: number
): { offset: number; radius: number } {
    const base = Number.isFinite(follow_distance) ? Math.max(0, follow_distance) : 0;
    const gap = minimumSpacing(spacing);
    const index = Number.isFinite(slot) ? Math.max(0, Math.floor(slot)) : 0;
    let remaining = index;
    // Every ring holds at least one slot, so `index` rings always suffice.
    for (let ring = 0; ring <= index; ring++) {
        const radius = base + ring * gap;
        const step = radius > 0 ? 2 * Math.asin(Math.min(1, gap / (2 * radius))) : 0;
        const per_side = step > 0 ? Math.floor(Math.PI / 2 / step) : 0;
        const capacity = 1 + 2 * per_side;
        if (remaining < capacity) {
            if (remaining === 0) return { offset: 0, radius };
            const side = remaining % 2 === 1 ? 1 : -1;
            return { offset: side * Math.ceil(remaining / 2) * step, radius };
        }
        remaining -= capacity;
    }
    return { offset: 0, radius: base + index * gap };
}

// Formation spacing is never below 1 px (zero, negative or NaN included).
export function minimumSpacing(spacing: number): number {
    return Number.isFinite(spacing) && spacing >= 1 ? spacing : 1;
}

export default Minion;
