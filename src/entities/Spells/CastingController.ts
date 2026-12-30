import { Math as PhaserMath, Scenes } from "phaser";
import TargetReticle from "@entities/UI/TargetReticle";
import type { CombatType, TargetKind, TargetType } from "@/types/game";
import type { GameSceneLike } from "@/types/scene";
import type Enemy from "@entities/Enemy/Enemy";
import Corpses from "@entities/Enemy/Corpses";
import type { Corpse } from "@entities/Enemy/Corpses";

// How near a corpse a tap must land to pick it (#701): the live enemy tap
// circle's radius.
export const CORPSE_PICK_RADIUS = 18;

// The subset of Spell the controller drives. Kept narrow so tests can fake a
// spell without booting Phaser, and so the controller never reaches into
// button/VFX internals.
export interface CastableSpell {
    name: string;
    targetKind: TargetKind;
    castRange?: number;
    // Targets nearer than this can't be cast at (gap-closers like Charge).
    minCastRange?: number;
    castTime?: number;
    // Wind-up (s) read at each cast, for a spell an augment can shorten or
    // remove (Hunter's Patience, Swift Prayer); wins over the static `castTime`.
    windUpTime?(): number;
    channelDuration?: number;
    // Channel length (s) read at each cast, for a spell an augment can turn
    // into an instant cast (Surge); wins over the static `channelDuration`.
    channelTime?(): number;
    // Defaults retain legacy channels: non-ranged damage interrupts them.
    channelInterruptOnHit?: boolean;
    // Directional channels can continue after their initial aim target dies.
    channelRequiresTarget?: boolean;
    aoeRadius?: number;
    // Skip the placement ring while primed; it shows only once a point/enemy is tapped.
    hidePrimeRing?: boolean;
    // No following or placement ring; still primes and commits on normal taps.
    hideTargetReticle?: boolean;
    checkReady(): boolean;
    castSpell(target?: TargetType): void;
    // Ability-specific eligibility for targets picked automatically.
    canAutoSelect?(target: { x: number; y: number }): boolean;
    // Optional automatic ranking; explicit selection/taps retain priority.
    autoTargetPriority?: "lowest-health";
    // Enemy spells that always wait for a tap and preserve an existing attack target.
    manualTarget?: boolean;
    // Which corpses a "corpse" spell accepts, auto-picked or tapped (#701).
    canTargetCorpse?(corpse: Corpse): boolean;
    // Visual hooks the owner maps to its button tints.
    onPrimed?(): void;
    onPrimeCleared?(): void;
    // A remote target is released by a primed floor/self tap, without casting.
    onTargetCleared?(): void;
    // A channelled spell stops its ongoing effect here when broken early.
    interruptChannel?(): void;
    // Dashes and teleports: blocked while the caster is rooted (#639).
    movesCaster?: boolean;
}

// The subset of Player the controller needs for approach/root behaviour.
export interface CasterLike {
    x: number;
    y: number;
    alive: boolean;
    idle(): void;
    moveToWorldPoint(point: { x: number; y: number }, replanDistance?: number): void;
    // Control states (#639): a stun blocks every cast, a root blocks movement spells.
    isStunned?(): boolean;
    isRooted?(): boolean;
}

// Anything a cast can land on: an enemy/player (which expose `alive`), a
// corpse (`present` until it decomposes or is consumed) or a bare ground point.
interface CastTarget {
    x: number;
    y: number;
    alive?: boolean;
    present?: boolean;
}

// A target that died, decomposed or was consumed since it was picked.
const isGone = (target: CastTarget): boolean => target.alive === false || target.present === false;

interface PendingCast {
    spell: CastableSpell;
    target: CastTarget;
}

interface ActiveCast extends PendingCast {
    phase: "windup" | "channel";
    timer: Phaser.Time.TimerEvent;
}

export type CastingState = "idle" | "primed" | "approaching" | "casting";

