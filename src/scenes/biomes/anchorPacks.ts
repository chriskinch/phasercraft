import type { Point } from "@helpers/spawnGeometry";

// POI anchor packs (#1096): a POI's `anchor` object on the map's `POI` layer
// spawns a fixed, themed pack around it just before the POI can come into view,
// so the player never sees them appear. Members despawn when left behind like
// any regular (the director runs that clock) but never count towards its live
// cap; a despawned member comes back the next time the POI is about to come
// into view. Killed members never come back for the rest of the run (one area
// entry: BiomeScene builds a fresh `AnchorPacks` each time). Pure logic over a
// host, like the spawn director, so it is tested without Phaser.

// The Tiled object name that marks an anchor.
export const ANCHOR_OBJECT = "anchor";
// How far, in map tiles, the POI reaches from its anchor when the anchor sets
// no `radius`: past half the diagonal of the largest POI (12x9 tiles).
export const DEFAULT_ANCHOR_RADIUS = 10;

export interface AnchorPack<Id extends string = string> {
    // The Tiled object id: unique per map.
    id: number;
    // The object's centre, in world px.
    centre: Point;
    // How far the POI (and its pack) reaches from the centre, in world px.
    radius: number;
    // Members cycle through these in order: `count` 4 of `a,b` is a, b, a, b.
    species: Id[];
    count: number;
    // The chance (0-1) that the pack's first member comes on as a miniboss.
    minibossBoost: number;
    // An extra member, rolled per run at `leaderChance` (0-1).
    leader?: Id;
    leaderChance: number;
}

export interface PackMember<Id extends string = string> {
    id: Id;
    miniboss: boolean;
    leader: boolean;
}

// The slice of a Tiled object this reads: Phaser keeps Tiled's own shape.
export interface TiledObjectLike {
    id?: number;
    name?: string;
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    properties?: unknown;
}

interface TiledProperty {
    name: string;
    value: unknown;
}

function propertyMap(properties: unknown): Map<string, unknown> {
    const map = new Map<string, unknown>();
    if (!Array.isArray(properties)) return map;
    for (const p of properties as Partial<TiledProperty>[]) {
        if (typeof p?.name === "string") map.set(p.name, p.value);
    }
    return map;
}

function chance(value: unknown): number {
    return typeof value === "number" && Number.isFinite(value)
        ? Math.min(Math.max(value, 0), 1)
        : 0;
}

/**
 * The map's anchors from its `POI` object layer. Tiled stores positions in
 * unscaled map px, so `scale` turns them into world px and `tileSize` (map px)
 * turns the radius in tiles into world px. `species` is a comma-separated
 * string (Tiled has no list type). An anchor with no known species or a
 * count under 1 is skipped with a warning, so a typo in Tiled cannot crash a
 * run; `biomeMaps.test.ts` catches it before it ships.
 */
export function readAnchors<Id extends string>(
    objects: readonly TiledObjectLike[],
    {
        scale,
        tileSize,
        isSpecies,
    }: { scale: number; tileSize: number; isSpecies: (id: string) => id is Id }
): AnchorPack<Id>[] {
    const anchors: AnchorPack<Id>[] = [];
    for (const object of objects) {
        if (object.name !== ANCHOR_OBJECT) continue;
        const props = propertyMap(object.properties);
        const species = String(props.get("species") ?? "")
            .split(",")
            .map((s) => s.trim())
            .filter((s) => s.length > 0);
        const known = species.filter(isSpecies);
        const count = props.get("count");
        const leader = props.get("leader");
        const unknown = [
            ...species.filter((s) => !isSpecies(s)),
            ...(typeof leader === "string" && leader && !isSpecies(leader) ? [leader] : []),
        ];
        if (unknown.length) console.warn(`anchor ${object.id}: unknown species ${unknown}`);
        if (known.length === 0 || typeof count !== "number" || count < 1) {
            console.warn(`anchor ${object.id}: needs species and a count of 1 or more`);
            continue;
        }
        const radius = props.get("radius");
        anchors.push({
            id: object.id ?? anchors.length,
            centre: {
                x: ((object.x ?? 0) + (object.width ?? 0) / 2) * scale,
                y: ((object.y ?? 0) + (object.height ?? 0) / 2) * scale,
            },
            radius:
                (typeof radius === "number" && radius > 0 ? radius : DEFAULT_ANCHOR_RADIUS) *
                tileSize *
                scale,
            species: known,
            count: Math.floor(count),
            minibossBoost: chance(props.get("minibossBoost")),
            ...(typeof leader === "string" && isSpecies(leader) ? { leader } : {}),
            leaderChance: chance(props.get("leaderChance")),
        });
    }
    return anchors;
}

