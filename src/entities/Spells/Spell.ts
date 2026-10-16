import { GameObjects, Scenes } from "phaser";
import store from "@store";
import SpellButton from "@entities/UI/SpellButton";
import Projectile from "@entities/Weapons/Projectile";
import { playSfx } from "@services/sfx";
import type { ProjectileTarget } from "@entities/Weapons/Projectile";
import { scaledSpellValue } from "@/lib/spellValues";
import type {
    SpellOptions,
    TargetType,
    PlayerStats,
    TargetKind,
    SpellProjectileConfig,
    SpellLevel,
    SpellType,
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
    public cooldownTimer!: Phaser.Tweens.Tween;
    public target: TargetType | undefined;
    // Holds whatever the (subclass-overridable) startAnimation() returns. The
    // base returns void and the value is never read back, so it stays untyped.
    public animation: unknown;
    // Whether the spell is listening to the player resource's "change" (off
    // while killed by a cooldown-delay spell), so a resource swap re-binds only
    // a listening spell.
    private watchingResource = false;

    constructor({ scene, x, y, key, ...config }: SpellOptions) {
        super(scene, x, y, key);
        Object.assign(this, config);

        this.typedCost = this.cost[this.player.resource.name];
        this.hasAnimation = true;
        this.enabled = false;

        this.setAnimation();
        this.button = new SpellButton({
            scene: this.scene,
            icon_name: this.icon_name,
            slot: this.slot,
            hotkey: this.hotkey,
            cooldown: this.cooldown,
            onPress: () => this.press(),
        });
        // Initial state is assumed to be off so monitor spell.
        this.monitorSpell();

        this.scene.events.on("spell:disableall", this.killSpell, this);
        this.scene.events.on("spell:enableall", this.monitorSpell, this);
        this.scene.add.existing(this).setDepth(1000).setVisible(false);

        // Lifecycle: the spell registers listeners on external emitters
        // (scene.events, the player resource, its button + the keyboard) that
        // Phaser does not remove for us. The spell GameObject is not destroyed on
        // scene SHUTDOWN (a shut-down scene may reactivate), so its scene.events
        // listeners would otherwise accumulate across runs — clean up on both
        // SHUTDOWN and an individual destroy.
        this.scene.events.once(Scenes.Events.SHUTDOWN, this.cleanup, this);
        this.once(GameObjects.Events.DESTROY, this.cleanup, this);
    }

    cleanup(): void {
        // Spell is the only entity registered on *both* SHUTDOWN and DESTROY, so
        // the two paths can fire for the same instance. Phaser's destroy() clears
        // `this.scene` on its way out (after emitting DESTROY), so if destroy ran
        // first there is no scene left to release listeners from — and every
        // external listener below was already released by that first pass.
        // Bail rather than dereference a dead object: without this guard the
        // second pass throws "Cannot read properties of undefined (reading
        // 'events')" out of Systems.shutdown, taking the scene transition with it.
        if (!this.scene) return;

        // Remove listeners registered on external emitters (the spell's own
        // listeners are removed by Phaser's destroy()). Idempotent: off() is a
        // no-op when the listener is already gone, so the overlapping SHUTDOWN
        // and DESTROY paths can both run safely.
        this.scene.events.off("spell:disableall", this.killSpell, this);
        this.scene.events.off("spell:enableall", this.monitorSpell, this);
        this.scene.events.off(Scenes.Events.SHUTDOWN, this.cleanup, this);
        this.player.resource.off("change", this.onResourceChangeHandler, this);
        this.watchingResource = false;
        this.button.cleanup();
    }

    // The player's resource was swapped (ascension change): move the listener
    // from `previous` to the new resource, re-read the cost in its currency and
    // re-check readiness. Cooldowns are untouched.
    rebindResource(previous: Pick<Phaser.Events.EventEmitter, "off">): void {
        previous.off("change", this.onResourceChangeHandler, this);
        this.typedCost = this.cost[this.player.resource.name];
        if (!this.watchingResource) return;
        this.player.resource.on("change", this.onResourceChangeHandler, this);
        this.onResourceChangeHandler();
    }

    // Apply a level change in place (cooldown, button and listeners untouched).
    setLevel(level: SpellLevel): void {
        this.level = level;
        this.applyLevel();
    }

    // Recompute level-scaled fields from their L1 bases. Spells with scaled
    // aspects beyond `power` override it and call it at the end of their
    // constructor; setLevel() re-runs it on a live level change.
    applyLevel(): void {}

    checkResource(): boolean {
        return this.typedCost <= this.player.resource.getValue();
    }

    checkCooldown(): boolean {
        return (
            !this.cooldownTimer ||
            !this.cooldownTimer?.getValue() ||
            this.cooldownTimer.getValue() === this.cooldown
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

    setCooldown(): Phaser.Tweens.Tween {
        return this.scene.tweens.addCounter({
            from: 0,
            to: this.cooldown,
            duration: this.cooldown * 1000,
            onStart: () => {
                this.button.showCooldown();
            },
            onUpdate: (tween: Phaser.Tweens.Tween) => {
                const time = this.cooldown - Math.floor(tween.getValue() ?? 0);
                this.button.setCooldownText(time);
            },
            onComplete: () => {
                this.button.hideCooldown();
                this.onResourceChangeHandler();
            },
        });
    }

    castSpell(target?: TargetType): void {
        this.target = target;
        if (this.projectile && target && typeof target === "object" && "x" in target) {
            // Effect and impact VFX land when the projectile arrives.
            this.launchProjectile(target as unknown as ProjectileTarget);
        } else {
            this.effect(target);
            this.animation = this.hasAnimation ? this.startAnimation() : null;
        }
        this.player.resource.adjustValue(-this.typedCost);
        // Check if cooldown should be trigger automatically. Other wise spell must handle this.
        if (!this.cooldownDelayAll) {
            if (!this.cooldownDelay) {
                this.cooldownTimer = this.setCooldown();
            } else {
                this.killSpell();
            }
        } else {
            this.scene.events.emit("spell:disableall", this);
        }
        this.scene.events.emit("spell:cast", this);
    }

    launchProjectile(target: ProjectileTarget): void {
        if (!this.projectile) return;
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
                this.effect(impacted as TargetType);
                this.animation = this.hasAnimation ? this.startAnimation() : null;
            },
        });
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

    setValue({
        base,
        key,
        reducer = (v: number) => v,
    }: {
        base: number;
        key: string;
        reducer?: (v: number) => number;
    }): SpellValue {
        // Banes (e.g. weaken) apply on read; unchanged when none are active.
        const stats: PlayerStats = this.player.banes.modify(store.getState().game.stats);
        const scaled = scaledSpellValue({ base, key }, stats, this.spellType, this.level);
        const crit = this.player.isCritical();
        const total = reducer(crit ? scaled * 1.5 : scaled);
        return { crit: crit, amount: total };
    }
}

export default Spell;