interface CastingControllerOptions {
    scene: GameSceneLike;
    player: CasterLike;
}

// Central owner of the cast flow for one player. Replaces the legacy
// per-spell input wiring and prime bookkeeping with one explicit state
// machine:
//
//   idle → (button press) → primed | approaching | casting → idle
//
// - "none"/"self" spells cast immediately on button press.
// - "enemy" spells cast at the selected enemy; with no live selection they
//   select an eligible enemy in range (nearest unless the spell ranks by HP) and
//   cast at it, and prime (commit on the next enemy tap) when no live enemy
//   is in range. Taps on the floor/player clear the prime.
// - "corpse" spells cast at the nearest valid corpse within castRange, else
//   prime; a primed world tap near a corpse commits, anywhere else clears.
// - "ground" spells prime and place at the next world tap (tap-to-place).
// - Out-of-range commits queue as "approaching": the controller walks the
//   player toward the target each update() and casts on arrival.
// - Wind-ups (castTime) and channels (channelDuration) hold the "casting"
//   state; a move command, taking a hit, or another cast request interrupts.
//
// Resource charging and cooldowns stay inside Spell.castSpell(), so a
// wind-up interrupted before completion costs nothing.
class CastingController {
    private scene: GameSceneLike;
    private player: CasterLike;
    private primed: CastableSpell | null = null;
    private pending: PendingCast | null = null;
    private casting: ActiveCast | null = null;
    // Placement ring for ground spells. Optional so the prototype-fake tests
    // (which skip the constructor) exercise the flow without a display list.
    private reticle?: TargetReticle;

    constructor({ scene, player }: CastingControllerOptions) {
        this.scene = scene;
        this.player = player;
        this.reticle = new TargetReticle(scene);

        this.scene.events.on("pointerdown:enemy", this.onEnemyTap, this);
        this.scene.events.on("pointerdown:player", this.onPlayerTap, this);
        this.scene.events.on("keypress:esc", this.cancelAll, this);
        // Damage that reaches health breaks casts (a hit the shield absorbs in
        // full emits no player:hit); the hit carries its combat type so
        // channels can ignore ranged ones.
        this.scene.events.on("player:hit", this.onHit, this);
        // Explicit control notifications are separate from damage and stat changes.
        this.scene.events.on("player:stun", this.cancelAll, this);
        this.scene.events.on("player:interrupt", this.cancelAll, this);
        this.scene.events.on("player:dead", this.cancelAll, this);
        // The controller is not a GameObject, so SHUTDOWN is its only
        // lifecycle signal; Player.cleanup() also calls cleanup() (idempotent).
        this.scene.events.once(Scenes.Events.SHUTDOWN, this.cleanup, this);
    }

    getState(): CastingState {
        if (this.casting) return "casting";
        if (this.pending) return "approaching";
        if (this.primed) return "primed";
        return "idle";
    }

    isPrimed(): boolean {
        return this.primed !== null;
    }

    isCasting(): boolean {
        return this.casting !== null;
    }

    /**
     * Combat lab only: holds a practice wind-up or channel for `seconds`, with
     * no spell behind it, so a dash (or anything else) can be seen breaking it.
     */
    holdForLab(phase: "windup" | "channel", seconds: number): void {
        this.cancelAll();
        const practice = { name: "Practice", castTime: seconds } as unknown as CastableSpell;
        this.casting = {
            spell: practice,
            target: this.player as unknown as CastTarget,
            phase,
            timer: this.scene.time.delayedCall(seconds * 1000, () => {
                if (this.casting?.spell === practice) this.casting = null;
            }),
        };
    }

    /** The cast in progress: a wind-up, a channel, or none. */
    castPhase(): "windup" | "channel" | null {
        return this.casting?.phase ?? null;
    }

    // A manual secondary cast can approach a different enemy while keeping the
    // old attack selection. Its approach must win over the auto-attack chase.
    isControllingMovement(): boolean {
        return this.isCasting() || this.pending?.spell.manualTarget === true;
    }

