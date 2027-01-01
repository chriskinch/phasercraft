import { Math as PhaserMath, GameObjects, Geom, Scene, Physics, Display } from "phaser";
import { v4 as uuid } from "uuid";
import Hero from "./Hero";
import PlayerStateHistory from "./PlayerStateHistory";
import type { PlayerStateSample } from "./PlayerStateHistory";
import MovementPath from "@entities/MovementPath";
import Weapon from "@entities/Weapon";
import { playSfx } from "@services/sfx";
import { createSpell } from "@entities/Spells/AssignSpell";
import type Spell from "@entities/Spells/Spell";
import CastingController from "@entities/Spells/CastingController";
import AssignResource, {
    AssignResourceType,
    AssignResourceName,
} from "@entities/Resources/AssignResource";
import targetVector from "@helpers/targetVector";
import Boons from "@entities/UI/Boons";
import PlayerBanes from "@entities/UI/PlayerBanes";
import StatusOverlays from "@entities/UI/StatusOverlays";
import { playHitFx } from "@entities/UI/hitFx";
import type Health from "@entities/Resources/Health";
import store from "@store";
import { puffDust } from "./dashDust";
import { addXP, setBaseStats, setLevel, setPlayerStacks, setStats } from "@store/gameReducer";
import isEmpty from "lodash/isEmpty";
import mapStateToData from "@helpers/mapStateToData";
import CombatText from "../UI/CombatText";
import CastBar from "@entities/UI/CastBar";
import Projectile from "@entities/Weapons/Projectile";
import { ABILITY_SLOTS } from "@/types/game";
import { MAX_PLAYER_LEVEL, xpForLevel } from "@/lib/playerLevel";
import { xpFalloff } from "@helpers/levelBands";
import { ccDurationMultFor } from "@/lib/passives";
import {
    ASCENDED_CLASS_DEFS,
    playerAttackProjectile,
    playerLook,
    type Ascension,
} from "@/config/classes";
import type {
    CombatType,
    PlayerOptions,
    PlayerStats,
    SpellLevel,
    SpellProjectileConfig,
    SpellType,
} from "@/types/game";
import type Enemy from "@entities/Enemy/Enemy";
import { PLAYER_DAMAGE_DEALT, THORNS_SOURCE, WEAPON_SOURCE } from "@entities/Enemy/events";
import type { PlayerDamageEvent } from "@entities/Enemy/events";
import { applySpellHitAugments } from "@entities/Spells/spellHitAugments";
import { applySpellCastAugments } from "@entities/Spells/spellCastAugments";
import type { SpellCaster } from "@entities/Spells/spellCastAugments";
import DamageReductionStacks from "./DamageReductionStacks";
import { PlayerDash, dashBehaviourFor, type DashOwner } from "./Dash";
import { setDashCooldown } from "@store/runtimeReducer";
import type { DamageReductionStack } from "./DamageReductionStacks";
import type { SpellHitTarget } from "@entities/Spells/spellHitAugments";
import { playerAugments, playerSourceLifesteal } from "@helpers/playerAugments";
import {
    isPlayerOwned,
    lifestealHeal,
    mitigateIncoming,
    resolveCombatExtras,
    thornsDamage,
} from "@/lib/combatExtras";
import { PLAYER_STRUCK, PLAYER_WEAPON_ATTACK, type PlayerWeaponAttack } from "./events";
import type { GameSceneLike } from "@/types/scene";
import * as converter from "number-to-words";

interface Destination {
    x: number | null;
    y: number | null;
}

// A spell occupying a HUD slot, with the id it was built from.
interface SlottedSpell {
    type: SpellType;
    spell: Spell;
}

interface DrawBarOptions {
    colour: number;
    width: number;
    height: number;
    depth: number;
}

/**
 * y of the bars and LEVEL+ text above the player, relative to the top of the
 * enemy collider (Hero.colliderTop()), so they follow the box down to the
 * scaled sprite's feet. main's gaps above that box, raised 8px so the resource
 * bar (6px tall) clears the tallest art in any frame (weapon tips, the cleric's
 * hat) by 2px.
 */
/** How long the lean frame stays up after a dash lands (ms). */
const DASH_LANDING_HOLD_MS = 60;

const unit = (x: number, y: number): { x: number; y: number } => {
    const length = Math.hypot(x, y);
    return length ? { x: x / length, y: y / length } : { x: 0, y: 0 };
};

export const PLAYER_OVERHEAD_Y = {
    shield: -32,
    health: -27,
    resource: -22,
    levelText: -22,
} as const;

export interface IncomingDamage {
    damage: number;
    attackType?: CombatType;
    attacker?: Enemy;
}

