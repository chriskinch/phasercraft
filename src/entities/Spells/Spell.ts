import { SPELL_DEFS } from "@/types/game";
import { GameObjects, Scenes } from "phaser";
import store from "@store";
import { setAbilityState } from "@store/runtimeReducer";
import SpellButton from "@entities/UI/SpellButton";
import Projectile from "@entities/Weapons/Projectile";
import { playSfx } from "@services/sfx";
import type { PierceTarget, ProjectileTarget } from "@entities/Weapons/Projectile";
import { scaledSpellValue } from "@/lib/spellValues";
import type { SpellValueOptions } from "@/lib/spellValues";
import { playerEffectBonuses, watchEffectBonuses } from "@helpers/playerEffectBonuses";
import mapStateToData from "@helpers/mapStateToData";
import { PASSIVE_INPUT_PATHS, resolvePassives } from "@/lib/passives";
import { reducedCost, schoolCostMods, spellCooldownFor } from "@/lib/spellCost";
import type { SpellCostMods } from "@/lib/spellCost";
import {
    augmentCooldownAddSec,
    augmentParams,
    hasAugment,
    schoolAugments,
    schoolBonuses,
    schoolCritBonus,
} from "@/lib/augments";
import type { CritTarget } from "@/lib/augments";
import {
    playerAugments,
    playerSchoolBonuses,
    watchAugments,
    watchSchoolBonuses,
} from "@helpers/playerAugments";
import type { AugmentId, AugmentParams, EpicAugmentId } from "@/types/augments";
import type {
    SpellOptions,
    TargetType,
    PlayerStats,
    TargetKind,
    SpellProjectileConfig,
    SpellLevel,
    SpellType,
    SlotState,
    SpellAlternateState,
} from "@/types/game";
import type Player from "@entities/Player/Player";

interface SpellValue {
    crit: boolean;
    amount: number;
}

/** A target that reports its own anchor point, e.g. Player.centre(). */
interface HasCentre {
    centre(): { x: number; y: number };
}

function hasCentre(target: object): target is HasCentre {
    return "centre" in target && typeof (target as HasCentre).centre === "function";
}

// The live fields a two-state slot (#739) swaps between its states. Swapped in
// place, so the CastingController, cost checks and cooldowns read the current
// state without knowing a slot has two.
type SlotFields = Pick<
    Spell,
    | "icon_name"
    | "cost"
    | "energyCooldown"
    | "cooldown"
    | "targetKind"
    | "castRange"
    | "castTime"
    | "channelDuration"
    | "aoeRadius"
    | "projectile"
>;

// The equipped passives' cost / cooldown reductions (whole percent), plus the
// cost reduction of the active epics of the spell's exact school (Resonance),
// through the shared S3 cost seam, and the seconds a legendary adds to the
// spell's base cooldown (Cyclone).
function readPassiveMods(spellType?: SpellType): SpellCostMods {
    const { mods, augments } = resolvePassives(store.getState().game);
    const { cost_reduction, cooldown_reduction } = mods;
    const passive = { cost_reduction, cooldown_reduction };
    if (!spellType) return passive;
    const cooldown_add_sec = augmentCooldownAddSec(spellType, augments);
    return schoolCostMods(
        cooldown_add_sec ? { ...passive, cooldown_add_sec } : passive,
        schoolBonuses(augments, SPELL_DEFS[spellType].school)
    );
}

function alternateFields(state: SpellAlternateState): SlotFields {
    return {
        icon_name: state.icon_name,
        cost: { ...state.cost },
        cooldown: state.cooldown,
        energyCooldown: state.energyCooldown,
        targetKind: state.targetKind,
        castRange: state.castRange,
        castTime: state.castTime,
        channelDuration: state.channelDuration,
        aoeRadius: state.aoeRadius,
        projectile: state.projectile,
    };
}

class Spell extends GameObjects.Sprite {
    // The owning combatant. Every ability in the game is created by the Player
    // (see Player's `createSpell`), and the spell reads Player-only members
    // (resource/shield/isCritical/casting), so the seam is a Player.
    public player!: Player;
    public cost!: { [key: string]: number };
    public typedCost: number;
    public hasAnimation: boolean;
    public enabled: boolean;
    public cooldown!: number;
    public energyCooldown?: number;

