import {
    Animations,
    Core,
    Events as PhaserEvents,
    Math as PhaserMath,
    GameObjects,
    Geom,
    Physics,
    Scenes,
    Tweens,
    Types,
} from "phaser";
import { v4 as uuid } from "uuid";
import store from "@store";
import { recordKill } from "@store/gameReducer";
import { critDamageMultiplier, isPlayerOwned, resolveCombatExtras } from "@/lib/combatExtras";
import { playerSourceDamageMultiplier } from "@helpers/playerAugments";
import { playSfx } from "@services/sfx";
import AssignResource, { AssignResourceType } from "@entities/Resources/AssignResource";
import Monster from "./Monster";
import EnemyDisplacement from "./EnemyDisplacement";
import type { Point } from "@helpers/spawnGeometry";
import { animationKeys } from "./animationKeys";
import { attachAbilities, releaseAbilities } from "./abilities/registry";
import { isAIFrozen } from "@/lab/freeze";
import type { AbilityHandle } from "./abilities/types";
import type { SignatureHandle } from "./abilities/signature/signature";
import { applyDifficulty, difficultyLevel } from "@helpers/difficulty";
import { killXp, lootDifficulty } from "@helpers/levelBands";
import { FONTS, pixelFontSize } from "@config/fonts";
import { hudLift } from "@config/creatureSize";
import { dropLoot } from "@entities/Loot/dropLoot";
import Effects, { isTicking } from "@entities/Effects/Effects";
import type { ActiveEffect } from "@entities/Effects/Effects";
import Banes, { isSlowEffect } from "@entities/UI/Banes";
import SelectionRing from "@entities/UI/SelectionRing";
import Weapon from "@entities/Weapon";
import Projectile from "@entities/Weapons/Projectile";
import type {
    CombatType,
    EnemyOptions,
    EnemyAttributes,
    LootTable,
    MinionOptions,
    TargetType,
    EntityWithVector,
} from "@/types/game";
import type { GameSceneLike } from "@/types/scene";
import MovementPath from "@entities/MovementPath";
import type Minion from "@entities/Minion/Minion";
import { ENEMY_HIT_MINION } from "@entities/Minion/events";
import Corpses from "./Corpses";
import {
    BRUTE_KNOCKBACK,
    FLEE_BURST_BIAS,
    isMeleeRole,
    type Role,
    type RoleState,
} from "./roles/roles";
import { newRoleMemory, planRole, type RoleFighter, type RoleMemory } from "./roles/plan";
import { roleTime } from "./roles/clock";
import { slotsFor } from "./roles/surround";
import type { Corpse } from "./Corpses";
import { ENEMY_KILLED, KillLedger, snapshotBane } from "./death";
import type { DeathContext, KillCredit } from "./death";
import { ENEMY_DOT_TICK, PLAYER_DAMAGE_DEALT } from "./events";
import {
    BREAK_OFF_ANGLES,
    BREAK_OFF_BEHIND,
    BREAK_OFF_COVER_RADIUS,
    BREAK_OFF_MS,
    HOME_RADIUS,
    LEASH_CLOSE,
    LEASH_SETTLE_MS,
    alertDelay,
    alertReach,
    shouldBreakOff,
    shouldLeash,
} from "./packs";
import type { DamageSource, DotTickEvent, PlayerDamageEvent } from "./events";
import type { DotKind, DotSource } from "@entities/UI/baneDefs";

interface EnemyStats extends EnemyAttributes {
    health_value?: number;
}
interface EnemyStates {
    movement: string;
    attack: string;
}

export interface CirclingConfig {
    from: number;
    to: number;
    delay: number;
    duration: number;
    repeat: number;
    completeDelay: number;
}

interface MoveOptions {
    target?: TargetType;
    bias?: number;
}

export interface HitParams {
    power: number;
    type?: string;
    crit?: boolean;
    // Who/what dealt it, for kill credit (#701); unset = the player.
    by?: KillCredit;
    // What kind of player damage it was (#704); unset on a player hit = a spell.
    source?: DamageSource;
}

// Max velocity an unrooted enemy goes back to (its movement caps speed itself).
const FREE_VELOCITY = 10000;
const UNNAMED_SOURCE: DamageSource = Object.freeze({ kind: "spell" });
const MINION_SOURCE: DamageSource = Object.freeze({ kind: "minion" });

class Enemy extends GameObjects.Container {
    get cc_duration_mult(): number {
        return 1;
    }

    /** A boss or miniboss: the CC-resistant ranks (#108), flagged on its corpse. */
    get boss(): boolean {
        return false;
    }