class Player extends GameObjects.Container implements SpellCaster, DashOwner {
    public classification: string;
    public name: string;
    public uuid: string;
    private subscriptions: (() => void)[] = [];
    // The scene's event emitter, captured at construction. cleanup() cannot reach
    // it via `this.scene`: the display list destroys game objects from its own
    // SHUTDOWN listener, registered at scene boot and so ahead of anything
    // create() adds, which clears `this.scene` before cleanup() runs.
    private scene_events!: Phaser.Events.EventEmitter;
    public history?: PlayerStateHistory;
    public hero: Hero;
    public boons: Boons;
    // Banes on the player (#624): `player.banes.apply({ kind: "poison" })`.
    public banes: PlayerBanes;
    // Pixel overlays for the lingering effects on the player (#1226).
    public statusOverlays?: StatusOverlays;
    // Short stacking DR buffs from cast augments (e.g. Devotion); scene clock.
    private damageReductionStacks?: DamageReductionStacks;
    public alive: boolean;
    // Control-state edges (#639), so a stun/root acts once when it starts.
    private controlHeld = false;
    private controlStunned = false;
    // The body's own immovable flag, saved while frozen.
    private restoreImmovable: boolean | undefined;
    public attack_ready: boolean;
    public delay: number;
    public destination: Destination;
    private movement?: MovementPath;
    private movementDelta = 1000 / 60;
    public health: AssignResourceType;
    public resource: AssignResourceType;
    public shield: AssignResourceType;
    public weapon: Weapon;
    public stats!: PlayerStats;
    // One entry per HUD slot (index = slot = hotkey order); null = empty slot.
    private slotted: (SlottedSpell | null)[] = [];
    public mouse!: Phaser.Input.Pointer;
    public dragging!: boolean;
    // Set while a Charge dash owns the player's position; pauses the auto-attack chase.
    public dashing = false;
    /** Texture key of the class sheet in use (the dash lean is looked up by it). */
    private sheet = "player";
    /** Which way the player last walked; a touch dash with no move goes this way. */
    private facingLeft = false;
    /** Where the current dash started, for its kick-off dust direction. */
    private dashFrom?: { x: number; y: number };
    public attack_delay!: Phaser.Time.TimerEvent | null;
    public swing: Phaser.Time.TimerEvent | null = null;
    public body!: Physics.Arcade.Body;
    // Owns the cast flow (priming, approach, wind-ups, interrupts).
    public casting!: CastingController;
    // Space's down time at the last dash press handled (see update); undefined
    // until the first frame, so a press from before this player never dashes.
    private lastDashPressAt?: number;
    // The dash (#1168): Space toward the pointer, or the HUD button along the move.
    public dash!: PlayerDash;
    // The base class's sheet/resource and the stats its resource bar is built
    // from, kept so an ascension change can rebuild the look live.
    private base_resource_type?: string;
    private resource_options: Record<string, unknown> = {};
    // Ranged classes set this to fire their basic attack as a homing
    // projectile (damage on impact) instead of an instant melee swing.
    private base_attack_projectile?: SpellProjectileConfig;
    public attack_projectile?: SpellProjectileConfig;
    public castBar!: CastBar;

    constructor({
        scene,
        x,
        y,
        abilities,
        classification = "",
        stats,
        resource_type,
        immovable = true,
        attack_projectile,
    }: PlayerOptions) {
        super(scene, x, y);
        this.classification = classification;
        this.base_resource_type = resource_type;
        this.resource_options = { ...stats };
        this.base_attack_projectile = attack_projectile;
        const ascension = store.getState().game.ascension;
        this.attack_projectile = playerAttackProjectile(attack_projectile, ascension);
        this.name = "player";
        this.uuid = uuid();
        // Ascended: the ascended class's fixed resource and sprite replace the
        // base class's (docs/specs/ascension.md), along with auto-attack reach.
        const look = playerLook(classification, resource_type, ascension);
        const base_stats: PlayerStats = {
            ...stats,
            resource_type: look.resource_type,
            ...(ascension ? { range: ASCENDED_CLASS_DEFS[ascension.class].autoAttack.range } : {}),
        };
        // Adding this in place for when there is a stats state when resuming from gameover or a save.
        if (isEmpty(store.getState().game.base_stats)) store.dispatch(setBaseStats(base_stats));
        if (isEmpty(store.getState().game.stats)) store.dispatch(setStats(base_stats));

        this.hero = new Hero({
            scene: scene,
            key: "player",
        });
        this.add(this.hero);

        this.setSize(this.hero.width, this.hero.height);
        scene.physics.world.enable(this);
        scene.add.existing(this);

        this.body.collideWorldBounds = true;
        this.body.immovable = immovable;
        this.body.setFriction(0, 0);

        this.setCollisionBox();

        this.boons = new Boons(this.scene, this);
        this.banes = new PlayerBanes(this.scene, this);
        this.statusOverlays = new StatusOverlays(this.scene, this, this.hero);

        this.alive = true;
        this.attack_ready = true;
        this.delay = 0;
        this.destination = {
            x: null,
            y: null,
        };

        this.createAnimations(look.texture);
        this.setExperience();

        const overheadTop = this.hero.colliderTop();

        this.health = AssignResource("Health", {
            container: this,
            scene: scene,
            x: -14,
            y: overheadTop + PLAYER_OVERHEAD_Y.health,
            ...stats,
        });
        this.add(this.health);
        this.history = new PlayerStateHistory(scene, () => ({
            health: this.health.stats.value,
            x: this.x,
            y: this.y,
        }));

        this.once("destroy", this.history.cleanup, this.history);

        this.resource = AssignResource(look.resource_type as AssignResourceName, {
            container: this,
            scene: scene,
            x: -14,
            y: overheadTop + PLAYER_OVERHEAD_Y.resource,
            ...stats,
        });
        this.add(this.resource);

        this.shield = AssignResource("Shield", {
            container: this,
            scene: scene,
            x: -14,
            y: overheadTop + PLAYER_OVERHEAD_Y.shield,
            ...stats,
        });
        this.add(this.shield);

        this.weapon = new Weapon({ scene: scene, key: "weapon-swooch" });
        this.add(this.weapon);

        this.subscriptions.push(
            mapStateToData("stats", (stats: unknown) => {
                // Store stats might have different properties, so we handle the conversion
                this.stats = stats as PlayerStats;
                this.banes.refreshStats();
            })
        );
        this.subscriptions.push(
            mapStateToData(
                "level.currentLevel",
                (level: unknown) => {
                    if (typeof level === "number") {
                        this.LevelUp(level);
                    }
                },
                { init: false }
            )
        );
        // Ascend / respec / god-mode ascend apply live (maintainer, 2026-10-16).
        // Before watchLoadout(): the resource swaps before the loadout sync
        // unslots dormant spells.
        this.watchAscension();

        this.scene_events = scene.events;
        this.damageReductionStacks = new DamageReductionStacks(scene.time, (source, stacks) =>
            this.mirrorStacks(source, stacks)
        );

        scene.events.once("player:dead", this.death, this);
        scene.events.on("enemy:attack", this.hit, this);
        scene.events.on(PLAYER_STRUCK, this.struck, this);
        scene.events.on(PLAYER_DAMAGE_DEALT, this.lifesteal, this);
        scene.events.on(PLAYER_DAMAGE_DEALT, this.spellHitAugments, this);
        scene.events.on("spell:cast", this.spellCastAugments, this);
        this.health.on("change", this.healthChanged);

        // Created before the spells so their disable path can notify it.
        this.casting = new CastingController({
            scene: scene as GameSceneLike,
            player: this,
        });
        this.castBar = new CastBar(scene, this);
        this.dash = new PlayerDash(
            scene,
            this,
            dashBehaviourFor(classification),
            (readyAt, cooldownMs) =>
                store.dispatch(
                    setDashCooldown({
                        readyAt: Date.now() + (readyAt - scene.time.now),
                        cooldownMs,
                    })
                )
        );
        // The HUD's dash button (touch) bumps this counter; dash along the move.
        this.subscriptions.push(
            mapStateToData("dashRequest", () => this.dashAlongMove(), {
                init: false,
                slice: "runtime",
            })
        );

        if (abilities) {
            // Fixed list (the town passes []): levels still come from the store.
            const learned = store.getState().game.learnedSpells;
            this.syncSpells(abilities, (type) => learned[type] ?? 1);
        } else {
            this.syncFromStore();
            this.watchLoadout();
        }

        this.idle();

        // Input only: a 48px tap circle, independent of the physics bodies.
        this.setInteractive(
            new Geom.Circle(this.displayOriginX, this.displayOriginY + this.hero.centreY(), 24),
            Geom.Circle.Contains
        );
        this.showDebugInfo();
        scene.events.on("pointerdown:game", this.gameDownHandler, this);
        scene.events.on("pointermove:game", this.gameMoveHandler, this);
        scene.events.on("pointerup:game", this.gameUpHandler, this);
        scene.events.on("enemy:dead", this.targetDead, this);
        scene.events.on("enemy:despawned", this.targetDespawned, this);
        this.on("pointerdown", () => {
            if (this.casting.consumeTargetTap()) return;
            scene.events.emit("pointerdown:player", this);
        });

        // mapStateToData("stats", s => this.stats = s);
    }