    // Entry point from a SpellButton press (or hotkey).
    request(spell: CastableSpell): void {
        // Pressing the button of whatever is in flight is a plain cancel;
        // pressing a different button cancels it and starts the new request.
        if (this.casting) {
            const same = this.casting.spell === spell;
            this.interruptCast();
            if (same) return;
        }
        if (this.pending) {
            const same = this.pending.spell === spell;
            this.cancelPending();
            if (same) return;
        }
        if (this.primed) {
            const same = this.primed === spell;
            this.clearPrime();
            if (same) return;
        }

        if (!spell.checkReady()) return;
        if (this.player.isStunned?.()) return;
        if (spell.movesCaster && this.player.isRooted?.()) return;

        switch (spell.targetKind) {
            case "none":
            case "self":
                this.commit(spell, this.player);
                break;
            case "remote-enemy": {
                const selected = this.scene.selected;
                // Only the remote actor receives this order; preserve the
                // player's attack target and movement when commanding or priming.
                if (selected?.alive) this.commit(spell, selected);
                else this.prime(spell);
                break;
            }
            case "enemy": {
                if (spell.manualTarget) {
                    this.prime(spell);
                    break;
                }
                const selected = this.scene.selected;
                // A spell with a min range only auto-casts at a target inside
                // its [min, max] band; anything else primes for a tap.
                const banded = spell.minCastRange !== undefined;
                const target =
                    selected && selected.alive
                        ? !banded || this.inBand(spell, selected)
                            ? selected
                            : null
                        : this.selectAutoEnemy(spell);
                if (target) {
                    this.commit(spell, target);
                } else {
                    this.prime(spell);
                }
                break;
            }
            case "ground":
                this.prime(spell);
                break;
            case "corpse": {
                const corpse = this.corpses()?.nearest(
                    this.player,
                    spell.castRange ?? Infinity,
                    this.corpseFilter(spell)
                );
                if (corpse) this.commit(spell, corpse);
                else this.prime(spell);
                break;
            }
        }
    }

    // Called at input sources before normal selection/movement events fire.
    // Remote orders and manual secondary casts must not change attack selection.
    consumeTargetTap(enemy?: CastTarget): boolean {
        if (this.primed?.targetKind === "remote-enemy") {
            if (enemy) this.onEnemyTap(enemy);
            else this.onPlayerTap();
            return true;
        }
        if (this.primed?.manualTarget && !enemy) {
            this.clearPrime();
            return true;
        }
        const manual = this.primed?.manualTarget || this.pending?.spell.manualTarget;
        if (manual && enemy && this.scene.selected?.alive) {
            this.onEnemyTap(enemy);
            return true;
        }
        // With no attack selection, let the ordinary tap select the enemy so
        // auto-attacks begin after the cast (and any walk into cast range).
        return false;
    }

    // World tap routing, delegated from Player.gameDownHandler so exactly one
    // listener decides whether the tap is a placement/cancel or a move.
    // Returns true when the tap was consumed and must not become a move.
    onGroundTap(pointer: { x: number; y: number }): boolean {
        if (this.consumeTargetTap()) return true;
        if (!this.primed) return false;
        const spell = this.primed;
        if (spell.targetKind === "ground") {
            // Leaving primed for the commit path: no "cleared" event — the
            // cast is still in flight and fire()/cancel restores visuals.
            this.primed = null;
            const point = this.scene.cameras.main.getWorldPoint(pointer.x, pointer.y);
            if (!spell.hideTargetReticle) this.reticle?.placeAt(point, spell.aoeRadius);
            this.commit(spell, { x: point.x, y: point.y });
        } else if (spell.targetKind === "corpse") {
            // Corpses take no input: a tap on one lands here as a world tap.
            const point = this.scene.cameras.main.getWorldPoint(pointer.x, pointer.y);
            const corpse = this.corpses()?.nearest(
                point,
                CORPSE_PICK_RADIUS,
                this.corpseFilter(spell)
            );
            if (!corpse) {
                this.clearPrime();
                return true;
            }
            this.primed = null;
            this.commit(spell, corpse);
        } else {
            // Tapping the floor with a primed targeted spell deselects it.
            this.clearPrime();
        }
        return true;
    }