    public uuid: string;
    public monster: Monster;
    public key: string;
    public target: TargetType;
    public combat_type: CombatType;
    public attack_ready: boolean;
    public attack_radius: number;
    public aggro_radius: number;
    public circling_radius: number;
    public loot_chance: number;
    // Set by scaleToDifficulty(), from the constructor.
    public coin_multiplier!: number;
    // Species tier (EnemyConfig): weights the recipe a dropped schematic teaches.
    public tier: number;
    public active_group: GameObjects.Group;
    public alive: boolean;
    public wave_multiplier: number;
    // Distance × biome stat multiplier (#596), fixed at spawn, and the level it
    // shows as beside the health bar.
    public difficulty!: number;
    public level!: number;
    public level_label: GameObjects.BitmapText;
    public base_stats!: EnemyStats;
    public stats!: EnemyStats;
    public loot_table: LootTable;
    public xp!: number;
    public state: string;
    public states: EnemyStates;
    public health: AssignResourceType;
    public banes: Banes;
    public effects: Effects;
    // Whether the root lock (#698) is on the body and sprite.
    private rootHeld = false;
    // Where the enemy was spawned; it wanders around this point while idle.
    public home: { x: number; y: number };
    public distance_to_player!: number;
    public destination!: PhaserMath.Vector2 | null;
    private movement?: MovementPath;
    private displacement?: EnemyDisplacement;
    private movementBias = 1;
    public caution!: number;
    public circling!: Phaser.Tweens.Tween | null;
    public wandering_looped_timer: Phaser.Time.TimerEvent | null = null;
    public selected!: boolean;
    public swing: Phaser.Time.TimerEvent | null = null;
    public weapon!: Weapon;
    // The player-vs-enemy collider, removed in cleanup(). The enemy-vs-enemy
    // collider is registered once for the whole group by BiomeScene.
    public player_collider?: Physics.Arcade.Collider;
    // The body's `immovable` before Petrify froze it; undefined when not held.
    private restoreImmovable?: boolean;
    // Captured at construction: cleanup() can run from the scene's SHUTDOWN
    // after the display list has already cleared `this.scene`.
    private scene_events: PhaserEvents.EventEmitter;
    public body!: Physics.Arcade.Body;
    // Transient targeting vector cached by the Whirlwind/Multishot range scans.
    public vector?: EntityWithVector;
    // Data-driven abilities (#622), attached on spawn, released in cleanup().
    public abilities: AbilityHandle[] = [];
    // flee (#629): when set, overrides the archetype's circling with this kite.
    public kite: (() => CirclingConfig) | null = null;
    // steal (#1099): when set, the enemy stops fighting and runs from the
    // player until it is this many px away, and again whenever the player
    // closes in, from any distance. Null: it fights as its archetype does.
    public retreat_distance: number | null = null;
    // A summoned minion or split child (#628): drops no loot and gives no XP.
    public minion = false;
    // An allied (player) minion this enemy saw before the player (#731): it
    // chases and attacks that instead, until the minion dies or leaves its
    // aggro radius. Null with none, which leaves every check on the player.
    public foe: Minion | null = null;
    public distance_to_foe = Infinity;
    // The minion whose taunt (#958) holds it this frame, set by updateFoe():
    // its foe, chased from any distance. Null when not taunted.
    public taunted_by: Minion | null = null;
    // Its fighting role (#1174), from its species' config; null fights as a
    // plain chaser (the trial boss). What it is doing in that role, for the
    // Combat lab overlay.
    public role: Role | null = null;
    public role_state: RoleState = "idle";
    private role_memory: RoleMemory = newRoleMemory();
    // The target whose surround slot it may hold, to free it on death.
    private slot_target: object | null = null;
    // The species' sprite-only scale (#631), kept for the death snapshot.
    public sprite_scale = 1;
    // Its corpse while it decomposes (#701); null alive, decomposed or consumed.
    public corpse: Corpse | null = null;
    // The decompose fade, so a consumer can cancel it.
    private decay: Tweens.Tween | null = null;
    // Captured with the corpse: cleanup() can run after `this.scene` is cleared.
    private corpse_registry?: Corpses;
    // Credit for the last hit that named its source (#701).
    private kill_ledger?: KillLedger;
    // Pack tactics (#1175). The spawner cluster or POI anchor pack it came
    // with; null for an enemy in no pack.
    public pack: string | null = null;
    // Hit by the player or alerted by its pack: it chases the player from any
    // distance until it leashes.
    public provoked = false;
    // Walking back to its spawn after giving up the chase: it ignores the
    // player and can't be hurt, and is at full health once home.
    public leashing = false;
    // Scene time (ms) it last became engaged; null if it never has.
    public engaged_at: number | null = null;
    // Scene time (ms) it last landed a hit or took one, for the leash clock.
    public last_exchange_at = 0;
    // Break off (#1175): whether it has broken off this fight, and until when
    // (update's loop time, ms) it is backing off now.
    public broke_off = false;
    public break_until: number | null = null;
    // Where it backs off to, set when the break off starts.
    public break_goal: Point | null = null;
    // Scene time (ms) a pack alert wakes it; null with none pending. Read off
    // scene.time.now each frame (not a timer event, whose clock lags when
    // frames are slow), so the stagger and the leash share one clock.
    public alert_due: number | null = null;
    // Scene time (ms) a leashed enemy, healed at home, may be pulled again.
    private settle_until: number | null = null;

    constructor(config: EnemyOptions) {
        // Live where it stands: no drop-in from above and nothing to land on.
        // Choosing an off-screen point on open land is the spawner's job.
        super(config.scene, config.x, config.y);

        this.uuid = uuid();

        this.monster = new Monster({
            scene: this.scene,
            key: config.key,
            x: Math.random() * 800,
            y: Math.random() * 600,
            target: config.target,
        });
        this.add(this.monster);

        this.setSize(this.monster.getBounds().width, this.monster.getBounds().height);
        config.scene.physics.world.enable(this);
        config.scene.add.existing(this);
        this.body.collideWorldBounds = true;
        this.body.setFriction(0, 0).setDrag(300).setBounce(0.2);
        this.home = { x: config.x, y: config.y };
        this.scene_events = config.scene.events;

        this.key = config.key;
        this.target = config.target;
        // The declared enemy archetype (Melee/Ranged/Healer) lower-cased; the
        // caster reads it off an attack to know whether it can break a channel.
        this.combat_type = config.type.toLowerCase() as CombatType;
        this.attack_ready = true;
        this.attack_radius = config.attributes.range || 40;
        this.aggro_radius = config.aggro_radius || 250;
        this.circling_radius = config.circling_radius || 30;
        this.role = config.role ?? null;
        this.loot_chance = 0.75;
        this.active_group = config.active_group;
        this.alive = true;

        this.wave_multiplier = config.wave_multiplier || 0;
        this.loot_table = config.loot_table || [];
        this.tier = config.tier ?? 1;
        this.scaleToDifficulty(
            this.setStats(config.attributes, this.wave_multiplier),
            config.coin_multiplier,
            config.difficulty ?? 1
        );
        if (config.minion) this.makeMinion(config.minion);

        this.state = "spawning";
        this.states = {
            movement: "spawning",
            attack: "primed",
        };

        // A sprite drawn past 2× would cover the bar and label: lift them clear.
        const lift = hudLift(config.sprite_scale ?? 1);
        this.health = AssignResource("Health", {
            container: this,
            scene: config.scene,
            x: -14,
            y: -30 - lift,
            ...this.stats,
        });
        this.add(this.health);

        // "Lv N" just left of the health bar; a container child, so it goes
        // (and is destroyed) with the enemy.
        this.level_label = config.scene.add
            .bitmapText(-16, -31 - lift, FONTS.outline, `Lv ${this.level}`, pixelFontSize(1))
            .setOrigin(1, 0);
        this.add(this.level_label);
        // After setSize, so the body keeps the regular sprite's size.
        this.sprite_scale = config.sprite_scale ?? 1;
        if (config.sprite_scale && config.sprite_scale !== 1) this.scaleSprite(config.sprite_scale);

        this.banes = new Banes(this.scene, this);
        // Unified status effects (#639): buffs, stat and control banes.
        this.effects = new Effects(this.scene.time, () => this.recalculateStats(), {
            ccDurationMult: () => this.cc_duration_mult,
            onTick: (effect, damage) => this.dotTick(effect, damage),
        });
        // After health and banes: handlers watch the one and buff through the other.
        this.abilities = attachAbilities(this, config.abilities);

        // Input only: a 48px tap circle, independent of the physics body.
        this.setInteractive(
            new Geom.Circle(this.displayOriginX, this.displayOriginY, 24),
            Geom.Circle.Contains
        );
        this.bringToTop(this.monster);

        // Melee/healer swing VFX — the player's swoosh, added last so it draws
        // over the monster. A container child, so it goes with the enemy.
        this.weapon = new Weapon({ scene: this.scene, key: "weapon-swooch" });
        this.add(this.weapon);

        this.scene_events.on("pointerdown:game", this.deselect, this);
        this.scene_events.on("pointerdown:enemy", this.deselect, this);
        this.once("enemy:dead", this.death, this);
        // Everything registered on other emitters is released in cleanup():
        // on destroy (death, despawn, or the display list tearing the scene
        // down) and, belt and braces, on the scene's own SHUTDOWN.
        this.once(GameObjects.Events.DESTROY, this.cleanup, this);
        this.scene_events.once(Scenes.Events.SHUTDOWN, this.cleanup, this);

        this.active_group.add(this);
        this.showDebugInfo();
        this.enemySpawned();
    }

