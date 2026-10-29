import type { Time } from "phaser";
import type { KillerKind, MarkSnapshot } from "./death";

export interface MarkRequest {
    kind: string;
    source: KillerKind;
    durationMs: number;
    /** Source-owned hit, including its damage calculation and credit. */
    pendingHit(): void;
}

interface MarkTarget {
    alive: boolean;
    active?: boolean;
    health: { getValue(): number };
}

interface Entry {
    snapshot: MarkSnapshot;
    hit(): void;
    timer: Time.TimerEvent;
    resolving: boolean;
}

let nextMarkId = 0;

/** Independent, pause-aware delayed hits. Resolution is guarded against reentry. */
export default class EnemyMarks {
    private entries = new Map<string, Entry>();

    constructor(
        private clock: Pick<Time.Clock, "addEvent">,
        private target: MarkTarget,
        private changed: () => void
    ) {}

    apply(request: MarkRequest): string | undefined {
        if (!this.live() || !Number.isFinite(request.durationMs) || request.durationMs < 0)
            return undefined;
        const id = `mark-${++nextMarkId}`;
        const timer = this.clock.addEvent({
            delay: request.durationMs,
            callback: () => this.resolve(id),
        });
        this.entries.set(id, {
            snapshot: { id, kind: request.kind, source: request.source },
            hit: request.pendingHit,
            timer,
            resolving: false,
        });
        this.changed();
        return id;
    }

    list(): MarkSnapshot[] {
        return [...this.entries.values()].map(({ snapshot }) => ({ ...snapshot }));
    }

    resolveAll(): void {
        // Marks added by a reaction belong to a later resolution, not this batch.
        for (const id of [...this.entries.keys()]) this.resolve(id);
    }

    remove(id: string): void {
        const entry = this.entries.get(id);
        if (!entry) return;
        entry.timer.remove(false);
        this.entries.delete(id);
        this.changed();
    }

    clear(): void {
        if (!this.entries.size) return;
        this.entries.forEach(({ timer }) => timer.remove(false));
        this.entries.clear();
        this.changed();
    }

    private live(): boolean {
        return (
            this.target.alive && this.target.active !== false && this.target.health.getValue() > 0
        );
    }

    private awaitingDeath(): boolean {
        // Health reaches zero in hit(); alive changes only in a later update().
        return (
            this.target.alive && this.target.active !== false && this.target.health.getValue() <= 0
        );
    }

    private resolve(id: string): void {
        const entry = this.entries.get(id);
        if (!entry || entry.resolving) return;
        if (!this.live()) {
            if (!this.awaitingDeath()) this.remove(id);
            return;
        }
        entry.resolving = true;
        entry.timer.remove(false);
        try {
            entry.hit();
        } finally {
            // A lethal hit is observed by Enemy.update on a later frame. Keep
            // every paid mark until death() snapshots and clears the tracker.
            if (!this.awaitingDeath()) {
                this.entries.delete(id);
                this.changed();
            }
        }
    }
}

/** Tag-level reaction; sources never name the spell that applied a mark. */
export function resolveMarks(target: { banes?: { resolveMarks(): void } }): void {
    target.banes?.resolveMarks();
}