    // The live state's cooldown for the current resource, plus any legendary's
    // added seconds, less the passives' cooldown reduction (S3).
    get effectiveCooldown(): number {
        return spellCooldownFor(this, this.player?.resource?.name ?? "mana", this.passiveMods);
    }
    // The equipped passives' cost / cooldown reductions, cached and re-read on
    // any passive input change (refreshPassives), so the per-frame cooldown
    // reads don't re-resolve.
    private passiveMods: SpellCostMods = {};
    private passiveSubscriptions?: (() => void)[];
    // Each running cooldown counter's length (s), fixed at cast: a passive or
    // resource change mid-cooldown applies from the next cast, so a counter
    // always finishes at its own length.
    private cooldownLengths?: WeakMap<Phaser.Tweens.Tween, number>;
    // Where a counter restarted part-way (reduceCooldown) began (s): its value
    // reads 0 until its first update, so elapsed time reads at least this.
    private cooldownStarts?: WeakMap<Phaser.Tweens.Tween, number>;
    public name!: string;
    public icon_name!: string;
    public hotkey!: string;
    public slot!: number;
    // Learned level (1–3), live-updated by the Player when a higher scroll is
    // read mid-run. Scales the aspects SPELL_DEFS[spellType].scaling lists (#387).
    public level: SpellLevel = 1;
    // Registry key, from spellDefDefaults; undefined = no level scaling.
    public spellType?: SpellType;
    public loop!: boolean;
    public cooldownDelay!: boolean;
    public cooldownDelayAll!: boolean;
    // Declarative casting metadata (assigned from the subclass defaults via
    // Object.assign). Every spell declares a targetKind; button presses
    // route through the player's CastingController, which owns priming,
    // target acquisition, range checks, wind-ups/channels and interrupts.
    public targetKind!: TargetKind;
    public castRange?: number;
    public castTime?: number;
    public channelDuration?: number;
    public aoeRadius?: number;
    public projectile?: SpellProjectileConfig;
    public button!: SpellButton;
    // The current slot state's cooldown counter; unset = never cast (ready).
    public cooldownTimer?: Phaser.Tweens.Tween;
    // Two-state slot (#739): the alternate state's definition (absent for a
    // single-state spell, which then never leaves "primary") and the state the
    // slot is in. Every slot starts in "primary"; it is runtime only.
    public alternate?: SpellAlternateState;
    public slotState: SlotState = "primary";
    // The fields of the state that is not live (unset until the first switch:
    // the alternate's come from its definition then).
    private parkedFields?: SlotFields;
    // The primary state's cooldown while the alternate is live: it keeps
    // counting down in the background. The alternate's never parks — it resets
    // when the slot returns to primary.
    private parkedCooldown?: Phaser.Tweens.Tween;
    public target: TargetType | undefined;
    // Holds whatever the (subclass-overridable) startAnimation() returns. The
    // base returns void and the value is never read back, so it stays untyped.
    public animation: unknown;
    // Whether the spell is listening to the player resource's "change" (off
    // while killed by a cooldown-delay spell), so a resource swap re-binds only
    // a listening spell.
    protected watchingResource = false;
    // Releases of store subscriptions (watchAugments(), the effect-bonus
    // watch), run in cleanup().
    private augmentWatchers?: (() => void)[];

    constructor({ scene, x, y, key, ...config }: SpellOptions) {
        super(scene, x, y, key);
        Object.assign(this, config);

        this.passiveMods = readPassiveMods(this.spellType);
        this.typedCost = this.resourceCost();
        this.hasAnimation = true;
        this.enabled = false;

        this.setAnimation();
        this.button = new SpellButton({
            scene: this.scene,
            icon_name: this.icon_name,
            slot: this.slot,
            hotkey: this.hotkey,
            cooldown: this.effectiveCooldown,
            onPress: () => this.press(),
        });
        // Initial state is assumed to be off so monitor spell.
        this.monitorSpell();

        this.scene.events.on("spell:disableall", this.killSpell, this);
        this.scene.events.on("spell:enableall", this.monitorSpell, this);
        this.watchPassives();
        this.scene.add.existing(this).setDepth(1000).setVisible(false);

        // Lifecycle: the spell registers listeners on external emitters
        // (scene.events, the player resource, its button + the keyboard) that
        // Phaser does not remove for us. The spell GameObject is not destroyed on
        // scene SHUTDOWN (a shut-down scene may reactivate), so its scene.events
        // listeners would otherwise accumulate across runs — clean up on both
        // SHUTDOWN and an individual destroy.
        this.scene.events.once(Scenes.Events.SHUTDOWN, this.cleanup, this);
        this.once(GameObjects.Events.DESTROY, this.cleanup, this);
        this.watchEffectDurations();
    }