    update(time: number, delta: number): void {
        // No depth write here: BiomeScene.sortCharactersByFeet sets every live
        // enemy's depth (on its feet) after this runs, before the frame renders;
        // death() pins the corpse's.
        if (this.state === "spawned") {
            // Role timing runs on the scene's role clock, not the loop's absolute time.
            const now = roleTime(this.scene, time, delta);
            this.health.update(this);

            if (this.isDisplaced()) {
                if (this.health.getValue() <= 0) this.emit("enemy:dead", this);
                return;
            }

            this.distance_to_player = PhaserMath.Distance.BetweenPoints(
                this,
                (this.scene as GameSceneLike).player
            );
            this.updateFoe(this.scene as GameSceneLike);

            // Freeze AI (Combat lab, God mode only) holds it as a stun does.
            if (this.isStunned() || isAIFrozen()) {
                this.movement?.cancel();
                this.body.setAcceleration(0, 0);
                this.body.setVelocity(0, 0);
                this.monster.freeze();
                if (this.health.getValue() <= 0) this.emit("enemy:dead", this);
                return;
            }

            this.monster.unfreeze();

            // A signature move winding up or charging holds the enemy (#1170):
            // no chase, circle or auto-attack until it ends.
            if (this.signatureBusy()) {
                this.movement?.cancel();
                this.body.setAcceleration(0, 0);
                this.body.setVelocity(0, 0);
                this.monster.freeze();
                if (this.health.getValue() <= 0) this.emit("enemy:dead", this);
                return;
            }
            this.wakeIfDue();
            if (this.leashing) {
                this.walkHome(delta);
                if (this.health.getValue() <= 0) this.emit("enemy:dead", this);
                return;
            }
            this.keepFightClock();
            if (this.isEngaged() && this.shouldGiveUp()) {
                this.startLeash();
                return;
            }

            const retreat = this.retreat_distance ?? null;
            if (this.breakOff(time)) {
                // breakOff() above moves it behind its cover; it doesn't attack.
            } else if (retreat !== null) {
                this.retreat(retreat);
            } else if (
                this.distanceToTarget() < this.attack_radius &&
                this.states.attack === "primed"
            )
                this.attack();

            if (this.break_until != null) {
                // Backing off behind its pack.
            } else if (retreat !== null) {
                // retreat() above moves it; it neither chases nor wanders.
            } else if (this.isInAggroDistance()) {
                if (this.states.movement !== "chasing") {
                    // Sight of the player wakes the pack; an alerted one passes nothing on.
                    const saw = !this.provoked;
                    this.setChasing();
                    if (saw) this.alertPack(false);
                }
                this.steer(now);
            } else {
                this.releaseSlot();
                this.role_state = "idle";
                if (this.target === (this.scene as GameSceneLike).player) {
                    this.target = null;
                    this.broke_off = false;
                    this.setIdle();
                    this.setWandering();
                }
            }

            if (this.movement?.target) {
                const speed = Math.min(this.body.maxVelocity.x, this.stats.speed);
                const accelerated =
                    this.movementBias === 0
                        ? 0
                        : Math.min(
                              speed,
                              this.body.speed + (200 * Math.abs(this.movementBias) * delta) / 1000
                          );
                this.body.setAcceleration(0);
                if (!this.movement.follow(accelerated, delta)) this.setIdle(true);
            }
            this.movementAnimationHandler();

            if (this.health.getValue() <= 0) this.emit("enemy:dead", this);
        }
    }

    /**
     * Moves as its role says (#1174). A taunted enemy, a melee one kiting
     * (flee), or one with no role just chases its target, as before roles.
     */
    steer(now: number): void {
        const target = this.target as (Point & object) | null;
        const role = this.role;
        if (!role || !target || this.taunted_by || (this.kite && isMeleeRole(role))) {
            this.releaseSlot();
            if (this.kite && this.isInCirclingDistance() && !this.circling)
                this.setCircling(this.kite());
            this.role_state = this.caution < 0 ? "fleeing" : "chasing";
            this.move({ bias: this.caution });
            return;
        }
        if (this.slot_target !== target) this.releaseSlot();
        if (isMeleeRole(role)) this.slot_target = target;
        const scene = this.scene as GameSceneLike;
        const plan = planRole(this as RoleFighter, target, {
            now,
            peers: this.active_group.children as unknown as Iterable<RoleFighter>,
            targeted: scene.selected === this,
            memory: this.role_memory,
        });
        this.role_state = plan.state;
        // A fleeing support bolts: full speed at once rather than ramping up.
        this.move({ target: plan.goal, bias: plan.state === "fleeing" ? FLEE_BURST_BIAS : 1 });
    }

    /** Frees its surround slot, if it holds one. */
    releaseSlot(): void {
        if (this.slot_target) slotsFor(this.slot_target).release(this);
        this.slot_target = null;
    }

    /** Share of the player's knockback it takes (#1174): brutes are hard to push back. */
    get knockback_mult(): number {
        return this.role === "brute" ? BRUTE_KNOCKBACK : 1;
    }

    /**
     * Runs straight away from the player while they are within `distance` px,
     * aiming for a point just past it; stops once clear (#1099). No circling,
     * wandering or minion foe meanwhile.
     */
    retreat(distance: number): void {
        const player = (this.scene as GameSceneLike).player;
        this.stopCircling();
        if (this.wandering_looped_timer) this.wandering_looped_timer.remove();
        this.foe = null;
        this.target = player;
        if (this.distance_to_player >= distance) {
            if (this.states.movement === "chasing") this.setIdle();
            return;
        }
        this.states.movement = "chasing";
        this.destination = null;
        const away = PhaserMath.Angle.BetweenPoints(player, this);
        const reach = distance + 16;
        const goal = {
            x: player.x + Math.cos(away) * reach,
            y: player.y + Math.sin(away) * reach,
        };
        this.movementBias = 1;
        this.movement ??= new MovementPath(this);
        this.movement.request(goal, 8);
    }

    setCircling(config: CirclingConfig): void {
        const { from, to, delay, duration, repeat, completeDelay } = this.kite?.() ?? config;
        this.caution = from;
        if (!this.circling) {
            this.circling = this.scene.tweens.addCounter({
                from,
                to,
                delay,
                ease: "CubicInOut",
                duration,
                yoyo: true,
                repeat,
                completeDelay,
                onComplete: () => {
                    this.stopCircling();
                    this.setCircling(config);
                },
                onUpdate: () => {
                    this.caution = this.circling!.getValue() ?? 1;
                    if (!this.isInCirclingDistance()) this.stopCircling();
                },
            });
        }
    }

