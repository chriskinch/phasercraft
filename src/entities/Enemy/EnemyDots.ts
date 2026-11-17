import type { Events, Time } from "phaser";
import { ENEMY_DOT_DEFS } from "@entities/UI/baneDefs";
import type { DotDef, DotKind, DotSource } from "@entities/UI/baneDefs";
import { ENEMY_DOT_TICK } from "./events";
import type { DamageSource, DotTickEvent } from "./events";
import type { KillCredit } from "./death";

/** What a DoT needs from the enemy carrying it. */
export interface DotTarget {
    alive: boolean;
    health: { getValue(): number };
    hit(params: { power: number; type?: string; by?: KillCredit; source?: DamageSource }): void;
}

/** One application: the kind and who applied it, optionally overriding the defaults. */
export interface DotRequest {
    kind: DotKind;
    source: DotSource;
    /** Damage per tick for this application (its stack). */
    damage?: number;
    durationMs?: number;
}

/** Read-only view of one DoT slot (one kind from one source). */
export interface ActiveDot {
    kind: DotKind;
    source: DotSource;
    stacks: number;
    /** Damage the next tick deals (every stack). */
    damagePerTick: number;
    intervalMs: number;
    /** Until the last stack expires. */
    remainingMs: number;
    /** Damage still due before every stack expires. */
    remainingDamage: number;
}

interface Stack {
    damage: number;
    durationMs: number;
    // Only `independent` stacks own a timer; the others share the slot's.
    expiry?: Time.TimerEvent;
}

interface Slot {
    def: DotDef;
    source: DotSource;
    tickTimer: Time.TimerEvent;
    stacks: Stack[];
    expiry?: Time.TimerEvent;
    durationMs: number;
}

type Clock = Pick<Time.Clock, "addEvent">;
type Emitter = Pick<Events.EventEmitter, "emit">;

const slotKey = (kind: DotKind, source: DotSource) => `${kind}:${source}`;

/**
 * Enemy damage-over-time (#702): burn, poison and bleed, one slot per kind
 * and source. Each slot has one looping tick timer anchored to its first
 * application, so re-applying never delays or skips a tick; the stacking
 * rule (DotDef.stacking) only governs damage and expiry. A tick hits the
 * enemy through the normal health path (combat text) and then emits
 * ENEMY_DOT_TICK. Timers are on the scene clock (pause-aware) and are all
 * released by clear(); no tick lands once the enemy is dead or at 0 health.
 */
class EnemyDots<TTarget extends DotTarget = DotTarget> {
    private slots = new Map<string, Slot>();

    constructor(
        private clock: Clock,
        private events: Emitter,
        private target: TTarget
    ) {}

    apply(request: DotRequest): void {
        if (!this.target.alive) return;
        const def = ENEMY_DOT_DEFS[request.kind];
        const durationMs = request.durationMs ?? def.durationMs;
        if (!(durationMs > 0) || !(def.tick.intervalMs > 0)) return;
        const stack: Stack = { damage: request.damage ?? def.tick.damage, durationMs };
        const key = slotKey(request.kind, request.source);
        const slot = this.slots.get(key);
        if (!slot) {
            this.slots.set(key, this.open(def, request.source, stack));
            return;
        }
        switch (def.stacking) {
            case "refresh":
                // Newer values win; the tick cadence stays the first application's.
                slot.stacks = [stack];
                slot.durationMs = durationMs;
                this.setSlotExpiry(slot, durationMs);
                break;
            case "independent":
                slot.stacks.push(stack);
                this.setStackExpiry(slot, stack, durationMs);
                break;
            case "group": {
                if (slot.stacks.length < (def.maxStacks ?? Infinity)) slot.stacks.push(stack);
                const remaining = slot.expiry?.getRemaining() ?? 0;
                this.setSlotExpiry(slot, remaining + (def.extendMs ?? 0));
                break;
            }
        }
    }

    has(kind: DotKind, source?: DotSource): boolean {
        return this.matching(kind, source).length > 0;
    }

    list(): ActiveDot[] {
        return [...this.slots.values()].map((slot) => {
            const remaining = slot.stacks.map((stack) => this.stackRemaining(slot, stack));
            const next = slot.tickTimer.getRemaining();
            const interval = slot.def.tick.intervalMs;
            return {
                kind: slot.def.kind,
                source: slot.source,
                stacks: slot.stacks.length,
                damagePerTick: this.tickDamage(slot),
                intervalMs: interval,
                remainingMs: Math.max(0, ...remaining),
                remainingDamage: slot.stacks.reduce((sum, stack, i) => {
                    // remaining is mapped 1:1 from slot.stacks.
                    const left = remaining[i]!;
                    const ticks = left >= next ? Math.floor((left - next) / interval) + 1 : 0;
                    return sum + ticks * stack.damage;
                }, 0),
            };
        });
    }