    onPlayerTap(): void {
        if (!this.primed) return;
        const spell = this.primed;
        if (spell.targetKind === "remote-enemy") {
            this.clearPrime();
            spell.onTargetCleared?.();
            return;
        }
        if (spell.targetKind === "ground") {
            this.primed = null;
            const point = { x: this.player.x, y: this.player.y };
            if (!spell.hideTargetReticle) this.reticle?.placeAt(point, spell.aoeRadius);
            this.commit(spell, point);
        } else {
            this.clearPrime();
        }
    }

    onEnemyTap(enemy: CastTarget): void {
        if (this.primed) {
            const spell = this.primed;
            if (spell.targetKind === "enemy" || spell.targetKind === "remote-enemy") {
                // Too close: drop the prime; the tap's own selection makes the
                // player auto-attack the enemy instead.
                if (this.distanceTo(enemy) < (spell.minCastRange ?? 0)) {
                    this.clearPrime();
                    return;
                }
                this.primed = null;
                this.commit(spell, enemy);
            } else if (spell.targetKind === "ground") {
                this.primed = null;
                const point = { x: enemy.x, y: enemy.y };
                if (!spell.hideTargetReticle) this.reticle?.placeAt(point, spell.aoeRadius);
                this.commit(spell, point);
            } else {
                this.clearPrime();
            }
            return;
        }
        // Tapping another enemy while walking into range retargets the
        // queued cast rather than abandoning it.
        if (this.pending && this.pending.spell.targetKind === "enemy") {
            this.pending = { spell: this.pending.spell, target: enemy };
        }
    }

    // A user move command cancels a queued approach and breaks casts.
    interruptForMove(): void {
        this.cancelPending();
        this.interruptCast();
    }

    // Wind-ups break on damage. Channels retain the legacy ranged exemption;
    // an explicit opt-out also keeps them running through other damage types.
    // Stuns and explicit interrupts always use their separate notification path.
    onHit(_player?: unknown, attackType?: CombatType): void {
        if (
            this.casting?.phase === "channel" &&
            (this.casting.spell.channelInterruptOnHit === false || attackType === "ranged")
        )
            return;
        this.interruptCast();
    }

    // A spell that became unavailable (resource drained, disableall) cannot
    // stay primed/queued/casting. Identity comparison only, so legacy spells
    // (no targetKind yet) can call this unconditionally from their disable
    // path — they are never in the controller's state.
    notifyDisabled(spell: object): void {
        if (this.primed === spell) this.clearPrime();
        if (this.pending?.spell === spell) this.cancelPending();
        // A wind-up is cancelled if its spell goes unavailable (its cost hasn't
        // committed yet). A channel must not be: by the time it is running the
        // cast has committed, the cost is charged and the effect is live, so the
        // spell going "not ready" — which right after a successful cast means
        // "on cooldown", fired by the very next resource-regen `change` — would
        // otherwise tear down its own channel a frame after it started. Genuine
        // channel stops come through interruptForMove/onHit/request instead.
        if (this.casting?.spell === spell && this.casting.phase !== "channel") {
            this.interruptCast();
        }
    }

    cancelAll(): void {
        this.clearPrime();
        this.cancelPending();
        this.interruptCast();
    }