    stopCircling(): void {
        if (this.circling) {
            this.circling.remove();
            this.circling = null;
        }
        this.caution = 1;
    }

    isInCirclingDistance(): boolean {
        return this.distanceToTarget() <= this.circling_radius;
    }

    isInAggroDistance(): boolean {
        // A taunted enemy chases its taunter from any distance.
        if (this.taunted_by && this.foe === this.taunted_by) return true;
        // So does a provoked one (#1175) its target, until it leashes.
        if (this.provoked && !this.foe) return true;
        return this.distanceToTarget() <= this.aggro_radius;
    }

    // How far off whoever it fights is: its minion foe, else the player.
    distanceToTarget(): number {
        return this.foe ? this.distance_to_foe : this.distance_to_player;
    }

    /**
     * Enemies attack minions they see before the player (#731). "Sees" is the
     * aggro radius, as for the player. An enemy already after the player keeps
     * the player; otherwise the nearest minion in its aggro radius becomes its
     * foe, unless the player is in it too and no further away. A foe that dies
     * or leaves the radius is dropped and the enemy settles back to idle, as
     * when the player gets away. No minions (or no allied group): no-op.
     */
    updateFoe(scene: GameSceneLike): void {
        // A taunt (#958) overrides everything: the taunter is the foe and the
        // target, at any distance, while it lasts.
        const taunter = this.taunter();
        this.taunted_by = taunter;
        if (taunter) {
            this.foe = taunter;
            this.target = taunter;
            this.distance_to_foe = PhaserMath.Distance.BetweenPoints(this, taunter);
            return;
        }
        const foe = this.foe;
        if (foe) {
            const distance = PhaserMath.Distance.BetweenPoints(this, foe);
            if (foe.alive && distance <= this.aggro_radius) {
                this.distance_to_foe = distance;
                return;
            }
            this.loseFoe(foe);
        }
        const allies = scene.allies;
        if (!allies || this.target === scene.player) return;
        const seen = allies.nearest(this, this.aggro_radius);
        if (!seen) return;
        if (
            this.distance_to_player <= this.aggro_radius &&
            this.distance_to_player <= seen.distance
        )
            return;
        this.foe = seen.minion;
        this.distance_to_foe = seen.distance;
    }

    /**
     * The live minion whose taunt this enemy holds (#958), the nearest when
     * several do; null when none. A taunt whose minion has died or gone is
     * ignored (its spell also removes it), so it never holds the enemy.
     */
    taunter(): Minion | null {
        let best: Minion | null = null;
        let nearest = Infinity;
        for (const { def, source } of this.effects?.list({ id: "taunt" }) ?? []) {
            const minion = source as Minion | undefined;
            if (def.id !== "taunt" || !minion?.alive) continue;
            const distance = PhaserMath.Distance.BetweenPoints(this, minion);
            if (distance < nearest) {
                best = minion;
                nearest = distance;
            }
        }
        return best;
    }

    loseFoe(foe: Minion): void {
        this.foe = null;
        this.distance_to_foe = Infinity;
        if (this.target !== foe) return;
        this.target = null;
        this.setIdle();
        this.setWandering();
    }

    // Control-state queries (#698): reactions read these by tag, never by spell.
    isStunned(): boolean {
        return (this.effects?.hasCC("stun") || this.effects?.hasCC("frozen")) ?? false;
    }

    isRooted(): boolean {
        return this.effects?.hasCC("root") ?? false;
    }

    /**
     * Holds a rooted enemy in place: no velocity, paused animation, no
     * collisions. Frees it once no root is left, unless dead (death() keeps
     * the corpse as it fell) or despawned (no body). `relock` re-applies the
     * hold on an already-rooted enemy (rootEnemy, on every application).
     */
    syncRootPhysics(relock = false): void {
        const rooted = this.isRooted();
        if (rooted === (this.rootHeld === true) && !(rooted && relock)) return;
        this.rootHeld = rooted;
        const body = this.body as Physics.Arcade.Body | null | undefined;
        if (rooted) {
            body?.setMaxVelocity(0, 0);
            this.monster.anims.pause();
            if (body) body.checkCollision.none = true;
            return;
        }
        if (!body || this.alive === false) return;
        body.setMaxVelocity(FREE_VELOCITY, FREE_VELOCITY);
        this.monster.anims.resume();
        body.checkCollision.none = false;
    }

    /** Frozen is a stun state, so a frozen enemy is also isStunned(). */
    isFrozen(): boolean {
        return this.effects?.hasCC("frozen") ?? false;
    }

    isSlowed(): boolean {
        return this.effects?.some({ where: isSlowEffect }) ?? false;
    }

    /** Ends every slow on this enemy early (a reaction consuming it). */
    consumeSlow(): void {
        this.effects?.consume({ where: isSlowEffect });
    }

    /**
     * One DoT pulse (#702): hits through the normal health path, credited to
     * whoever applied it and tagged with its kind (#701), then emits
     * ENEMY_DOT_TICK. No tick lands once dead or at 0 health.
     */
    dotTick({ def, source }: ActiveEffect, damage: number): void {
        if (!this.alive || this.health.getValue() <= 0) return;
        const kind = def.id as DotKind;
        const killer = source as DotSource;
        this.hit({
            power: damage,
            type: def.tick?.type,
            by: { killer, tags: [kind] },
            source: { kind: "dot", id: kind },
        });
        const event: DotTickEvent<Enemy> = { target: this, kind, source: killer, damage };
        this.scene_events.emit(ENEMY_DOT_TICK, event);
    }

    /**
     * Rebuilds `stats` from `base_stats` plus every active effect's summed
     * deltas (floored at 0), then syncs frozen physics. Runs on every change.
     */
    recalculateStats(): void {
        const stats: Record<string, unknown> = { ...this.base_stats };
        const deltas = this.effects?.deltas(stats as Record<string, number>) ?? {};
        for (const [key, delta] of Object.entries(deltas)) {
            stats[key] = Math.max(0, (stats[key] as number) + delta);
        }
        this.stats = stats as unknown as EnemyStats;
        this.syncFrozenPhysics();
        this.syncRootPhysics();
    }

    /**
     * A frozen (Petrify) enemy is immovable: collisions cannot push it. Saves the
     * body's own flag on entry and restores it on exit, so it is idempotent and
     * safe to call from any state change. `release` forces the restore (death,
     * cleanup) regardless of the bane state.
     */
    syncFrozenPhysics(release = false): void {
        const body = this.body as Physics.Arcade.Body | undefined;
        if (!body) return;
        const hold = !release && this.alive && this.isFrozen();
        if (hold && this.restoreImmovable === undefined) {
            this.restoreImmovable = body.immovable;
            body.immovable = true;
        } else if (!hold && this.restoreImmovable !== undefined) {
            body.immovable = this.restoreImmovable;
            this.restoreImmovable = undefined;
        }
    }