    /**
     * The stats with active bane deltas applied (#624). Read this, not
     * `stats`, where a bane should bite: move speed and basic-attack power
     * (spell power goes through Spell.setValue). Same object when none are active.
     */
    get effectiveStats(): PlayerStats {
        return this.banes.modify(this.stats);
    }

    // The live spells in HUD slot order (empty slots skipped).
    get spells(): Spell[] {
        return this.slotted.flatMap((entry) => (entry ? [entry.spell] : []));
    }

    // Follow loadout / level changes mid-run (a scroll read auto-equips into an
    // empty slot or raises a level). Both fire for one readScroll; the second
    // sync is a no-op. Released in cleanup() with the other subscriptions.
    watchLoadout(): void {
        const sync = () => this.syncFromStore();
        this.subscriptions.push(mapStateToData("abilityLoadout", sync, { init: false }));
        this.subscriptions.push(mapStateToData("learnedSpells", sync, { init: false }));
    }

    syncFromStore(): void {
        // Released subscriptions can't call this, but never build onto a
        // destroyed player.
        if (!this.scene) return;
        const { abilityLoadout, learnedSpells } = store.getState().game;
        // A slotted spell that isn't learned is skipped (the store keeps the
        // loadout a subset of learnedSpells; this only guards a bad state).
        this.syncSpells(abilityLoadout, (type) => learnedSpells[type]);
    }

    // Reconcile the HUD slots with a loadout, touching only slots that changed:
    // same spell -> level updated in place (cooldown kept); different spell ->
    // old one removed, new one built; untouched slots keep their cooldowns.
    syncSpells(
        loadout: readonly (SpellType | null)[],
        levelOf: (type: SpellType) => SpellLevel | undefined
    ): void {
        for (let slot = 0; slot < ABILITY_SLOTS; slot++) {
            const wanted = loadout[slot] ?? null;
            const level = wanted ? levelOf(wanted) : undefined;
            const current = this.slotted[slot] ?? null;

            if (wanted && level !== undefined && current?.type === wanted) {
                if (current.spell.level !== level) current.spell.setLevel(level);
                continue;
            }
            if (current) this.removeSpell(current.spell);
            this.slotted[slot] =
                wanted && level !== undefined
                    ? { type: wanted, spell: this.createSpell(wanted, slot, level) }
                    : null;
        }
    }

    createSpell(type: SpellType, slot: number, level: SpellLevel): Spell {
        return createSpell(type, {
            player: this,
            scene: this.scene,
            x: this.x,
            y: this.y,
            key: `spell-${type.toLowerCase()}`,
            hotkey: converter.toWords(slot + 1).toUpperCase(),
            slot,
            level,
        });
    }

    // Take a spell off the HUD mid-scene: drop it from the cast flow, stop its
    // cooldown tween (it writes to the button text), then destroy it (its
    // DESTROY handler runs Spell.cleanup) and its button sprites.
    removeSpell(spell: Spell): void {
        this.casting.notifyDisabled(spell);
        spell.cooldownTimer?.stop();
        spell.destroy();
        spell.button.destroy();
    }

    drawBar(opt: DrawBarOptions): GameObjects.Graphics {
        let graphics = this.scene.add.graphics();
        graphics.fillStyle(opt.colour, 1);
        graphics.fillRect(0, 0, opt.width, opt.height);
        graphics.setDepth(opt.depth);

        return graphics;
    }

    update(
        mouse: Phaser.Input.Pointer,
        keys: Phaser.Types.Input.Keyboard.CursorKeys & { esc?: Phaser.Input.Keyboard.Key },
        time: number,
        delta: number
    ): void {
        this.mouse = mouse;
        this.movementDelta = delta;

        if (this.dashing) {
            this.movement?.cancel();
        } else if (this.movement?.target) {
            if (this.movement.follow(this.effectiveStats.speed ?? 60, delta)) this.walk();
            else this.idle(true);
        } else if (this.atDestination(this, this.destination) && this.body.speed > 0) {
            this.idle();
        }

        // Drive any queued walk-into-range cast; wind-ups/channels root the
        // player and pause the auto-attack chase until they resolve.
        this.casting.update();
        if (
            (this.scene as GameSceneLike).selected &&
            !this.casting.isControllingMovement() &&
            !this.dashing
        )
            this.goToRange();

        // Shift self-casts a primed spell (held); Space dashes toward the
        // pointer (#1168, Chris 2026-12-24).
        if (keys.shift?.isDown && this.casting.isPrimed()) {
            this.scene.events.emit("pointerdown:player", this);
        }
        // A press is read from the key's last down time, not JustDown: a tap
        // whose down and up both land within one slow frame clears JustDown
        // before update() sees it, and the dash was lost.
        const pressedAt = keys.space.timeDown;
        if (this.lastDashPressAt === undefined) {
            this.lastDashPressAt = pressedAt;
        } else if (pressedAt > this.lastDashPressAt) {
            this.lastDashPressAt = pressedAt;
            this.dashTowardPointer();
        }

        if (keys.esc?.isDown) {
            this.scene.events.emit("keypress:esc");
        }
    }

