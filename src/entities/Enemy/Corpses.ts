import { Math as PhaserMath, Scenes } from "phaser";
import type { Scene } from "phaser";
import type { DeathContext } from "./death";

/**
 * A dead enemy still in its decompose window (#701): spells can target it
 * and one consumer can claim it. `present` is false once it has decomposed,
 * been consumed, or the scene shut down.
 */
export interface Corpse {
    readonly x: number;
    readonly y: number;
    readonly context: DeathContext;
    readonly present: boolean;
}

/** Ends the corpse's fade and removes it from the world (no destroy callback). */
type Release = () => void;

/** Which corpses a caller accepts (e.g. "not a boss"). */
export type CorpseFilter = (corpse: Corpse) => boolean;

class CorpseEntry implements Corpse {
    public present = true;

    constructor(
        public readonly context: DeathContext,
        public readonly release: Release
    ) {}

    get x(): number {
        return this.context.x;
    }

    get y(): number {
        return this.context.y;
    }
}

const registries = new WeakMap<Scene, Corpses>();

/**
 * The scene's corpse registry (#701). An enemy's death registers its corpse
 * for the decompose window; the fade's end, the corpse's destroy, a consume
 * or the scene's SHUTDOWN removes it. Holds no timers or listeners of its
 * own beyond the SHUTDOWN subscription.
 */
export default class Corpses {
    private entries = new Set<CorpseEntry>();

    private constructor(private readonly scene: Scene) {
        scene.events.once(Scenes.Events.SHUTDOWN, this.cleanup, this);
    }

    /** The scene's registry, made on first use. */
    static for(scene: Scene): Corpses {
        let registry = registries.get(scene);
        if (!registry) {
            registry = new Corpses(scene);
            registries.set(scene, registry);
        }
        return registry;
    }

    /** The registry if one exists, without making it. */
    static peek(scene: Scene): Corpses | undefined {
        return registries.get(scene);
    }

    add(context: DeathContext, release: Release): Corpse {
        const entry = new CorpseEntry(context, release);
        this.entries.add(entry);
        return entry;
    }

    /** Drops a corpse without releasing it (it decomposed or was destroyed). Idempotent. */
    remove(corpse: Corpse): void {
        if (!(corpse instanceof CorpseEntry)) return;
        corpse.present = false;
        this.entries.delete(corpse);
    }

    has(corpse: Corpse): boolean {
        return corpse instanceof CorpseEntry && this.entries.has(corpse);
    }

    list(): readonly Corpse[] {
        return [...this.entries];
    }

    /** The corpse nearest `point` within `range` that `accept` allows, else null. */
    nearest(
        point: { x: number; y: number },
        range = Infinity,
        accept?: CorpseFilter
    ): Corpse | null {
        let best: Corpse | null = null;
        let bestDistance = Infinity;
        for (const corpse of this.entries) {
            const distance = PhaserMath.Distance.Between(point.x, point.y, corpse.x, corpse.y);
            if (distance > range || distance >= bestDistance) continue;
            if (accept && !accept(corpse)) continue;
            best = corpse;
            bestDistance = distance;
        }
        return best;
    }

    /**
     * Claims a corpse: removes it, ends its fade and removes it from the
     * world. Single-use: returns its death context the first time, null after
     * (or for a corpse that already decomposed).
     */
    consume(corpse: Corpse): DeathContext | null {
        if (!(corpse instanceof CorpseEntry) || !this.entries.has(corpse)) return null;
        this.remove(corpse);
        corpse.release();
        return corpse.context;
    }

    /** Idempotent: forgets every corpse (SHUTDOWN); the scene tears the rest down. */
    cleanup(): void {
        this.entries.forEach((entry) => (entry.present = false));
        this.entries.clear();
        this.scene.events.off(Scenes.Events.SHUTDOWN, this.cleanup, this);
        if (registries.get(this.scene) === this) registries.delete(this.scene);
    }
}