    /** Ends the frozen state early; other stuns keep running. */
    endFrozen(): void {
        this.effects?.remove({ where: (def) => def.cc === "frozen" });
    }

    /** Forced movement preserves control effects and ignores boss CC resistance (#707). */
    displaceTo(destination: Point, duration = 400): void {
        if (!this.alive || !this.body) return;
        this.movement?.cancel();
        this.displacement ??= new EnemyDisplacement(this);
        this.displacement.pull(this.scene.tweens, destination, duration);
    }

    /** Its signature move (#1170), if it has one. */
    signatureMove(): SignatureHandle | null {
        return (
            (this.abilities ?? []).find(
                (handle): handle is SignatureHandle => handle.kind === "signature"
            ) ?? null
        );
    }

    /** True while a signature move holds the enemy still (windup or charge). */
    signatureBusy(): boolean {
        return this.signatureMove()?.busy() ?? false;
    }

    isDisplaced(): boolean {
        return this.displacement?.active ?? false;
    }

    move({ target = this.target, bias = 1 }: MoveOptions = {}): void {
        if (!target || this.isStunned() || this.isDisplaced()) return;
        if (
            !("x" in target) ||
            !("y" in target) ||
            typeof target.x !== "number" ||
            typeof target.y !== "number"
        )
            return;
        this.movementBias = bias;
        this.movement ??= new MovementPath(this);
        // A negative caution is the existing circling/flee retreat intent.
        const goal =
            bias < 0
                ? { x: this.x + (this.x - target.x), y: this.y + (this.y - target.y) }
                : target;
        if (bias === 0) return;
        this.movement.request(goal, 8);
    }

    enemySpawned(): void {
        this.state = "spawned";

        this.player_collider = this.scene.physics.add.collider(
            (this.scene as GameSceneLike).player.hero,
            this
        );

        this.on("pointerdown", () => {
            if ((this.scene as GameSceneLike).player.casting.consumeTargetTap(this)) return;
            this.scene.events.emit("pointerdown:enemy", this);
            this.select();
        });

        this.setIdle();
        this.setWandering();
    }

    setIdle(preservePath = false): void {
        if (!preservePath) this.movement?.cancel();
        this.states.movement = "idle";
        this.body.setAcceleration(0);
        this.body.setVelocity(0);
        this.monster.idle();
    }

    wander(): void {
        this.states.movement = "wandering";
        const point = new PhaserMath.Vector2();
        point.x = this.home.x + Math.floor(Math.random() * 61) - 30;
        point.y = this.home.y + Math.floor(Math.random() * 61) - 30;
        this.destination = point;
        // this.scene.physics.add.staticImage(point.x, point.y, 'blank-gif');

        this.move({ target: point });
    }

    setWandering(): void {
        // One wander loop at a time. The miniboss is built already targeting the
        // player, so its first update calls this again while the constructor's
        // loop is live; overwriting the reference orphaned that loop, which kept
        // calling move() after a despawn had destroyed the body.
        this.wandering_looped_timer?.remove();
        this.wandering_looped_timer = this.scene.time.addEvent({
            delay: 2000 + Math.random() * 1000,
            callback: () => this.wander(),
            callbackScope: this,
            loop: true,
        });
    }

    setChasing(): void {
        const now = this.scene?.time?.now;
        // A chase that pauses (its path ends, it idles a frame) keeps its target,
        // so only a fresh one stamps the engage time. One handed a target before
        // its first chase (lab spawns) has never been stamped.
        if ((!this.target || this.engaged_at === null) && now !== undefined) {
            this.engaged_at = now;
            this.last_exchange_at = now;
        }
        this.states.movement = "chasing";
        this.body.setAcceleration(0);
        if (this.wandering_looped_timer) {
            this.wandering_looped_timer.remove();
        }
        this.target = this.foe ?? (this.scene as GameSceneLike).player;
        this.destination = null;
    }

    movementAnimationHandler(): void {
        const is_moving = this.body.velocity.x !== 0 || this.body.velocity.y !== 0;
        if (!is_moving) {
            this.monster.idle();
            return;
        }
        const keys = animationKeys(this.key);
        this.monster.walk(this.body.velocity.x < 0 ? keys.walkLeft : keys.walkRight);
    }

    /**
     * Sets this enemy's stats from its creature's `stats` at `difficulty`
     * (#596): health and damage scale, and with them the XP it is worth
     * (killXp of its max health at its level, #1153); coins and gems it drops
     * are worth `difficulty` × more. Healing is a fraction of max health, so it
     * scales on its own.
     */
    scaleToDifficulty(stats: EnemyStats, coin_multiplier: number, difficulty: number): void {
        this.difficulty = difficulty;
        this.level = difficultyLevel(difficulty);
        this.coin_multiplier = coin_multiplier * difficulty;
        this.base_stats = applyDifficulty(stats, difficulty);
        this.stats = { ...this.base_stats };
        this.stats.health_value = this.stats.health_max;
        this.xp = Math.round(killXp(this.stats.health_max, this.level));
    }

    /**
     * Flags a summoned minion or split child (#628): worth no XP, and dropLoot
     * skips it. `health_max`, when given, replaces its scaled max health.
     */
    makeMinion({ health_max }: MinionOptions): void {
        this.minion = true;
        this.xp = 0;
        if (health_max === undefined) return;
        this.base_stats.health_max = health_max;
        this.stats.health_max = health_max;
        this.stats.health_value = health_max;
    }

    setStats(attributes: EnemyAttributes, wave_multiplier: number): EnemyStats {
        // Stats get adjusted individually as wave go on.
        const stats: Partial<EnemyAttributes> = {};
        stats.damage = Math.round(attributes.damage * (wave_multiplier / 5 + 1));
        stats.health_max = attributes.health_max * (wave_multiplier + 1);
        stats.attack_speed = attributes.attack_speed - wave_multiplier / 50;

        return { ...attributes, ...stats } as EnemyAttributes;
    }

    // One ring per scene, moved to whichever enemy is selected (#533).
    select(): void {
        SelectionRing.for(this.scene).attach(this);
        this.selected = true;
        (this.scene as GameSceneLike).selected = this;
    }

    deselect(): void {
        if (this.selected) {
            SelectionRing.for(this.scene).detach(this);
            this.selected = false;
            (this.scene as GameSceneLike).selected = null;
        }
    }