    /** Desktop dash: toward the pointer's world position. */
    dashTowardPointer(): boolean {
        const pointer = this.mouse ?? this.scene?.input.activePointer;
        if (!pointer) return false;
        return this.dash.dashToward(this.getWorldPointer(pointer));
    }

    /** Touch dash: along the current move, else the way the player faces. */
    dashAlongMove(): boolean {
        if (!this.scene) return false;
        const goal = this.movement?.target ?? this.destination;
        if (goal.x !== null && goal.y !== null && (goal.x !== this.x || goal.y !== this.y)) {
            return this.dash.dashToward({ x: goal.x, y: goal.y });
        }
        const facing = this.facingLeft ? -1 : 1;
        return this.dash.dashToward({ x: this.x + facing, y: this.y });
    }

    // DashOwner (#1168): a dash cancels whatever the player is doing (C7).
    cancelForDash(): void {
        this.casting.interruptForMove();
        this.movement?.cancel();
    }

    // The dash shows the class's static lean frame (#1207), mirrored to the
    // left, with dust at the feet where it starts and where it lands.
    faceDash(point: { x: number; y: number }): void {
        this.destination = { x: point.x, y: point.y };
        const left = point.x < this.x;
        this.facingLeft = left;
        if (!this.hero.lean(this.sheet, left)) this.walk();
        this.dashFrom = { x: this.x, y: this.y };
        const away = unit(point.x - this.x, point.y - this.y);
        this.dust("start", { x: -away.x, y: -away.y });
    }

    endDash(): void {
        this.destination = { x: null, y: null };
        const from = this.dashFrom ?? { x: this.x, y: this.y };
        this.dashFrom = undefined;
        this.dust("end", unit(from.x - this.x, from.y - this.y));
        this.movement?.cancel();
        this.body.setVelocity(0);
        if (!this.hero.isLeaning()) return this.idle();
        // Hold the lean a beat on landing, unless something else plays first.
        this.scene.time.delayedCall(DASH_LANDING_HOLD_MS, () => {
            if (this.hero.isLeaning() && !this.dashing && this.alive) this.idle();
        });
    }

    private dust(kind: "start" | "end", back: { x: number; y: number }): void {
        if (!this.scene) return;
        puffDust(this.scene, kind, this.x, this.feetY(), back, this.depth - 1);
    }

    /** World y of the sprite's feet (the bottom of the scaled frame). */
    private feetY(): number {
        return this.y + this.hero.displayHeight / 2;
    }

    gameDownHandler(scene: Scene, pointer: Phaser.Input.Pointer): void {
        // The controller decides first whether the tap is a ground-spell
        // placement or a prime-cancel; consumed taps never become moves.
        if (this.casting.onGroundTap(pointer)) return;
        // Stunned or rooted (#639): a move tap does nothing (and breaks nothing).
        if (this.isHeld()) return;
        // A move command breaks queued approaches and casts in progress.
        this.casting.interruptForMove();
        this.dragging = true;
        this.moveToPosition(pointer);
    }

    gameMoveHandler(scene: Scene, pointer: Phaser.Input.Pointer): void {
        if (this.dragging) this.moveToPosition(pointer);
    }

    gameUpHandler(): void {
        this.dragging = false;
    }

    // Screen space -> world space. Only ever valid for a raw pointer: anything
    // already living in the world (an Enemy, a stored cast point) is in world
    // coordinates already and must not be converted again.
    getWorldPointer(pointer: Phaser.Input.Pointer) {
        return this.scene.cameras.main.getWorldPoint(pointer.x, pointer.y);
    }

    // Walk to where the player clicked. Takes a *pointer* — see getWorldPointer.
    moveToPosition(pointer: Phaser.Input.Pointer): void {
        this.moveToWorldPoint(this.getWorldPointer(pointer));
    }

    // Move to an already-resolved world-space point (the CastingController
    // stores world points, which must not go through the camera conversion
    // that moveToPosition applies to raw pointers).
    moveToWorldPoint(point: { x: number; y: number }, replanDistance = 0): void {
        // Stunned or rooted (#639): no walking, whoever asks (taps, chases, approaches).
        if (this.isHeld()) return;
        this.destination = { x: point.x, y: point.y };
        this.movement ??= new MovementPath(this);
        this.movement.request(point, replanDistance);
        if (this.movement.follow(this.effectiveStats.speed ?? 60, this.movementDelta)) this.walk();
        else this.idle(true);
    }

    // Re-aim a move in progress at the current effective speed (a slow landing
    // or expiring mid-walk). Leaves dashes, idling and finished moves alone.
    refreshSpeed(): void {
        const { x, y } = this.movement?.target ?? this.destination;
        if (!this.body || this.dashing || x === null || y === null || this.body.speed === 0) return;
        if (this.movement) {
            if (
                this.movement.target &&
                !this.movement.follow(this.effectiveStats.speed ?? 60, this.movementDelta)
            )
                this.idle(true);
            return;
        }
        this.scene.physics.moveTo(this, x, y, this.effectiveStats.speed);
    }

    walk(): void {
        if (this.movement && !this.movement.target && !this.dashing) {
            this.hero.idle();
            return;
        }
        let walk_animation =
            this.x - (this.movement?.target?.x ?? this.destination.x!) > 0
                ? "player-left-down"
                : "player-right-up";
        this.facingLeft = walk_animation === "player-left-down";
        this.hero.walk(walk_animation);
    }