    // Drives the approach; called from Player.update every frame.
    update(): void {
        // Channels must release their effects and cast bar when the target dies.
        if (
            this.casting?.phase === "channel" &&
            this.casting.spell.channelRequiresTarget !== false &&
            isGone(this.casting.target)
        ) {
            this.interruptCast();
        }
        if (!this.pending) return;
        const { spell, target } = this.pending;
        if (isGone(target)) {
            this.cancelPending();
            return;
        }
        const distance = PhaserMath.Distance.Between(
            this.player.x,
            this.player.y,
            target.x,
            target.y
        );
        if (distance <= (spell.castRange ?? Infinity)) {
            this.pending = null;
            this.player.idle();
            this.startCast(spell, target);
        } else {
            this.player.moveToWorldPoint(target, 8);
        }
    }

    // Auto-target for a damaging press with nothing selected: pick the live
    // enemy nearest the player within the spell's castRange and select it the
    // same way Enemy's pointerdown handler does (the emit deselects any
    // previous pick, then select() sets scene.selected), so the player
    // auto-attacks it as if it had been clicked. Returns null when no live
    // enemy is in range (or none exist, e.g. town, which has no enemies group).
    private distanceTo(target: { x: number; y: number }): number {
        return PhaserMath.Distance.Between(this.player.x, this.player.y, target.x, target.y);
    }

    private inBand(spell: CastableSpell, target: { x: number; y: number }): boolean {
        const distance = this.distanceTo(target);
        return distance >= (spell.minCastRange ?? 0) && distance <= (spell.castRange ?? Infinity);
    }

    private selectAutoEnemy(spell: CastableSpell): Enemy | null {
        const range = spell.castRange ?? Infinity;
        const minRange = spell.minCastRange ?? 0;
        const enemies = (this.scene.enemies?.getChildren() ?? []) as Enemy[];
        let closest: Enemy | null = null;
        let best = Infinity;
        let bestHealth = Infinity;
        for (const enemy of enemies) {
            if (!enemy.alive) continue;
            const distance = PhaserMath.Distance.Between(
                this.player.x,
                this.player.y,
                enemy.x,
                enemy.y
            );
            const health =
                spell.autoTargetPriority === "lowest-health" ? enemy.health.getValue() : 0;
            const preferred = health < bestHealth || (health === bestHealth && distance < best);
            if (
                distance >= minRange &&
                distance <= range &&
                preferred &&
                (spell.canAutoSelect?.(enemy) ?? true)
            ) {
                best = distance;
                bestHealth = health;
                closest = enemy;
            }
        }
        if (!closest) return null;
        this.scene.events.emit("pointerdown:enemy", closest);
        closest.select();
        return closest;
    }

    // The scene's corpse registry, if any enemy has died in it yet.
    private corpses(): Corpses | undefined {
        return Corpses.peek(this.scene);
    }

    private corpseFilter(spell: CastableSpell): ((corpse: Corpse) => boolean) | undefined {
        const accept = spell.canTargetCorpse;
        return accept ? (corpse) => accept.call(spell, corpse) : undefined;
    }

    private prime(spell: CastableSpell): void {
        this.primed = spell;
        if (spell.targetKind === "ground" && !spell.hidePrimeRing && !spell.hideTargetReticle) {
            this.reticle?.show(spell.aoeRadius);
        }
        spell.onPrimed?.();
        this.scene.events.emit("spell:primed", spell);
    }

    private clearPrime(): void {
        if (!this.primed) return;
        const spell = this.primed;
        this.primed = null;
        this.reticle?.hide();
        spell.onPrimeCleared?.();
        this.scene.events.emit("spell:cleared", spell);
    }

    private cancelPending(): void {
        if (!this.pending) return;
        const { spell } = this.pending;
        this.pending = null;
        spell.onPrimeCleared?.();
        this.scene.events.emit("spell:cleared", spell);
    }

    private commit(spell: CastableSpell, target: CastTarget): void {
        if (spell.targetKind !== "remote-enemy" && spell.castRange !== undefined) {
            const distance = PhaserMath.Distance.Between(
                this.player.x,
                this.player.y,
                target.x,
                target.y
            );
            if (distance > spell.castRange) {
                this.pending = { spell, target };
                return;
            }
        }
        this.startCast(spell, target);
    }