    /**
     * The single sink for damage dealt to an enemy. A hit credited to the
     * player or their minions also emits PLAYER_DAMAGE_DEALT
     * once on the scene, with the health it actually removed (#704).
     */
    hit({ power: dealt, type = "physical", crit, by, source }: HitParams): void {
        // Walking home after a leash (#1175): untouchable.
        if (this.leashing) return;
        const credited = source ?? (by?.killer === "minion" ? MINION_SOURCE : UNNAMED_SOURCE);
        const playerOwned = by?.killer !== "enemy" && isPlayerOwned(credited);
        // Crit damage passives (combat extras): every player-owned crit lands
        // harder, on top of the crit multiplier the hit already carries. School
        // damage (epic augments, e.g. Inner Blaze): a player spell hit takes its
        // exact school's damage bonus; weapon, DoT, minion and thorns hits don't.
        // Vulnerability (e.g. Enfeeble + Withering): every player-owned hit on an
        // enemy holding a damage-taken effect lands harder.
        const power = !playerOwned
            ? dealt
            : dealt *
              (crit
                  ? critDamageMultiplier(resolveCombatExtras(store.getState().game).critDamage)
                  : 1) *
              playerSourceDamageMultiplier(credited) *
              (this.effects?.damageTakenMultiplier() ?? 1);
        const before = this.health.getValue();
        this.health.adjustValue(-power, type, crit);
        const after = this.health.getValue();
        this.kill_ledger ??= new KillLedger();
        this.kill_ledger.record(by, after);
        if (by?.killer === "enemy") return;
        this.last_exchange_at = this.scene?.time?.now ?? this.last_exchange_at;
        if (this.alive && after > 0) this.onPulled();
        const event: PlayerDamageEvent<Enemy> = {
            target: this,
            amount: Math.max(0, before - after),
            power,
            type,
            crit: crit === true,
            source: credited,
        };
        this.scene_events.emit(PLAYER_DAMAGE_DEALT, event);
    }

    /**
     * The death snapshot (#701): where it fell, what it was, the banes, DoTs
     * and marks on it, and who killed it. Taken before death() clears its DoTs.
     */
    deathContext(): DeathContext {
        const credit = (this.kill_ledger ?? new KillLedger()).creditAt(this.health.getValue());
        return {
            id: this.uuid,
            x: this.x,
            y: this.y,
            key: this.key,
            bestiaryId: this.bestiaryId(),
            combat_type: this.combat_type,
            level: this.level,
            stats: { ...this.base_stats },
            sprite_scale: this.sprite_scale ?? 1,
            scale: this.scale,
            boss: this.boss,
            minion: this.minion,
            banes: (
                this.effects?.list({ polarity: "debuff", where: (def) => !isTicking(def) }) ?? []
            ).map(snapshotBane),
            dots: this.banes.dots(),
            // Reserved legacy field; delayed-damage effects use banes (#721).
            marks: [],
            killer: credit.killer,
            killedBy: credit.tags,
        };
    }

    death(): void {
        this.displacement?.stop(false);
        this.movement?.cancel();
        // The corpse leaves the feet sort (BiomeScene.sortCharactersByFeet
        // skips inactive enemies), so pin it where it has always decomposed:
        // its middle, the depth update() used to write in the frame it died.
        this.setDepth(this.y);
        this.state = "dead";
        this.foe = null;
        this.taunted_by = null;
        this.releaseSlot();
        if (this.circling) this.circling.remove();
        if (this.wandering_looped_timer) this.wandering_looped_timer.remove();
        this.deselect();
        this.health.remove();
        this.scene.events.off("pointerdown:enemy", this.deselect, this);
        this.scene.events.off("pointerdown:game", this.deselect, this);
        // Before the DoTs are cleared below: the snapshot holds them.
        const context = this.deathContext();
        this.scene.events.emit("enemy:dead", this);
        this.scene.events.emit(ENEMY_KILLED, context);
        // Bestiary (#636): minions are not kills, like they are worth no XP.
        if (!this.minion) store.dispatch(recordKill(this.bestiaryId()));
        this.monster.death();
        this.alive = false;
        this.syncFrozenPhysics();
        this.banes.clearDots();
        // A corpse is not rooted; its body is disabled below, so nothing is freed.
        this.effects?.remove({ id: "root" });
        this.active = false;
        if (this.input) this.input.enabled = false;
        this.scene.physics.world.disable(this);
        (this.scene as GameSceneLike).enemies.remove(this);
        (this.scene as GameSceneLike).active_enemies.remove(this);
        this.decompose(context);
        this.dropLoot();
    }

    /**
     * Fades the corpse out over 10 s, then destroys it. While it fades it is
     * in the scene's corpse registry (#701); a consumer can claim it once,
     * which ends the fade and removes it at once.
     */
    decompose(context: DeathContext = this.deathContext()): void {
        const corpses = Corpses.for(this.scene);
        this.corpse_registry = corpses;
        this.decay = this.scene.tweens.add({
            targets: this,
            alpha: 0,
            ease: "Power1",
            duration: 10000,
            onComplete: () => {
                this.decay = null;
                this.destroy();
            },
        });
        this.corpse = corpses.add(context, () => {
            this.decay?.remove();
            this.decay = null;
            this.destroy();
        });
    }

    /**
     * Silent removal for an enemy the player left far behind (#456): no loot,
     * no XP, no death animation, and it does not count as a kill, so it never
     * emits `enemy:dead`. `enemy:despawned` goes out first, while the enemy is
     * still selected, so the player can tell whether it was chasing this one.
     */
    despawn(): void {
        if (!this.alive) return;
        this.alive = false;
        this.state = "despawned";
        this.active = false;

        const scene = this.scene as GameSceneLike;
        this.scene_events.emit("enemy:despawned", this);
        this.deselect();
        scene.enemies.remove(this);
        scene.active_enemies.remove(this);
        this.destroy();
    }

    /**
     * Releases everything the enemy registered outside itself. Idempotent: it
     * runs on DESTROY and on scene SHUTDOWN, and either can come first.
     * Listeners on the enemy's own emitter go with destroy().
     */
    cleanup(): void {
        this.displacement?.stop(false);
        this.syncFrozenPhysics(true);
        this.movement?.cleanup();
        this.wandering_looped_timer?.remove();
        this.wandering_looped_timer = null;
        this.swing?.remove(false);
        this.swing = null;
        this.circling?.remove();
        this.circling = null;
        this.banes?.clearDots();
        this.effects?.cleanup();
        // Destroyed or torn down mid-fade: no longer a corpse anything can claim.
        this.decay?.remove();
        this.decay = null;
        if (this.corpse) this.corpse_registry?.remove(this.corpse);
        this.corpse = null;
        releaseAbilities(this.abilities ?? []);
        this.abilities = [];
        this.foe = null;
        this.taunted_by = null;
        this.releaseSlot();

        // Removal from a world that has already shut down is a safe no-op, but
        // destroy() nulls the collider's world, so it must only run once.
        this.player_collider?.destroy();
        this.player_collider = undefined;

        this.scene_events.off("pointerdown:game", this.deselect, this);
        this.scene_events.off("pointerdown:enemy", this.deselect, this);
        this.scene_events.off(Scenes.Events.SHUTDOWN, this.cleanup, this);
    }