    cleanup(): void {
        // Store subscriptions need no scene; released (once) on either path.
        for (const release of this.augmentWatchers?.splice(0) ?? []) release();
        for (const release of this.passiveSubscriptions?.splice(0) ?? []) release();
        // Spell is the only entity registered on *both* SHUTDOWN and DESTROY, so
        // the two paths can fire for the same instance. Phaser's destroy() clears
        // `this.scene` on its way out (after emitting DESTROY), so if destroy ran
        // first there is no scene left to release listeners from — and every
        // external listener below was already released by that first pass.
        // Bail rather than dereference a dead object: without this guard the
        // second pass throws "Cannot read properties of undefined (reading
        // 'events')" out of Systems.shutdown, taking the scene transition with it.
        if (!this.scene) return;
        if (this.slotState === "alternate" && this.spellType) {
            store.dispatch(setAbilityState({ spell: this.spellType, state: "primary" }));
            this.slotState = "primary";
        }

        // Remove listeners registered on external emitters (the spell's own
        // listeners are removed by Phaser's destroy()). Idempotent: off() is a
        // no-op when the listener is already gone, so the overlapping SHUTDOWN
        // and DESTROY paths can both run safely.
        this.scene.events.off("spell:disableall", this.killSpell, this);
        this.scene.events.off("spell:enableall", this.monitorSpell, this);
        this.scene.events.off(Scenes.Events.SHUTDOWN, this.cleanup, this);
        this.player.resource.off("change", this.onResourceChangeHandler, this);
        this.watchingResource = false;
        this.parkedCooldown?.stop();
        this.parkedCooldown = undefined;
        this.button.cleanup();
    }

    // Augments of the player's active passives (docs/specs/passives.md → Data
    // model). Read live, so a passive learned or swapped mid-run applies on the
    // next cast; an inactive passive's augment is off.
    hasAugment(id: AugmentId): boolean {
        return hasAugment(playerAugments(), id);
    }

    // The params of `id` when it is active, else null.
    augmentParams<K extends AugmentId>(id: K): AugmentParams<K> | null {
        return augmentParams(playerAugments(), id);
    }

    // The active school-wide (epic) augments of this spell's exact school.
    schoolAugments(): EpicAugmentId[] {
        if (!this.spellType) return [];
        return schoolAugments(playerAugments(), SPELL_DEFS[this.spellType].school);
    }

    // For a spell that caches augment-derived state: `fn` runs with the active
    // augments whenever they change, until cleanup().
    protected watchAugments(fn: (augments: AugmentId[]) => void): void {
        (this.augmentWatchers ??= []).push(watchAugments(fn));
    }

    // Live changes (docs/specs/passives.md → Rules): level-derived fields
    // (applyLevel) include the effect-duration bonus and the spell's school
    // bonuses (e.g. a boon's duration), so a passive learned or swapped
    // re-derives them through the mid-run level-change path. Released in
    // cleanup().
    protected watchEffectDurations(): void {
        const rederive = () => this.setLevel(this.level);
        const watchers = (this.augmentWatchers ??= []);
        watchers.push(watchEffectBonuses(rederive));
        if (this.spellType) {
            watchers.push(watchSchoolBonuses(SPELL_DEFS[this.spellType].school, rederive));
        }
    }