    atDestination(
        obj: { x: number; y: number },
        target: Destination,
        radius: number = 10
    ): boolean {
        if (target.x === null || target.y === null) return false;
        if (
            obj.x > target.x - radius &&
            obj.x < target.x + radius &&
            obj.y > target.y - radius &&
            obj.y < target.y + radius
        ) {
            return true;
        }
        return false;
    }

    healthChanged(e: { getValue(): number }): void {
        if (e.getValue() <= 0) this.scene.events.emit("player:dead");
    }

    /**
     * CC duration multiplier (#108): the equipped passives' CC reduction, read
     * live from the store at each application so a swap applies at once.
     */
    get cc_duration_mult(): number {
        return ccDurationMultFor(store.getState().game);
    }

    // Control states (#639): read by tag from the player's banes.
    isStunned(): boolean {
        return (this.banes?.hasControl?.("stun") || this.banes?.hasControl?.("frozen")) ?? false;
    }

    isRooted(): boolean {
        return this.banes?.hasControl?.("root") ?? false;
    }

    /** Frozen is a stun state, so a frozen player is also isStunned(). */
    isFrozen(): boolean {
        return this.banes?.hasControl?.("frozen") ?? false;
    }

    /** Stunned or rooted: the player cannot walk. */
    isHeld(): boolean {
        return this.isStunned() || this.isRooted();
    }

    /** Shows the overlays of the effects on the player now; none once dead. */
    syncStatusOverlays(): void {
        this.statusOverlays?.sync(this.alive ? this.banes.effects.list() : []);
    }

    /**
     * Applies control-state changes (PlayerBanes calls this on every bane
     * change): a stun or root stops the walk in progress; a stun also breaks
     * casts and channels (CastingController listens for "player:stun"); a
     * freeze holds the body immovable until it ends.
     */
    syncControl(): void {
        const stunned = this.isStunned();
        const held = stunned || this.isRooted();
        if (held && !this.controlHeld) {
            this.movement?.cancel();
            this.body?.setVelocity(0);
            this.idle();
        }
        if (stunned && !this.controlStunned) this.scene?.events.emit("player:stun", this);
        this.controlHeld = held;
        this.controlStunned = stunned;
        const body = this.body as Physics.Arcade.Body | undefined;
        if (!body) return;
        const frozen = this.alive && this.isFrozen();
        if (frozen && this.restoreImmovable === undefined) {
            this.restoreImmovable = body.immovable;
            body.immovable = true;
        } else if (!frozen && this.restoreImmovable !== undefined) {
            body.immovable = this.restoreImmovable;
            this.restoreImmovable = undefined;
        }
    }

    death(): void {
        this.movement?.cancel();
        this.body.setVelocity(0);
        this.scene.events.off("pointerdown:game", this.gameDownHandler, this);
        this.scene.events.off("pointermove:game", this.gameMoveHandler, this);
        this.scene.events.off("pointerup:game", this.gameUpHandler, this);
        this.health.remove();
        this.resource.remove();
        this.hero.death();
        this.alive = false;
        this.syncStatusOverlays();
    }

    /** A telegraphed move connected (#1226): flash and burst, no text. */
    struck(attacker: { x: number; y: number }): void {
        playHitFx(this.scene, this, this.hero, attacker);
    }

    hit(power: number, attackType?: CombatType, attacker?: Enemy): void {
        this.retaliate(attacker);
        const extras = resolveCombatExtras(store.getState().game);
        // Mitigation order: defence, then damage reduction (passives, plus any
        // live cast-granted stacks, additively). Listeners (e.g. Retaliation)
        // may lower `damage` further before it is applied.
        const damageReduction = extras.damageReduction + (this.damageReductionStacks?.total() ?? 0);
        const incoming: IncomingDamage = {
            damage: mitigateIncoming(power, this.stats.defence || 0, damageReduction),
            attackType,
            attacker,
        };
        // Thorns (passives): a share of a melee hit's raw power, back at the attacker.
        const thorns = attackType === "melee" ? thornsDamage(power, extras.thorns) : 0;
        if (thorns > 0 && attacker?.alive)
            attacker.hit({ power: thorns, type: "physical", source: THORNS_SOURCE });
        this.scene.events.emit("player:attacked", this);
        this.scene.events.emit("player:damaged", incoming);
        const { damage } = incoming;
        // Only a hit the shield absorbs in full spares the cast; any damage that
        // reaches health interrupts. Forward the attacker's combat type so the
        // caster can decide whether it does (channelled spells ignore ranged hits).
        if (!this.shieldAbsorbs(damage)) this.scene.events.emit("player:hit", this, attackType);
        this.takeDamage(damage);
    }

    // Lifesteal (passives): heal a share of every player-owned hit's damage
    // (health actually removed), alongside any lifesteal boon. A spell hit adds
    // its exact school's lifesteal bonus (Hunger), additively: one heal.
    lifesteal(event: PlayerDamageEvent): void {
        if (!this.alive || !isPlayerOwned(event.source)) return;
        if (this.health.getValue() <= 0) return;
        const { lifesteal } = resolveCombatExtras(store.getState().game);
        const heal = lifestealHeal(event.amount, lifesteal + playerSourceLifesteal(event.source));
        if (heal > 0) this.health.adjustValue(heal, "heal", false);
    }

    // School augments on a player spell's direct hit (passives, e.g. Kindling),
    // read live so a passive swapped mid-run applies on the next hit.
    spellHitAugments(event: PlayerDamageEvent<SpellHitTarget>): void {
        applySpellHitAugments(event, playerAugments);
    }

    // School augments on casting one of the player's spells (passives, e.g.
    // Leyline), read live so a passive swapped mid-run applies on the next cast.
    spellCastAugments(spell: Spell): void {
        applySpellCastAugments(spell, this.spells, playerAugments, this);
    }

    // A stack of a short damage-reduction buff (cast augments, e.g. Devotion).
    grantDamageReduction(source: string, stack: DamageReductionStack): void {
        this.damageReductionStacks?.grant(source, stack);
    }