    /**
     * Draws the sprite `scale` times over (#631) and nothing else: the
     * container — body, hitbox, health bar, level label — keeps a regular
     * creature's size. Grows up from its feet, so it stands where a regular
     * one would; the baked art sits in the bottom half of its cell, so at 2×
     * it still clears the bar (past 2× the constructor lifts the bar and
     * label: `hudLift`).
     */
    scaleSprite(scale: number): void {
        this.monster.setScale(scale);
        this.monster.y = (this.monster.height * (1 - scale)) / 2;
    }

    /** This creature's bestiary entry (#636): its species; Miniboss overrides. */
    bestiaryId(): string {
        return this.key;
    }

    dropLoot(): void {
        if (this.minion || !this.loot_table) return;

        dropLoot(this.loot_table, {
            scene: this.scene,
            x: this.x,
            y: this.y,
            entry: this.bestiaryId(),
            species: this.key,
            boss: this.boss,
            // Passive tiers roll on the loot-boost scale, not the stat multiplier (#1153).
            difficulty: lootDifficulty(this.difficulty ?? 1),
            tier: this.tier,
            coin_multiplier: this.coin_multiplier ?? 1,
        });
    }

    // Pack tactics (#1175) ------------------------------------------------

    /** Fighting: chasing, circling or attacking, and not walking home. */
    isEngaged(): boolean {
        return Boolean(this.target) && !this.leashing && this.state === "spawned";
    }

    isLeashing(): boolean {
        return this.leashing;
    }

    /** Minibosses and bosses never leash. */
    get leashes(): boolean {
        return !this.boss;
    }

    /** Too far from its spawn, or too long without a hit either way. */
    /**
     * Close by its target it is still fighting (waiting on a surround slot, or
     * backing off behind its pack), even with no hit either way, so the 8s
     * no-exchange clock restarts and it doesn't leash mid-fight.
     */
    keepFightClock(): void {
        if (this.isEngaged() && this.distanceToTarget() <= LEASH_CLOSE)
            this.last_exchange_at = this.scene?.time?.now ?? this.last_exchange_at;
    }

    shouldGiveUp(): boolean {
        const now = this.scene?.time?.now;
        if (!this.home || now === undefined) return false;
        const fromHome = PhaserMath.Distance.BetweenPoints(this, this.home);
        return shouldLeash(fromHome, now - this.last_exchange_at, this.leashes);
    }

    /**
     * Hit by the player or one of theirs: it comes for the player from any
     * distance, and the alert goes out to its pack and anything close by.
     */
    onPulled(): void {
        if (this.state !== "spawned" || !this.scene?.time || this.isEngaged()) return;
        this.provoke();
        this.alertPack(true);
    }

    /** Chases the player from any distance, until it leashes. */
    provoke(): void {
        if (!this.alive || this.leashing || this.state !== "spawned") return;
        this.provoked = true;
        if (this.states.movement !== "chasing") this.setChasing();
    }

    /**
     * Wakes packmates within PACK_ALERT_RADIUS and, for a hit, any enemy within
     * HIT_ALERT_RADIUS, each after a short stagger. Alerts don't chain: those
     * woken pass nothing on.
     */
    alertPack(hit: boolean): void {
        const now = this.scene?.time?.now;
        if (now === undefined) return;
        const others = (this.active_group?.getChildren() ?? []) as unknown as Enemy[];
        for (const other of alertReach<Enemy>(this, others, hit)) {
            const due = now + alertDelay();
            other.alert_due = other.alert_due === null ? due : Math.min(other.alert_due, due);
        }
    }

    /** Joins the fight once a pending pack alert falls due. */
    wakeIfDue(): void {
        const due = this.alert_due;
        if (due == null || this.scene.time.now < due) return;
        this.alert_due = null;
        if (!this.isEngaged()) this.provoke();
    }

    isBreakingOff(): boolean {
        return this.break_until != null;
    }

    /**
     * Break off (#1175): a support or skirmisher below 25% health backs off
     * behind a fighting packmate for a few seconds, once per fight. Returns
     * true while it is breaking off (it moved this frame).
     */
    breakOff(now: number): boolean {
        const target = this.target as (Point & object) | null;
        if (!target) {
            this.break_until = null;
            return false;
        }
        if (this.break_until == null) {
            // Cheap checks first: the cover search walks the whole group.
            if (this.broke_off || !this.pack) return false;
            const share = this.health.getValue() / this.health.stats.max;
            const ready = {
                role: this.role ?? null,
                share,
                alreadyBrokeOff: false,
                hasCover: true,
            };
            if (!shouldBreakOff(ready)) return false;
            if (!shouldBreakOff({ ...ready, hasCover: this.breakOffCover() !== null }))
                return false;
            this.broke_off = true;
            this.break_until = now + BREAK_OFF_MS;
            // It means to come back: backing off past its sight doesn't end the
            // fight (it chases from any distance, as a pulled enemy does).
            this.provoked = true;
            this.releaseSlot();
            // Straight back from its target, to beyond its cover (never toward
            // the target, even when its cover stands further forward).
            const cover = this.breakOffCover();
            const angle = this.breakOffAngle(target);
            const behind =
                Math.max(
                    PhaserMath.Distance.BetweenPoints(target, this),
                    cover ? PhaserMath.Distance.BetweenPoints(target, cover) : 0
                ) + BREAK_OFF_BEHIND;
            this.break_goal = {
                x: target.x + Math.cos(angle) * behind,
                y: target.y + Math.sin(angle) * behind,
            };
        }
        if (now >= this.break_until) {
            this.break_until = null;
            this.break_goal = null;
            // A fresh route back into the fight, not the finished one.
            this.movement?.cancel();
            return false;
        }
        // Blocked a moment (a packmate in the way): a finished route to the same
        // goal is never re-requested, so clear it to plan again.
        if (this.movement && !this.movement.target) this.movement.cancel();
        this.role_state = "fleeing";
        const goal = this.break_goal ?? { x: this.x, y: this.y };
        this.move({ target: goal, bias: FLEE_BURST_BIAS });
        // No route (the planner found none from here): step straight for it;
        // the map's colliders still stop it at walls.
        if (this.movement && !this.movement.target && !this.isStunned() && !this.isDisplaced())
            this.scene.physics?.moveTo(this, goal.x, goal.y, this.stats.speed);
        return true;
    }