    // The player's resource was swapped (ascension change): move the listener
    // from `previous` to the new resource, re-read the cost in its currency and
    // re-check readiness. Cooldowns are untouched.
    // SpellCost defines every player resource (rage/mana/energy), so the
    // active resource always has an entry.
    // Less the passives' cost reduction (S3; mana / rage / energy only).
    private resourceCost(): number {
        return reducedCost(this.cost[this.player.resource.name]!, this.passiveMods?.cost_reduction);
    }

    // Live passive changes (auto-equip mid-run, a town swap, a loadout or
    // ascension change that (in)activates one) re-read cost and cooldown.
    // Released in cleanup().
    watchPassives(): void {
        const subscriptions = (this.passiveSubscriptions ??= []);
        for (const path of PASSIVE_INPUT_PATHS) {
            subscriptions.push(mapStateToData(path, () => this.refreshPassives(), { init: false }));
        }
    }

    // The equipped passives changed: re-read the reductions, re-price the cast
    // and re-check readiness, as a resource swap does. A running cooldown keeps
    // the length it started with; the next cast uses the new one.
    refreshPassives(): void {
        if (!this.scene) return;
        this.passiveMods = readPassiveMods(this.spellType);
        this.typedCost = this.resourceCost();
        this.showCooldownState();
        if (this.watchingResource) this.onResourceChangeHandler();
    }

    rebindResource(previous: Pick<Phaser.Events.EventEmitter, "off">): void {
        previous.off("change", this.onResourceChangeHandler, this);
        this.typedCost = this.resourceCost();
        this.showCooldownState();
        if (!this.watchingResource) return;
        this.player.resource.on("change", this.onResourceChangeHandler, this);
        this.onResourceChangeHandler();
    }

    // Apply a level change in place (cooldown, button and listeners untouched).
    setLevel(level: SpellLevel): void {
        this.level = level;
        if (this.slotState === "alternate" && this.parkedFields) {
            // Level curves scale the primary state's fields: apply them to the
            // parked primary, leaving the live alternate untouched.
            const live = this.readSlotFields();
            Object.assign(this, this.parkedFields);
            this.applyLevel();
            this.parkedFields = this.readSlotFields();
            Object.assign(this, live);
            return;
        }
        this.applyLevel();
    }

    /**
     * Switch a two-state slot (#739) to `state`, driven by the spell's own typed
     * signal (e.g. "my minion is alive" → alternate, gone → primary). No-op for a
     * single-state spell or when already there. The button pops to the new
     * icon; cost, cooldown and targeting read the new state from here on.
     */
    setSlotState(state: SlotState): void {
        if (!this.alternate || !this.scene || state === this.slotState) return;
        // Whatever this slot had primed, walking into range or winding up is
        // cancelled at no cost, as a move does; a committed channel runs on.
        this.player.casting?.notifyDisabled(this);

        const next = this.parkedFields ?? alternateFields(this.alternate);
        this.parkedFields = this.readSlotFields();
        Object.assign(this, next);
        this.typedCost = this.resourceCost();

        if (state === "alternate") {
            this.parkedCooldown = this.cooldownTimer;
            this.cooldownTimer = undefined;
        } else {
            this.cooldownTimer?.stop();
            this.cooldownTimer = this.parkedCooldown;
            this.parkedCooldown = undefined;
        }
        this.slotState = state;
        if (this.spellType) store.dispatch(setAbilityState({ spell: this.spellType, state }));

        this.button.swapIcon(this.icon_name);
        this.showCooldownState();
        // A killed (cooldown-delay) spell stays off until it re-monitors.
        if (this.watchingResource) this.onResourceChangeHandler();
    }

    private readSlotFields(): SlotFields {
        return {
            icon_name: this.icon_name,
            cost: this.cost,
            cooldown: this.cooldown,
            energyCooldown: this.energyCooldown,
            targetKind: this.targetKind,
            castRange: this.castRange,
            castTime: this.castTime,
            channelDuration: this.channelDuration,
            aoeRadius: this.aoeRadius,
            projectile: this.projectile,
        };
    }

    // Show the live state's countdown (or none) on the button after a switch.
    private showCooldownState(): void {
        const timer = this.cooldownTimer;
        if (timer && !this.checkCooldown()) {
            this.button.showCooldown();
            this.button.setCooldownText(
                Math.ceil(this.cooldownLength(timer) - this.cooldownElapsed(timer))
            );
        } else {
            this.button.hideCooldown();
        }
    }