    // Raise the shield by `amount` (default: all the way), up to `maxHpPct` of
    // max health. A bigger shield is kept. The one shield seam for augments:
    // Stonehide's cast (all the way to 5%), Radiance's overheal (up to 10%).
    topUpShield(maxHpPct: number, amount = Infinity): void {
        const cap = Math.floor((this.health.stats.max * maxHpPct) / 100);
        const shield = this.shield.getValue();
        if (shield >= cap || !(amount > 0)) return;
        this.shield.setValue(Math.min(cap, shield + amount));
    }

    // The HUD mirror (game.playerStacks): only Devotion shows an icon today.
    private mirrorStacks(source: string, stacks: number): void {
        if (source !== "devotion") return;
        const live = store.getState().game.playerStacks;
        if (!stacks && !live.length) return;
        store.dispatch(setPlayerStacks(stacks ? [{ passive: "Devotion", stacks }] : []));
    }

    hasShield(): boolean {
        return "hasShield" in this.shield && this.shield.hasShield();
    }

    // The absorb left on the shield (0 with none up).
    shieldValue(): number {
        return this.hasShield() ? this.shield.getValue() : 0;
    }

    // Whether the shield would take all of `damage`, leaving health untouched.
    shieldAbsorbs(damage: number): boolean {
        return this.hasShield() && damage <= this.shieldValue();
    }

    // Take damage into the shield up to what it holds; the rest hits health.
    // The shared tail of enemy hits (hit) and bane ticks (PlayerBanes).
    // `textType` shows combat text on the health damage; enemy hits pass none
    // (unchanged). No mitigation, events or cast interrupt here — those belong
    // to hit().
    takeDamage(damage: number, textType?: string): void {
        let rest = damage;
        if (this.hasShield()) {
            const absorbed = Math.min(damage, this.shield.getValue());
            // Reported before the drop, so a shield spell (Barrier) has counted
            // the absorb by the time the drop emits "shield:depleted".
            this.shield.emit("shield:absorbed", absorbed);
            this.shield.adjustValue(-absorbed);
            if (absorbed >= damage) return;
            rest = damage - absorbed;
        }
        // AssignResource("Health") always builds a Health; the union type
        // just doesn't know which resource this field holds.
        (this.health as Health).adjustValue(-rest, textType);
    }

    // Auto-target the first enemy to hit the player from within the player's
    // own auto-attack range (so a Ranger retaliates further out). Only with no
    // live target: an existing target, picked or auto, is never switched.
    // Only while idle: a drag- or click-move in progress is never interrupted
    // (goToRange would otherwise override it).
    retaliate(attacker?: Enemy): void {
        if (!attacker || !this.alive || !attacker.alive) return;
        if (this.dragging || this.body.speed > 0) return;
        const selected = (this.scene as GameSceneLike).selected;
        if (selected?.alive) return;
        if (!this.inAttackRange(attacker)) return;
        selected?.deselect();
        attacker.select();
    }

    // The auto-attack reach check goToRange uses (15px allowance for bodies).
    inAttackRange(target: { x: number; y: number }): boolean {
        const distance = PhaserMath.Distance.Between(target.x, target.y, this.x, this.y);
        return distance - 15 <= (this.stats.range || 0);
    }

    idle(preservePath = false): void {
        if (!preservePath) this.movement?.cancel();
        this.body.setVelocity(0);
        this.hero.idle();
    }

    root(): void {
        this.movement?.cancel();
        this.body.setVelocity(0);
        this.hero.root();
    }

    goToRange(): void {
        let target = (this.scene as GameSceneLike).selected;
        if (!target || this.isStunned()) return;
        // An Enemy's x/y are world coordinates, so this goes straight to
        // moveToWorldPoint. Running it through moveToPosition would apply the
        // camera conversion a second time and add the scroll offset on top of
        // an already-world position, sending the player away from the target
        // rather than towards it — invisible until the camera started
        // scrolling, because at scroll 0 the conversion is the identity. Note
        // the distance check below has always read target.x/y raw.
        if (this.inAttackRange(target)) {
            this.idle();
            this.attack_delay = null;
            if (this.attack_ready) this.attack(target);
        } else if (!this.isRooted()) {
            this.moveToWorldPoint(target, 8);
            if (this.movement?.target && !this.attack_delay) {
                this.attack_delay = this.scene.time.delayedCall(
                    (this.scene as GameSceneLike).global_attack_delay,
                    this.walk,
                    [],
                    this
                );
            }
        }
    }

    attack(target: Enemy): void {
        if (this.isStunned()) return;
        const attack_power = this.effectiveStats.attack_power || 0;
        const attack_speed = this.stats.attack_speed || 1;

        const attack: PlayerWeaponAttack = {
            player: this,
            target,
            damageMultiplier: 1,
            crit: this.isCritical(),
        };
        this.scene.events.emit(PLAYER_WEAPON_ATTACK, attack);
        const hit = { damageMultiplier: attack.damageMultiplier, crit: attack.crit };
        const prepareHit = attack.prepareHit;
        let landed = false;
        const land = (enemy: Enemy): void => {
            if (prepareHit) {
                // A vanished/zero-health target cannot provide or consume banes.
                if (
                    landed ||
                    enemy.alive === false ||
                    enemy.active === false ||
                    (enemy.health?.getValue() ?? 1) <= 0
                )
                    return;
                landed = true;
                prepareHit(enemy, hit);
            }
            const damage = (hit.crit ? attack_power * 1.5 : attack_power) * hit.damageMultiplier;
            enemy.hit({ power: damage, crit: hit.crit, source: WEAPON_SOURCE });
        };

        if (this.attack_projectile) {
            // Ranged basic attack: the hit (and any knockback) lands on
            // impact; no melee swoosh.
            new Projectile({
                scene: this.scene,
                x: this.x,
                y: this.y - 10,
                key: this.attack_projectile.key,
                frame: this.attack_projectile.frame,
                speed: this.attack_projectile.speed,
                target,
                onImpact: (impacted) => {
                    playSfx("hurt");
                    land(impacted as Enemy);
                },
            });
        } else {
            this.weapon.swoosh();
            this.positionWeapon(target);
            land(target);
            playSfx("hurt");
        }

        this.attack_ready = false;
        this.swing = this.scene.time.addEvent({
            delay: attack_speed * 1000,
            callback: this.attackReady,
            callbackScope: this,
            loop: true,
        });

        this.scene.events.emit("player:attack", this);
    }