    /**
     * Which way to back off: straight away from the target, or up to 60° off
     * it, whichever passes furthest from the other enemies (so it doesn't walk
     * into its own pack and get stuck).
     */
    breakOffAngle(target: Point): number {
        const straight = PhaserMath.Angle.BetweenPoints(target, this);
        const others = ((this.active_group?.getChildren() ?? []) as unknown as Enemy[]).filter(
            (o) => o !== this && o.alive
        );
        if (others.length === 0) return straight;
        let best = straight;
        let bestClear = -1;
        for (const offset of BREAK_OFF_ANGLES) {
            const angle = straight + offset;
            let clear = Infinity;
            for (const step of [30, 60, 90]) {
                const x = this.x + Math.cos(angle) * step;
                const y = this.y + Math.sin(angle) * step;
                for (const o of others) clear = Math.min(clear, Math.hypot(o.x - x, o.y - y));
            }
            // Ties (and anything clear enough) favour the straighter way.
            if (clear > bestClear + 8) {
                best = angle;
                bestClear = clear;
            }
        }
        return best;
    }

    /** The nearest packmate fighting within BREAK_OFF_COVER_RADIUS, or null. */
    breakOffCover(): Enemy | null {
        if (!this.pack) return null;
        let best: Enemy | null = null;
        let nearest = BREAK_OFF_COVER_RADIUS;
        for (const other of (this.active_group?.getChildren() ?? []) as unknown as Enemy[]) {
            if (other === this || other.pack !== this.pack || !other.alive) continue;
            if (!other.isEngaged?.()) continue;
            const d = PhaserMath.Distance.BetweenPoints(this, other);
            if (d <= nearest) {
                best = other;
                nearest = d;
            }
        }
        return best;
    }

    /** Gives up the chase and walks back to its spawn (#1175). */
    startLeash(): void {
        this.leashing = true;
        this.engaged_at = null;
        this.break_until = null;
        this.alert_due = null;
        this.provoked = false;
        this.foe = null;
        this.distance_to_foe = Infinity;
        this.target = null;
        this.stopCircling();
        this.wandering_looped_timer?.remove();
        this.wandering_looped_timer = null;
        this.states.movement = "leashing";
        this.movementBias = 1;
        this.movement ??= new MovementPath(this);
        this.movement.request(this.home, HOME_RADIUS / 4);
    }

    /** One frame of the walk home; home, it heals to full and settles. */
    walkHome(delta: number): void {
        if (this.settle_until != null) {
            if (this.scene.time.now >= this.settle_until) this.endLeash();
            return;
        }
        if (PhaserMath.Distance.BetweenPoints(this, this.home) <= HOME_RADIUS) {
            this.arriveHome();
            return;
        }
        const movement = (this.movement ??= new MovementPath(this));
        if (!movement.target) movement.request(this.home, HOME_RADIUS / 4);
        const speed = Math.min(this.body.maxVelocity.x, this.stats.speed);
        this.body.setAcceleration(0);
        const moving = movement.follow(speed, delta);
        if (!moving || PhaserMath.Distance.BetweenPoints(this, this.home) <= HOME_RADIUS) {
            this.arriveHome();
            return;
        }
        this.movementAnimationHandler();
    }

    /** Home: full health, then a short stand before it can be pulled again. */
    arriveHome(): void {
        this.health.setValue(this.stats.health_max);
        this.setIdle();
        this.settle_until = this.scene.time.now + LEASH_SETTLE_MS;
    }

    endLeash(): void {
        this.leashing = false;
        this.broke_off = false;
        this.settle_until = null;
        this.setIdle();
        this.setWandering();
    }

    attack(): void {
        if (this.states.attack === "primed") {
            this.states.attack = "recovering";
            // A minion foe (#731) takes the hit directly, then on-hit effects
            // follow it (ENEMY_HIT_MINION); only hits on the player go out as
            // "enemy:attack" (its damage, banes, retaliation).
            const minion = this.foe;
            const target = minion ?? (this.scene as GameSceneLike).player;
            const damage = this.stats.damage;
            const combat_type = this.combat_type;
            const events = this.scene.events;
            const land = (): void => {
                this.last_exchange_at = this.scene?.time?.now ?? this.last_exchange_at;
                if (!minion) {
                    events.emit("enemy:attack", damage, combat_type, this);
                    return;
                }
                minion.hit(damage, this);
                events.emit(ENEMY_HIT_MINION, damage, combat_type, this, minion);
            };
            if (combat_type === "ranged") {
                // Ranged attack: a homing bolt; the hit lands on impact.
                new Projectile({
                    scene: this.scene,
                    x: this.x,
                    y: this.y - 10,
                    key: "enemy-bolt",
                    frame: 0,
                    speed: 400,
                    target,
                    onImpact: () => {
                        playSfx("explosion");
                        land();
                        this.impactBurst(target);
                    },
                });
            } else {
                // Melee (and healer) auto-attacks land at once: the hit sound
                // plays with them. Ranged bolts explode on impact above.
                this.swipe(target);
                land();
                playSfx("hurt");
            }
            this.attack_ready = false;
            this.swing = this.scene.time.addEvent({
                delay: this.stats.attack_speed * 1000,
                callback: this.attackReady,
                callbackScope: this,
                loop: true,
            });
        }
    }

    // Point the swoosh at the target and play it.
    swipe(target: { x: number; y: number }): void {
        const angle = PhaserMath.RadToDeg(Math.atan2(target.y - this.y, target.x - this.x));
        this.weapon.setAngle(angle);
        this.weapon.swoosh();
    }

    // Bolt impact VFX, like the player's fireball impact: plays the bolt
    // sheet on the target, tracking it, then removes itself. Only its own
    // listeners, so destroy() releases everything.
    impactBurst(target: { x: number; y: number }): void {
        if (!this.scene) return;
        const burst = this.scene.add.sprite(target.x, target.y, "enemy-bolt", 0);
        burst.setDepth(target.y + 1);
        burst.on(Animations.Events.ANIMATION_UPDATE, () => {
            burst.setPosition(target.x, target.y);
            burst.setDepth(target.y + 1);
        });
        burst.once(Animations.Events.ANIMATION_COMPLETE, () => burst.destroy());
        burst.play("enemy-bolt-impact");
    }

    attackReady(): void {
        this.states.attack = "primed";
        if (this.swing) {
            this.swing.remove(false);
        }
    }

    showDebugInfo(): void {
        if (
            this.scene.sys.game.config.physics.arcade &&
            this.scene.sys.game.config.physics.arcade.debug
        ) {
            this.scene.input.enableDebug(this, 0xff00ff);
            this.add([
                this.scene.add.arc(0, 0, this.attack_radius).setStrokeStyle(1, 0x00ffff),
                this.scene.add.arc(0, 0, this.aggro_radius).setStrokeStyle(1, 0xff1111),
                this.scene.add.arc(0, 0, this.circling_radius).setStrokeStyle(1, 0x550055, 0.5),
            ]);
        }
    }
}

export default Enemy;