    private startCast(spell: CastableSpell, target: CastTarget): void {
        const castTime = spell.windUpTime?.() ?? spell.castTime ?? 0;
        if (castTime > 0) {
            // Root for the wind-up; the cast completes via the scene clock
            // (pause-aware) unless interrupted first.
            this.player.idle();
            this.casting = {
                spell,
                target,
                phase: "windup",
                timer: this.scene.time.delayedCall(castTime * 1000, this.completeCast, [], this),
            };
            this.scene.events.emit("spell:castbar:start", { spell, duration: castTime });
        } else {
            this.fire(spell, target);
        }
    }

    private completeCast(): void {
        if (!this.casting) return;
        const { spell, target } = this.casting;
        this.casting = null;
        // Recheck enemy range only at release: leaving and returning during
        // the wind-up is allowed. Failure costs nothing (castSpell never runs).
        if (
            isGone(target) ||
            !spell.checkReady() ||
            (spell.targetKind === "enemy" && !this.inBand(spell, target))
        ) {
            this.scene.events.emit("spell:castbar:stop", { spell, completed: false });
            this.scene.events.emit("spell:interrupted", spell);
            spell.onPrimeCleared?.();
            return;
        }
        this.scene.events.emit("spell:castbar:stop", { spell, completed: true });
        this.fire(spell, target);
    }

    private fire(spell: CastableSpell, target: CastTarget): void {
        spell.onPrimeCleared?.();
        // Read before the cast: a two-state slot (#739) can switch state inside
        // its own effect, and the channel belongs to the state that was cast.
        const channel = spell.channelTime?.() ?? spell.channelDuration ?? 0;
        // Targetless (PBAoE/aura) effects read the caster themselves; passing
        // the player would hit subclass effect(target) branches meant for
        // enemies (e.g. Multishot's per-enemy damage guard).
        spell.castSpell(spell.targetKind === "none" ? undefined : (target as TargetType));
        if (channel > 0) {
            // castSpell started the channel (cost charged up-front); hold the
            // casting state so movement/hits/new casts can break it.
            this.player.idle();
            this.casting = {
                spell,
                target,
                phase: "channel",
                timer: this.scene.time.delayedCall(channel * 1000, this.completeChannel, [], this),
            };
            this.scene.events.emit("spell:castbar:start", { spell, duration: channel });
        }
    }

    private completeChannel(): void {
        if (!this.casting) return;
        const { spell } = this.casting;
        this.casting = null;
        this.scene.events.emit("spell:castbar:stop", { spell, completed: true });
    }

    private interruptCast(): void {
        if (!this.casting) return;
        const { spell, phase, timer } = this.casting;
        this.casting = null;
        timer.remove(false);
        if (phase === "channel") spell.interruptChannel?.();
        spell.onPrimeCleared?.();
        this.scene.events.emit("spell:castbar:stop", { spell, completed: false });
        this.scene.events.emit("spell:interrupted", spell);
    }

    cleanup(): void {
        // Idempotent: off() and remove() are no-ops when already gone; the
        // SHUTDOWN self-subscription and Player.cleanup() can both land here.
        this.scene.events.off("pointerdown:enemy", this.onEnemyTap, this);
        this.scene.events.off("pointerdown:player", this.onPlayerTap, this);
        this.scene.events.off("keypress:esc", this.cancelAll, this);
        this.scene.events.off("player:hit", this.onHit, this);
        this.scene.events.off("player:stun", this.cancelAll, this);
        this.scene.events.off("player:interrupt", this.cancelAll, this);
        this.scene.events.off("player:dead", this.cancelAll, this);
        this.scene.events.off(Scenes.Events.SHUTDOWN, this.cleanup, this);
        if (this.casting) {
            this.casting.timer.remove(false);
            this.casting = null;
        }
        this.pending = null;
        this.primed = null;
        this.reticle?.cleanup();
    }
}

export default CastingController;