    /** Damage still due from DoTs of `kind` (every kind if omitted), optionally one source's. */
    remainingDamage(kind?: DotKind, source?: DotSource): number {
        return this.list()
            .filter((dot) => (!kind || dot.kind === kind) && (!source || dot.source === source))
            .reduce((sum, dot) => sum + dot.remainingDamage, 0);
    }

    /**
     * Refreshes the duration of matching DoTs: every stack timer goes back to
     * the duration it was applied with, never shorter than it already is.
     */
    refresh(kind?: DotKind, source?: DotSource): void {
        for (const slot of this.matching(kind, source)) {
            if (slot.expiry) {
                const full = Math.max(slot.expiry.getRemaining(), slot.durationMs);
                this.setSlotExpiry(slot, full);
            }
            for (const stack of slot.stacks) {
                if (!stack.expiry) continue;
                this.setStackExpiry(
                    slot,
                    stack,
                    Math.max(stack.expiry.getRemaining(), stack.durationMs)
                );
            }
        }
    }

    /** Removes matching DoTs (all if no kind) without ticking them. Idempotent. */
    clear(kind?: DotKind, source?: DotSource): void {
        const slots = kind ? this.matching(kind, source) : [...this.slots.values()];
        slots.forEach((slot) => this.close(slot));
    }

    private matching(kind?: DotKind, source?: DotSource): Slot[] {
        return [...this.slots.values()].filter(
            (slot) => (!kind || slot.def.kind === kind) && (!source || slot.source === source)
        );
    }

    private open(def: DotDef, source: DotSource, stack: Stack): Slot {
        // The tick timer is added before any expiry timer so that, when the
        // last tick lands on the expiry frame, the clock fires it first.
        const slot: Slot = {
            def,
            source,
            stacks: [stack],
            durationMs: stack.durationMs,
            tickTimer: this.clock.addEvent({
                delay: def.tick.intervalMs,
                loop: true,
                callback: () => this.tick(slot),
            }),
        };
        if (def.stacking === "independent") this.setStackExpiry(slot, stack, stack.durationMs);
        else this.setSlotExpiry(slot, stack.durationMs);
        return slot;
    }

    private tick(slot: Slot): void {
        if (this.slots.get(slotKey(slot.def.kind, slot.source)) !== slot) return;
        if (!this.target.alive || this.target.health.getValue() <= 0) return;
        const damage = this.tickDamage(slot);
        if (!(damage > 0)) return;
        // Credited to whoever applied it, tagged with its kind (#701).
        const by: KillCredit = { killer: slot.source, tags: [slot.def.kind] };
        const source: DamageSource = { kind: "dot", id: slot.def.kind };
        this.target.hit({ power: damage, type: slot.def.tick.type, by, source });
        const event: DotTickEvent<TTarget> = {
            target: this.target,
            kind: slot.def.kind,
            source: slot.source,
            damage,
        };
        this.events.emit(ENEMY_DOT_TICK, event);
    }

    private tickDamage(slot: Slot): number {
        return slot.stacks.reduce((sum, stack) => sum + stack.damage, 0);
    }

    private stackRemaining(slot: Slot, stack: Stack): number {
        return Math.max(0, (stack.expiry ?? slot.expiry)?.getRemaining() ?? 0);
    }

    private setSlotExpiry(slot: Slot, delay: number): void {
        slot.expiry?.remove();
        const timer = this.clock.addEvent({
            delay,
            callback: () => {
                if (slot.expiry === timer) this.close(slot);
            },
        });
        slot.expiry = timer;
    }

    private setStackExpiry(slot: Slot, stack: Stack, delay: number): void {
        stack.expiry?.remove();
        const timer = this.clock.addEvent({
            delay,
            callback: () => {
                if (stack.expiry !== timer) return;
                slot.stacks = slot.stacks.filter((s) => s !== stack);
                if (!slot.stacks.length) this.close(slot);
            },
        });
        stack.expiry = timer;
    }

    private close(slot: Slot): void {
        slot.tickTimer.remove();
        slot.expiry?.remove();
        slot.stacks.forEach((stack) => stack.expiry?.remove());
        slot.stacks = [];
        const key = slotKey(slot.def.kind, slot.source);
        if (this.slots.get(key) === slot) this.slots.delete(key);
    }
}

export default EnemyDots;
