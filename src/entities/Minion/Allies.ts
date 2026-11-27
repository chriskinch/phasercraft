import { GameObjects, Math as PhaserMath } from "phaser";
import type { Physics, Scene } from "phaser";
import type { ArcadeCollisionObject } from "@/types/game";
import type { AugmentId } from "@/types/augments";
import { ENEMY_KILLED, type DeathContext } from "@entities/Enemy/death";
import Minion, { type MinionDefinition } from "./Minion";
import { applyKillAugments, applySummonAugments } from "./minionAugments";

// Every minion keeps map/minion/current-target collisions and passes through
// other combatants (the player, non-target enemies) so it never gets stuck.
function collidesWithCombatants(
    first: ArcadeCollisionObject,
    second: ArcadeCollisionObject
): boolean {
    // Group-vs-sprite routing can put the combatant before the minion.
    const minion = first instanceof Minion ? first : second instanceof Minion ? second : null;
    if (!minion) return true;
    const combatant = minion === first ? second : first;
    return !!minion.target?.alive && minion.target === combatant;
}

const NO_MINIONS: Minion[] = [];

// What a summon asks for: the minion plus its source's cap.
export interface MinionSummon extends MinionDefinition {
    // Max live minions from this source; summoning at the cap replaces the oldest.
    cap: number;
}

export interface AlliesOptions {
    scene: Scene;
    // The player's collision body (Player.hero, as enemies collide with).
    player: () => GameObjects.GameObject;
    // The live enemy group minions bump against.
    enemies: () => GameObjects.Group;
    // Map layers minions are stopped by, like the player and enemies.
    obstacles?: () => GameObjects.GameObject[];
    // The player's active augments (playerAugments), read live on each summon
    // and kill for the minion augment hook (minionAugments.ts). None if unset.
    augments?: () => readonly AugmentId[];
}

const NO_AUGMENTS = (): readonly AugmentId[] => [];

/**
 * The scene's allied group (#731): every live player minion, summoned through
 * `summon()` (per-source cap, replace-oldest) and queryable by tag. Inert until
 * the first summon: the group, its colliders (minion vs player, minions,
 * enemies, map) and the kill listener are only created then. Summons and kills
 * run the minion augment hook (minionAugments.ts). The scene calls `cleanup()`
 * on SHUTDOWN; nothing else ends an unlimited minion but death or replacement.
 */
class Allies {
    public group: GameObjects.Group | null = null;
    private scene: Scene;
    private options: AlliesOptions;
    private colliders: Physics.Arcade.Collider[] = [];
    // Live minions by summon source, oldest first.
    private by_source = new Map<string, Minion[]>();
    private spawned = 0;
    private halted = false;
    private augments: () => readonly AugmentId[];
    private listening = false;

    constructor(options: AlliesOptions) {
        this.scene = options.scene;
        this.options = options;
        this.augments = options.augments ?? NO_AUGMENTS;
    }

    /**
     * Spawns a minion of `summon.source` at `at`. At the source's cap the
     * oldest of its minions is replaced first (it perishes: death animation). Null once halted (game over,
     * scene ending) or with a cap below 1.
     */
    summon(summon: MinionSummon, at: { x: number; y: number }): Minion | null {
        if (this.halted || summon.cap < 1) return null;
        const group = this.ensureGroup();

        const live = this.live(summon.source);
        while (live.length >= summon.cap) live.shift()?.dismiss();

        const { cap: _cap, ...definition } = applySummonAugments(summon, this.augments);
        const minion = new Minion({
            ...definition,
            scene: this.scene,
            x: at.x,
            y: at.y,
            slot: this.freeSlot(),
        });
        minion.order = this.spawned++;
        group.add(minion);
        this.track(minion);
        return minion;
    }

    /** Live minions, oldest first; with `tag`, only those carrying it. */
    query(tag?: string): Minion[] {
        const all = [...this.by_source.values()]
            .flat()
            .filter((minion) => minion.alive)
            .sort((a, b) => a.order - b.order);
        return tag === undefined ? all : all.filter((minion) => minion.hasTag(tag));
    }

    /** Live minions from `source`, oldest first. */
    live(source: string): Minion[] {
        return (this.by_source.get(source) ?? []).filter((minion) => minion.alive);
    }