    // Recompute level-scaled fields from their L1 bases. Spells with scaled
    // aspects beyond `power` override it and call it at the end of their
    // constructor; setLevel() re-runs it on a live level change.
    applyLevel(): void {}

    checkResource(): boolean {
        return this.typedCost <= this.player.resource.getValue();
    }

    // How long `timer` runs: the length it started with, so readiness, the
    // countdown text and the overlay all end together; a passive or resource
    // change applies from the next cast. A counter with no recorded length (not
    // started by setCooldown) uses the live cooldown.
    private cooldownLength(timer: Phaser.Tweens.Tween): number {
        return this.cooldownLengths?.get(timer) ?? this.effectiveCooldown;
    }

    // How far `timer` has run (s).
    private cooldownElapsed(timer: Phaser.Tweens.Tween): number {
        return Math.max(timer.getValue() ?? 0, this.cooldownStarts?.get(timer) ?? 0);
    }

    checkCooldown(): boolean {
        const timer = this.cooldownTimer;
        const elapsed = timer?.getValue();
        // A retained cooldown blocks from its first frame, including elapsed 0.
        return (
            this.effectiveCooldown === 0 ||
            elapsed == null ||
            elapsed >= this.cooldownLength(timer!)
        );
    }

    checkReady(): boolean {
        return this.checkResource() && this.checkCooldown();
    }

    onResourceChangeHandler(): void {
        this.checkReady() ? this.enableSpell() : this.disableSpell("resource change");
    }

    enableSpell(): void {
        if (!this.enabled) {
            this.button.setEnabled(true);
            this.button.setEvents("on");
            this.enabled = true;
        }
    }

    monitorSpell(): void {
        // off() first: spell:enableall may re-monitor an already-watching spell.
        this.player.resource.off("change", this.onResourceChangeHandler, this);
        this.player.resource.on("change", this.onResourceChangeHandler, this);
        this.watchingResource = true;
        if (this.checkReady()) this.enableSpell();
    }

    disableSpell(from: string): void {
        if (this.enabled) {
            this.button.setEnabled(false);
            this.button.setEvents("off");
            this.button.out();
            this.enabled = false;
            // A spell that just became unavailable cannot stay primed,
            // queued or mid-cast in the controller.
            this.player.casting?.notifyDisabled(this);
        }
    }

    killSpell(): void {
        this.player.resource.off("change", this.onResourceChangeHandler, this);
        this.watchingResource = false;
        this.disableSpell("kill spell");
    }

    // A cooldown counter for `state` (default: the live one). The button only
    // follows it while `state` is live, so a parked primary cooldown counts down
    // silently while the alternate shows. Single-state spells are always live.
    setCooldown(state: SlotState = this.slotState): Phaser.Tweens.Tween | undefined {
        const cooldown =
            state === this.slotState
                ? this.effectiveCooldown
                : spellCooldownFor(
                      this.parkedFields ?? { cooldown: 0 },
                      this.player.resource.name,
                      this.passiveMods
                  );
        if (cooldown === 0) {
            if (state === this.slotState) {
                this.button.hideCooldown();
                this.onResourceChangeHandler();
            }
            return undefined;
        }
        return this.cooldownCounter(state, cooldown);
    }

    // A counter for `state` running from `from` to `length` (s), at one second
    // per second, recorded with its length.
    private cooldownCounter(state: SlotState, length: number, from = 0): Phaser.Tweens.Tween {
        const timer = this.scene.tweens.addCounter({
            from,
            to: length,
            duration: (length - from) * 1000,
            onStart: () => {
                if (this.slotState !== state || this.effectiveCooldown === 0) return;
                this.button.showCooldown();
            },
            onUpdate: (tween: Phaser.Tweens.Tween) => {
                if (this.slotState !== state || this.effectiveCooldown === 0) return;
                // Whole seconds left, rounded up (a reduced cooldown can be fractional).
                const time = Math.ceil(length - (tween.getValue() ?? 0));
                this.button.setCooldownText(time);
            },
            onComplete: () => this.endCooldown(state),
        });
        (this.cooldownLengths ??= new WeakMap()).set(timer, length);
        if (from > 0) (this.cooldownStarts ??= new WeakMap()).set(timer, from);
        return timer;
    }

