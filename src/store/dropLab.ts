// The goals epic's drop tool (#1163), `window.__progressionLab.drops`: drops a
// chosen kind of loot at the player's feet, as an enemy would, for acceptance
// specs and playtesting first-time hints. Phaser-free: the running BiomeScene
// registers the function that spawns the drop (src/scenes/biomes/dropLabDrops.ts).

export const DROP_KINDS = [
    "sealed-scroll",
    "schematic",
    "special",
    "monster-part",
    "epic-passive-scroll",
    "passive-scroll",
    "spell-scroll",
] as const;
export type DropKind = (typeof DROP_KINDS)[number];

/** Spawns one `kind` of drop by the player; resolves once it is picked up. */
export type Dropper = (kind: DropKind) => Promise<void>;

export interface DropsApi {
    /** True once a biome is running with the player in it. */
    ready(): boolean;
    collect(kind: DropKind): Promise<void>;
}

let dropper: Dropper | null = null;

/** Called by the biome on create; returns the matching unregister. */
export function registerDropper(next: Dropper): () => void {
    dropper = next;
    return () => {
        if (dropper === next) dropper = null;
    };
}

export const dropsApi: DropsApi = {
    ready: () => dropper !== null,
    collect: (kind) => {
        if (!DROP_KINDS.includes(kind)) return Promise.reject(new Error(`Unknown drop "${kind}"`));
        if (!dropper) return Promise.reject(new Error("No biome is running"));
        return dropper(kind);
    },
};