    attackReady(): void {
        this.attack_ready = true;
        if (this.swing) {
            this.swing.remove(false);
        }
    }

    // `bonus`: extra crit chance (points) for this one roll, e.g. a spell's
    // school bonus against its target (Brittle), added to the stat.
    isCritical(bonus = 0): boolean {
        const rng = Math.random() * 100;
        return rng < (this.stats.critical_chance || 0) + bonus;
    }

    positionWeapon(target: Enemy): void {
        const vector = targetVector(this, target);
        // Normalised knockback values regardless of range
        const knockback = { x: vector.delta.x / vector.range, y: vector.delta.y / vector.range };
        const angle = (Math.atan2(vector.delta.y, vector.delta.x) * 180) / Math.PI;

        // A petrified enemy is immovable: no knockback either. Brutes take less (#1174).
        if (target.body && this.stats.knockback && !target.isFrozen?.()) {
            target.body.setVelocity(
                knockback.x * this.stats.knockback * (target.knockback_mult ?? 1),
                knockback.y * this.stats.knockback * (target.knockback_mult ?? 1)
            );
            // Knockback interrupts a signature move's windup (#1170).
            target.signatureMove?.()?.interrupt();
        }
        this.weapon.setAngle(angle);
    }

    targetDead(enemy: { xp: number; minion?: boolean; level?: number }): void {
        // Summoned minions and split children (#628) are worth no XP; kills
        // below the player's level pay less, none at 10+ below (#1153).
        if (!enemy.minion) {
            const level = store.getState().game.level.currentLevel;
            const xp = Math.round(enemy.xp * xpFalloff(level, enemy.level ?? level));
            if (xp > 0) store.dispatch(addXP(xp));
            this.setExperience();
        }
        // this.add(new CombatText(this.scene, {
        // 	x: 0,
        // 	y: -30,
        // 	value: `${enemy.xp} xp`,
        // 	wander: 0,
        // 	gravity: 0
        // }))
        if (!(this.scene as GameSceneLike).selected) this.idle();
    }

    // An enemy left far behind was removed. No XP, and only a despawn of the
    // enemy being chased stops the player: unlike deaths, despawns happen
    // while running with nothing selected, and must not halt the run. Fires
    // before the enemy deselects itself, so `selected` still points at it.
    targetDespawned(enemy: Enemy): void {
        if ((this.scene as GameSceneLike).selected === enemy) this.idle();
    }

    setExperience(exp: number = store.getState().game.xp, count: number = 1): void {
        const next = xpForLevel(count);
        const remainder = exp - next;
        if (count >= MAX_PLAYER_LEVEL) {
            // Level cap: no recursion past it, and no XP carried toward a next level.
            store.dispatch(
                setLevel({
                    xpRemaining: 0,
                    toNextLevel: next,
                    currentLevel: MAX_PLAYER_LEVEL,
                })
            );
        } else if (remainder < 0) {
            store.dispatch(
                setLevel({
                    xpRemaining: exp,
                    toNextLevel: next,
                    currentLevel: count,
                })
            );
        } else {
            this.setExperience(remainder, count + 1);
        }
    }

    /**
     * World point at the centre of the player's body (the enemy collider), for
     * effects that anchor on the player. The container origin is the sprite's
     * centre, which at HERO_SCALE sits near the top of the body.
     */
    centre(): { x: number; y: number } {
        return { x: this.x, y: this.y + this.hero.centreY() };
    }

    // With Arcade debug on, mark centre() so effect anchoring can be checked.
    showDebugInfo(): void {
        const arcade = this.scene.sys.game.config.physics.arcade;
        if (!arcade || !arcade.debug) return;
        this.scene.input.enableDebug(this, 0xffff00);
        const y = this.hero.centreY();
        this.add(
            this.scene.add
                .graphics()
                .lineStyle(1, 0xffff00)
                .lineBetween(-4, y, 4, y)
                .lineBetween(0, y - 4, 0, y + 4)
                .setDepth(10001)
        );
    }

    LevelUp(level: number): void {
        level > 1 &&
            this.add(
                new CombatText(this.scene, {
                    x: 0,
                    y: this.hero.colliderTop() + PLAYER_OVERHEAD_Y.levelText,
                    type: "level",
                    value: "LEVEL+",
                    crit: false,
                    wander: 0,
                    speed: 50,
                    length: 2000,
                    gravity: 50,
                })
            );
    }

    /**
     * Adjusts the player's collision box size and position
     * Useful for fine-tuning collision detection for different player sprites
     */
    setCollisionBox(height: number = 8): void {
        if (!this.body) return;

        this.body.debugBodyColor = 0x00ff00;

        // Frame size, not getBounds(): bounds include HERO_SCALE, and the
        // collision box is deliberately left at the size it had before the
        // sprite was scaled up for display.
        const heroHeight = this.hero.height;
        const heroWidth = this.hero.width;
        const collisionHeight = heroHeight / 4;

        this.body.setSize(heroWidth, collisionHeight);

        // The offset is from the container's top edge (half the frame above its
        // origin), but Hero scales about its centre, so its feet sit half the
        // *display* height below the origin. Anchor the box's bottom there.
        const feet = heroHeight / 2 + this.hero.displayHeight / 2;
        this.body.setOffset(0, feet - collisionHeight);
    }

    createAnimations(type: string): void {
        this.sheet = type;
        // Four frames per row, matching the sheets baked by
        // scripts/build-player-sheets.ts (walk-right, walk-left, idle, death).
        // 8fps keeps each loop at the 500ms the old 6-frame rows ran at 12fps.
        const player_animations = [
            { key: "player-idle", frames: { start: 8, end: 11 }, repeat: -1 },
            { key: "player-right-up", frames: { start: 0, end: 3 }, repeat: -1 },
            { key: "player-left-down", frames: { start: 4, end: 7 }, repeat: -1 },
            { key: "player-death", frames: { start: 12, end: 15 }, repeat: 0 },
        ];

        player_animations.forEach((animation) => {
            // The animation keys are global and create() keeps an existing key,
            // so a sheet change (e.g. after ascending) must replace the old ones.
            const existing = this.scene.anims.get(animation.key);
            if (existing && existing.frames[0]?.textureKey !== type) {
                this.scene.anims.remove(animation.key);
            }
            this.scene.anims.create({
                key: animation.key,
                frames: this.scene.anims.generateFrameNumbers(type, animation.frames),
                frameRate: 8,
                repeat: animation.repeat,
            });
        });
    }