    // A counter for `state` ran out: the slot is ready again if `state` is live.
    private endCooldown(state: SlotState): void {
        if (this.slotState !== state || this.effectiveCooldown === 0) return;
        this.button.hideCooldown();
        this.onResourceChangeHandler();
    }

    /**
     * Takes `seconds` off the remaining time of this slot's running cooldowns
     * (the live state's, and a primary's parked behind its alternate), floored
     * at 0: a counter cut to nothing ends now, as if it had run out. Each keeps
     * its length. Passives (e.g. Leyline) call it; a spell not cooling down is
     * untouched.
     */
    reduceCooldown(seconds: number): void {
        if (!this.scene || seconds <= 0) return;
        const live = this.cutCooldown(this.cooldownTimer, this.slotState, seconds);
        this.cooldownTimer = live.timer;
        // A parked counter that runs out just goes: the slot reads it on return.
        this.parkedCooldown = this.cutCooldown(this.parkedCooldown, "primary", seconds).timer;
        if (live.ended) this.endCooldown(this.slotState);
    }

    /** Ends this slot's running cooldowns now (Momentum): `reduceCooldown` of all that is left. */
    resetCooldown(): void {
        this.reduceCooldown(Number.POSITIVE_INFINITY);
    }

    // `timer` (counting for `state`) with `seconds` taken off what is left: a
    // fresh counter from the new point, or none (`ended`) once nothing is left.
    private cutCooldown(
        timer: Phaser.Tweens.Tween | undefined,
        state: SlotState,
        seconds: number
    ): { timer: Phaser.Tweens.Tween | undefined; ended: boolean } {
        if (!timer) return { timer, ended: false };
        const length = this.cooldownLength(timer);
        const elapsed = this.cooldownElapsed(timer);
        if (elapsed >= length) return { timer, ended: false };
        timer.stop();
        const from = elapsed + seconds;
        if (from >= length) return { timer: undefined, ended: true };
        const next = this.cooldownCounter(state, length, from);
        if (state === this.slotState && this.effectiveCooldown !== 0)
            this.button.setCooldownText(Math.ceil(length - from));
        return { timer: next, ended: false };
    }

    // Start the cooldown of the state that was cast — a two-state slot can flip
    // inside its own effect (a summon turns the slot into its command state).
    protected startCooldown(state: SlotState): void {
        if (state === this.slotState) {
            this.cooldownTimer = this.setCooldown(state);
        } else if (state === "primary") {
            this.parkedCooldown?.stop();
            this.parkedCooldown = this.setCooldown(state);
        }
        // Cast as the alternate but already back on primary: the alternate's
        // cooldown was reset by that switch, so none starts.
    }

    // The effect of `state`: effect() for primary (and every single-state spell),
    // alternateEffect() for a two-state slot's alternate.
    private stateEffect(state: SlotState, target: TargetType | undefined): void {
        if (state === "alternate") this.alternateEffect(target);
        else this.effect(target);
    }

    castSpell(target?: TargetType): void {
        this.target = target;
        // Snapshot the cast state: the effect may switch a two-state slot, but
        // the cast still pays and cools down as the state that was pressed.
        const state = this.slotState;
        const cost = this.typedCost;
        if (this.projectile && target && typeof target === "object" && "x" in target) {
            // Effect and impact VFX land when the projectile arrives.
            this.launchProjectile(target as unknown as ProjectileTarget, state);
        } else {
            this.stateEffect(state, target);
            this.animation = this.hasAnimation ? this.startAnimation() : null;
        }
        this.player.resource.adjustValue(-cost);
        // Check if cooldown should be trigger automatically. Other wise spell must handle this.
        if (!this.cooldownDelayAll) {
            if (!this.cooldownDelay) {
                this.startCooldown(state);
            } else {
                this.killSpell();
            }
        } else {
            this.scene.events.emit("spell:disableall", this);
        }
        this.scene.events.emit("spell:cast", this);
    }