    count(): number {
        let total = 0;
        for (const list of this.by_source.values()) {
            for (const minion of list) if (minion.alive) total++;
        }
        return total;
    }

    /**
     * The nearest live minion within `radius` of `from`, and its distance.
     * Null with none: the enemy-side "sees a minion" check (Enemy.updateFoe).
     */
    nearest(
        from: { x: number; y: number },
        radius: number
    ): { minion: Minion; distance: number } | null {
        let nearest: Minion | null = null;
        let best = radius;
        for (const list of this.by_source.values()) {
            for (const minion of list) {
                if (!minion.alive) continue;
                const distance = PhaserMath.Distance.BetweenPoints(from, minion);
                if (distance <= best && (!nearest || distance < best)) {
                    nearest = minion;
                    best = distance;
                }
            }
        }
        return nearest ? { minion: nearest, distance: best } : null;
    }

    /**
     * Live minions within `radius` of `from`, oldest first: what enemy area
     * effects (aura, death blast) hit. Empty, and allocation-free, with none.
     */
    within(from: { x: number; y: number }, radius: number): Minion[] {
        if (this.by_source.size === 0) return NO_MINIONS;
        return this.query().filter(
            (minion) => PhaserMath.Distance.BetweenPoints(from, minion) <= radius
        );
    }

    /** Stops minions acting and summoning (game over). */
    halt(): void {
        this.halted = true;
        if (this.group) this.group.runChildUpdate = false;
    }

    /**
     * Releases the colliders and every minion's timers. Idempotent; called
     * from the scene's shutdown(). The display/update lists destroy the
     * minions and the group themselves on SHUTDOWN.
     */
    cleanup(): void {
        this.halted = true;
        if (this.listening) this.scene.events.off(ENEMY_KILLED, this.onEnemyKilled, this);
        this.listening = false;
        this.colliders.forEach((collider) => {
            // destroy() nulls the collider's world, so each runs once.
            if (collider.world) collider.destroy();
        });
        this.colliders = [];
        this.by_source.forEach((list) => list.forEach((minion) => minion.cleanup()));
        this.by_source.clear();
        this.group = null;
    }

    // A kill by the player or a minion: kill augments of each live minion's
    // source school (e.g. Grave Pact extends raised minions' lifespans).
    onEnemyKilled(context: DeathContext): void {
        applyKillAugments(context, this.query(), this.augments);
    }

    // The lowest formation slot no live minion holds, so a replacement takes
    // the slot of the one it replaced instead of doubling up on another.
    private freeSlot(): number {
        const taken = new Set(this.query().map((minion) => minion.slot));
        let slot = 0;
        while (taken.has(slot)) slot++;
        return slot;
    }

    private track(minion: Minion): void {
        const list = this.by_source.get(minion.source) ?? [];
        list.push(minion);
        this.by_source.set(minion.source, list);
        // Both on the minion's own emitter, so they go with its destroy().
        minion.once("minion:dead", () => this.group?.remove(minion));
        minion.once(GameObjects.Events.DESTROY, () => this.untrack(minion));
    }

    private untrack(minion: Minion): void {
        const list = this.by_source.get(minion.source);
        if (!list) return;
        const index = list.indexOf(minion);
        if (index >= 0) list.splice(index, 1);
        if (list.length === 0) this.by_source.delete(minion.source);
    }

    // The group and its colliders, created on the first summon so a scene with
    // no minions runs exactly as before. Registered as groups, so they cover
    // minions added later.
    private ensureGroup(): GameObjects.Group {
        if (this.group) return this.group;
        const group = this.scene.add.group({ runChildUpdate: true });
        const physics = this.scene.physics.add;
        this.colliders = [
            physics.collider(group, group),
            physics.collider(group, this.options.player(), undefined, collidesWithCombatants),
            physics.collider(group, this.options.enemies(), undefined, collidesWithCombatants),
            ...(this.options.obstacles?.() ?? []).map((layer) => physics.collider(group, layer)),
        ];
        // Listened for from the first summon, like the colliders.
        this.scene.events.on(ENEMY_KILLED, this.onEnemyKilled, this);
        this.listening = true;
        this.group = group;
        return group;
    }
}

export default Allies;