    // Follow ascension changes in the store; released in cleanup().
    watchAscension(): void {
        this.subscriptions.push(
            mapStateToData(
                "ascension",
                (ascension: unknown) => this.applyAscension((ascension as Ascension) ?? null),
                { init: false }
            )
        );
    }

    // An ascension change mid-scene: rebuild the animations from the new
    // sheet and restart the current one, and swap the resource bar when the
    // ascended class uses a different resource.
    applyAscension(ascension: Ascension | null): void {
        // Released subscriptions can't call this, but never touch a destroyed player.
        if (!this.scene) return;
        this.attack_projectile = playerAttackProjectile(this.base_attack_projectile, ascension);
        const look = playerLook(this.classification, this.base_resource_type, ascension);
        this.createAnimations(look.texture);
        // Removing the old animations stopped the hero's; replay it (or idle)
        // so it picks up the new sheet's frames.
        const playing = this.alive
            ? (this.hero.anims.currentAnim?.key ?? "player-idle")
            : "player-death";
        this.hero.anims.play(playing);
        const wanted = look.resource_type;
        if (this.alive && wanted && wanted.toLowerCase() !== this.resource.name) {
            this.swapResource(wanted as AssignResourceName);
        }
    }

    // Replace the resource bar with a fresh `type` one at its normal starting
    // value (as on entering an area). The old one is released (store
    // subscriptions, regen timer, Rage's scene listeners) and destroyed, and
    // the slotted spells re-bind their cost and "change" listener to the new one.
    swapResource(type: AssignResourceName): void {
        const previous = this.resource;
        const { x, y } = previous;
        previous.cleanup();
        Object.values(previous.bars).forEach((bar) => bar.destroy());
        previous.destroy();
        this.resource = AssignResource(type, {
            container: this,
            scene: this.scene,
            x,
            y,
            ...this.resource_options,
        });
        this.add(this.resource);
        this.spells.forEach((spell) => spell.rebindResource(previous));
    }

    /** Blink to a recorded position, clamping the full collider to navigable terrain. */
    restorePosition(sample: Pick<PlayerStateSample, "x" | "y">): void {
        this.dragging = false;
        this.destination = { x: null, y: null };
        this.idle();
        this.body.updateFromGameObject();
        const navigation = (this.scene as GameSceneLike).navigation;
        const path = navigation?.findPath(this, sample, {
            x: this.body.x - this.x,
            y: this.body.y - this.y,
            width: this.body.width,
            height: this.body.height,
        });
        const point = navigation ? (path?.at(-1) ?? this) : sample;
        this.setPosition(point.x, point.y);
        this.body.updateFromGameObject();
    }

    cleanup(): void {
        this.history?.cleanup();
        this.movement?.cleanup();
        this.subscriptions.forEach((unsubscribe) => unsubscribe());
        this.subscriptions = [];

        // Release every listener registered on the *scene's* emitter. Phaser only
        // calls events.removeAllListeners() in Systems.destroy(), never in
        // Systems.shutdown() — so on a scene restart these outlive the player
        // that registered them. The scene instance is reused, so create() then
        // stacks a second player's handlers on top of the first player's, and the
        // dead one runs first: its `this.scene` is undefined after destroy, it
        // throws inside emit(), and every later listener (including the live
        // player's) is skipped. That is what stops movement after a round trip.
        // Same (event, fn, context) triple as registration, per the lifecycle
        // convention in AGENTS.md. Idempotent — death() removes the pointer
        // three as well, and off() is a no-op when already gone.
        //
        // Goes through the captured emitter rather than `this.scene`: the display
        // list destroys game objects from its own SHUTDOWN listener, registered at
        // scene boot and therefore ahead of anything create() adds, so by the time
        // this runs `this.scene` has already been cleared (#423).
        this.scene_events.off("player:dead", this.death, this);
        this.scene_events.off("enemy:attack", this.hit, this);
        this.scene_events.off(PLAYER_STRUCK, this.struck, this);
        this.scene_events.off(PLAYER_DAMAGE_DEALT, this.lifesteal, this);
        this.scene_events.off(PLAYER_DAMAGE_DEALT, this.spellHitAugments, this);
        this.scene_events.off("spell:cast", this.spellCastAugments, this);
        this.scene_events.off("pointerdown:game", this.gameDownHandler, this);
        this.scene_events.off("pointermove:game", this.gameMoveHandler, this);
        this.scene_events.off("pointerup:game", this.gameUpHandler, this);
        this.scene_events.off("enemy:dead", this.targetDead, this);
        this.scene_events.off("enemy:despawned", this.targetDespawned, this);

        // Release the casting controller's scene listeners and timers
        // (idempotent — it also self-cleans on scene SHUTDOWN).
        this.casting.cleanup();
        this.castBar.cleanup();
        this.dash?.cleanup();
        // The runtime slice outlives this player: a fresh one starts ready, so
        // the HUD button must not carry this dash's cooldown into the next run.
        store.dispatch(setDashCooldown(null));

        // On scene SHUTDOWN the player container is not destroyed, so its child
        // resources' DESTROY handlers never fire — clean them up explicitly here
        // to release their store subscriptions and regen timers.
        this.health.cleanup();
        this.resource.cleanup();
        this.shield.cleanup();
        // Pending boon/bane timers live on the scene clock.
        this.boons.cleanup();
        this.banes.cleanup();
        this.statusOverlays?.cleanup();
        this.damageReductionStacks?.cleanup();
        if (store.getState().game.playerStacks.length) store.dispatch(setPlayerStacks([]));
    }
}

export default Player;