/**
 * Who comes on when an anchor triggers: the leader first if its roll hits,
 * then `count` members cycling through `species`, the first a miniboss if the
 * boost roll hits. Each roll is skipped at 0%, so an anchor without a leader
 * or boost draws nothing from `random`.
 */
export function rollPack<Id extends string>(
    anchor: AnchorPack<Id>,
    random: () => number
): PackMember<Id>[] {
    const members: PackMember<Id>[] = [];
    if (anchor.leader && anchor.leaderChance > 0 && random() < anchor.leaderChance) {
        members.push({ id: anchor.leader, miniboss: false, leader: true });
    }
    const boosted = anchor.minibossBoost > 0 && random() < anchor.minibossBoost;
    for (let i = 0; i < anchor.count; i++) {
        const id = anchor.species[i % anchor.species.length]!; // species is non-empty.
        members.push({ id, miniboss: boosted && i === 0, leader: false });
    }
    return members;
}

export interface AnchorHost<E, Id extends string = string> {
    playerPosition(): Point;
    // How far the player can see, in world px: the director's spawn radius,
    // which is just off screen in every direction.
    sightRadius(): number;
    // Spawns what it can of the pack around the anchor; returns each member that
    // came on with its enemy. The host hands each to the spawn director (out of
    // the live cap), which calls `onDespawn` if it despawns.
    spawnPack(
        anchor: AnchorPack<Id>,
        members: PackMember<Id>[],
        onDespawn: (enemy: E) => void
    ): { enemy: E; member: PackMember<Id> }[];
    // Every member of a triggered pack has died.
    onCleared?(anchor: AnchorPack<Id>): void;
    random(): number;
}

interface AnchorState<E, Id extends string> {
    // Members waiting to spawn: the rolled pack, then any that despawned.
    waiting: PackMember<Id>[];
    live: Map<E, PackMember<Id>>;
    // Spawns once the player is within reach; set again once they leave it, so
    // a pack despawned nearby waits for the next approach rather than popping
    // back in.
    armed: boolean;
}

export default class AnchorPacks<E, Id extends string = string> {
    private readonly states = new Map<number, AnchorState<E, Id>>();
    private readonly cleared = new Set<number>();
    private stopped = false;

    constructor(
        private readonly anchors: readonly AnchorPack<Id>[],
        private readonly host: AnchorHost<E, Id>
    ) {}

    // The pack has been rolled (it first came within reach).
    isTriggered(id: number): boolean {
        return this.states.has(id);
    }

    isCleared(id: number): boolean {
        return this.cleared.has(id);
    }

    // Game over: nothing triggers from here on.
    stop(): void {
        this.stopped = true;
    }

    /**
     * The distance from the anchor at which its pack comes on: the player's
     * sight plus the POI's reach, so neither the POI nor any member is in view
     * when they spawn.
     */
    reach(anchor: AnchorPack<Id>): number {
        return this.host.sightRadius() + anchor.radius;
    }

    // Spawns the waiting members of each armed anchor the player is about to see.
    update(): void {
        if (this.stopped) return;
        const player = this.host.playerPosition();
        for (const anchor of this.anchors) {
            if (this.cleared.has(anchor.id)) continue;
            const { x, y } = anchor.centre;
            const near = Math.hypot(player.x - x, player.y - y) <= this.reach(anchor);
            let state = this.states.get(anchor.id);
            if (!near) {
                if (state) state.armed = true;
                continue;
            }
            if (!state) {
                state = {
                    waiting: rollPack(anchor, () => this.host.random()),
                    live: new Map(),
                    armed: true,
                };
                this.states.set(anchor.id, state);
            }
            if (!state.armed || state.waiting.length === 0) continue;
            state.armed = false;
            const members = state.waiting;
            state.waiting = [];
            const spawned = this.host.spawnPack(anchor, members, (enemy) =>
                this.onDespawn(anchor, enemy)
            );
            spawned.forEach(({ enemy, member }) => state.live.set(enemy, member));
            // Members with no room are dropped for the run.
            if (state.live.size === 0) this.clear(anchor);
        }
    }

    // A pack member died; the last one clears its anchor. Ignores other enemies.
    onEnemyDead(enemy: E): void {
        for (const anchor of this.anchors) {
            const state = this.states.get(anchor.id);
            if (!state?.live.delete(enemy)) continue;
            if (state.live.size === 0 && state.waiting.length === 0) this.clear(anchor);
            return;
        }
    }

    // The director despawned a member: it waits to come back on the next approach.
    private onDespawn(anchor: AnchorPack<Id>, enemy: E): void {
        const state = this.states.get(anchor.id);
        const member = state?.live.get(enemy);
        if (!state || !member) return;
        state.live.delete(enemy);
        state.waiting.push(member);
    }

    private clear(anchor: AnchorPack<Id>): void {
        this.cleared.add(anchor.id);
        this.host.onCleared?.(anchor);
    }
}