    launchProjectile(target: ProjectileTarget, state: SlotState = this.slotState): void {
        if (!this.projectile) return;
        const pierce = this.projectilePierce();
        new Projectile({
            scene: this.scene,
            x: this.player.x,
            y: this.player.y - 10,
            key: this.projectile.key,
            frame: this.projectile.frame,
            speed: this.projectile.speed,
            target,
            onImpact: (impacted) => {
                // Projectile spells (Fireball, Frostbolt) land with a bang.
                playSfx("explosion");
                this.stateEffect(state, impacted as TargetType);
                this.animation = this.hasAnimation ? this.startAnimation() : null;
            },
            pierce: pierce && {
                ...pierce,
                // Every other target the bolt passes through takes the same
                // effect; the impact VFX stays on the aimed target.
                onPierce: (pierced) => {
                    playSfx("explosion");
                    this.stateEffect(state, pierced as TargetType);
                },
            },
        });
    }

    // How a projectile cast passes through targets, read at launch; none by
    // default. A spell whose augment pierces (e.g. a legendary) overrides it.
    protected projectilePierce():
        | { targets(): readonly PierceTarget[]; throughPx: number; maxExtra?: number }
        | undefined {
        return undefined;
    }

    // Button press / hotkey entry point.
    press(): void {
        this.player.casting.request(this);
    }

    // Visual hooks driven by the CastingController. The button stays
    // interactive while primed so pressing it again cancels the prime.
    onPrimed(): void {
        this.button.primedTint();
    }

    onPrimeCleared(): void {
        this.button.clearPrimed();
    }

    effect(target: TargetType | undefined): void {
        // This method should be implemented by subclasses
    }

    // The alternate state's effect (two-state slots, #739); two-state spells
    // override it.
    alternateEffect(target: TargetType | undefined): void {}

    /**
     * Where an effect following `target` should sit: the player's body centre
     * (Player.centre()) for the player, the target's position otherwise. Null
     * when there is no positioned target.
     */
    targetCentre(): { x: number; y: number } | null {
        const target = this.target;
        if (!target || typeof target !== "object") return null;
        if (hasCentre(target)) return target.centre();
        if ("x" in target && "y" in target) return { x: target.x as number, y: target.y as number };
        return null;
    }

    setAnimation(): void {
        this.scene.anims.create({
            key: this.name + "-animation",
            frames: this.scene.anims.generateFrameNumbers(this.name + "-effect", {
                start: 0,
                end: 24,
            }),
            frameRate: 24,
            repeat: this.loop ? -1 : 0,
            showOnStart: true,
            hideOnComplete: true,
        });
        this.on("animationstart", this.animationStart);
        this.on("animationupdate", this.animationUpdate);
        this.on("animationcomplete", this.animationComplete);
    }

    // Holding functions
    animationStart(): void {}
    animationUpdate(): void {}
    animationComplete(): void {}

    startAnimation(): void {
        this.anims.play(this.name + "-animation");
    }

    // `target`: the one target this value hits, when the spell rolls per hit.
    // Its crit roll then takes the spell's exact-school bonuses against that
    // target (Brittle: +crit vs a slowed one), read live, before this hit's own
    // effects land.
    setValue(
        { reducer = (v: number) => v, ...value }: SpellValueOptions,
        target?: CritTarget
    ): SpellValue {
        // Banes (e.g. weaken) apply on read; unchanged when none are active.
        const stats: PlayerStats = this.player.banes.modify(store.getState().game.stats);
        // A healing or shield value takes the player's effect-strength passives.
        const scaled = scaledSpellValue(
            value,
            stats,
            this.spellType,
            this.level,
            playerEffectBonuses()
        );
        const crit = this.player.isCritical(this.critBonus(target));
        const total = reducer(crit ? scaled * 1.5 : scaled);
        return { crit: crit, amount: total };
    }

    // Extra crit chance (points) for one hit on `target` from the active epics
    // of the spell's exact school (combo schools are their own); none without
    // a target or a registry key.
    critBonus(target?: CritTarget): number {
        if (!target || !this.spellType) return 0;
        return schoolCritBonus(playerSchoolBonuses(SPELL_DEFS[this.spellType].school), target);
    }
}

export default Spell;
