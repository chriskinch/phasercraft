// Death haul (#1164): what a trip has gained, and the satchel a death drops.
//
// A trip starts when the player leaves town for a biome. Its departure
// snapshot records what they owned then. On death, everything owned above the
// snapshot (coins, unequipped gear, parts, specials, scrolls, schematics) goes
// into a satchel at the death spot; equipped gear, XP and levels are kept.
// Returning to town banks the haul. Pure helpers: the reducer applies them.
import { COMPONENT_DEFS } from "@/types/game";
import type {
    ComponentStack,
    ComponentType,
    LootItem,
    PassiveType,
    SpellLevel,
} from "@/types/game";
import type { SpellType } from "@entities/Spells/AssignSpell";
import type { SchoolType } from "@/config/classes";
import { BIOMES, type BiomeId } from "@/scenes/biomes/biomes";

type Counts<K extends PropertyKey> = Partial<Record<K, number>>;
type ScrollCounts = Partial<Record<SpellType, Partial<Record<SpellLevel, number>>>>;

/** What the player owned when the trip left town. Persisted. */
export interface TripSnapshot {
    coins: number;
    /** Ids of every gear piece owned, bagged or equipped. */
    gear: string[];
    components: Counts<ComponentType>;
    specials: Record<string, number>;
    schematics: Record<string, number>;
    scrolls: ScrollCounts;
    passiveScrolls: Counts<PassiveType>;
    sealedScrolls: Counts<SchoolType>;
}

/** A trip's gains: what a death drops and a satchel holds. */
export interface HaulContents {
    coins: number;
    gear: LootItem[];
    components: Counts<ComponentType>;
    specials: Record<string, number>;
    schematics: Record<string, number>;
    scrolls: ScrollCounts;
    passiveScrolls: Counts<PassiveType>;
    sealedScrolls: Counts<SchoolType>;
}

/** The satchel waiting where the player fell. Persisted as `haul`. */
export interface Satchel extends HaulContents {
    biome: BiomeId;
    x: number;
    y: number;
}

/** The parts of the game state a haul reads and changes. */
export interface Belongings {
    coins: number;
    inventory: LootItem[];
    equipment: Record<string, LootItem | null | undefined>;
    components: ComponentStack[];
    specials: Record<string, number>;
    schematics: Record<string, number>;
    scrolls: ScrollCounts;
    passiveScrolls: Counts<PassiveType>;
    sealedScrolls: Counts<SchoolType>;
}

function componentCounts(stacks: ComponentStack[]): Counts<ComponentType> {
    const counts: Counts<ComponentType> = {};
    for (const s of stacks) counts[s.type] = (counts[s.type] ?? 0) + s.quantity;
    return counts;
}

const copyScrolls = (scrolls: ScrollCounts): ScrollCounts =>
    Object.fromEntries(Object.entries(scrolls).map(([k, v]) => [k, { ...v }])) as ScrollCounts;

/** What the player owns right now, as a departure snapshot. */
export function takeSnapshot(b: Belongings): TripSnapshot {
    // Partial states (old saves, tests) may lack any of these.
    const equipped = Object.values(b.equipment ?? {}).filter((l): l is LootItem => !!l);
    return {
        coins: b.coins ?? 0,
        gear: [...(b.inventory ?? []), ...equipped].map((l) => l.id),
        components: componentCounts(b.components ?? []),
        specials: { ...b.specials },
        schematics: { ...b.schematics },
        scrolls: copyScrolls(b.scrolls ?? {}),
        passiveScrolls: { ...b.passiveScrolls },
        sealedScrolls: { ...b.sealedScrolls },
    };
}

function gainedCounts<K extends PropertyKey>(now: Counts<K>, then: Counts<K>): Counts<K> {
    const out: Counts<K> = {};
    for (const [k, n] of Object.entries(now) as [K, number][]) {
        const d = n - (then[k] ?? 0);
        if (d > 0) out[k] = d;
    }
    return out;
}

/** Everything owned above the snapshot, except equipped gear. */
export function tripGains(b: Belongings, snap: TripSnapshot): HaulContents {
    const scrolls: ScrollCounts = {};
    for (const [spell, levels] of Object.entries(b.scrolls ?? {}) as [
        SpellType,
        Counts<SpellLevel>,
    ][]) {
        const gained = gainedCounts(levels ?? {}, snap.scrolls[spell] ?? {});
        if (Object.keys(gained).length) scrolls[spell] = gained;
    }
    const held = new Set(snap.gear);
    return {
        coins: Math.max(0, (b.coins ?? 0) - snap.coins),
        gear: (b.inventory ?? []).filter((l) => !held.has(l.id)),
        components: gainedCounts(componentCounts(b.components ?? []), snap.components),
        specials: gainedCounts(b.specials ?? {}, snap.specials) as Record<string, number>,
        schematics: gainedCounts(b.schematics ?? {}, snap.schematics) as Record<string, number>,
        scrolls,
        passiveScrolls: gainedCounts(b.passiveScrolls ?? {}, snap.passiveScrolls),
        sealedScrolls: gainedCounts(b.sealedScrolls ?? {}, snap.sealedScrolls),
    };
}

const sum = (counts: Record<string, number | undefined>): number =>
    Object.values(counts).reduce<number>((t, n) => t + (n ?? 0), 0);

/** Gear pieces plus every other unit, as the picker counts them. */
export function haulItemCount(c: HaulContents): number {
    const scrolls = Object.values(c.scrolls).reduce((t, lv) => t + sum(lv ?? {}), 0);
    return (
        c.gear.length +
        sum(c.components) +
        sum(c.specials) +
        sum(c.schematics) +
        scrolls +
        sum(c.passiveScrolls) +
        sum(c.sealedScrolls)
    );
}

export const isEmptyHaul = (c: HaulContents): boolean => c.coins === 0 && haulItemCount(c) === 0;

/** "340 coins, 12 items". */
export function haulSummary(c: HaulContents): string {
    const items = haulItemCount(c);
    return `${c.coins} coin${c.coins === 1 ? "" : "s"}, ${items} item${items === 1 ? "" : "s"}`;
}

/** The game-over line for a satchel just dropped: "Haul left in the Forest: …". */
export function haulLeftLine(haul: Satchel | null): string | null {
    return haul ? `Haul left in the ${BIOMES[haul.biome].name}: ${haulSummary(haul)}` : null;
}

/** The biome picker's line: "Haul in the Forest: …". */
export function haulWaitingLine(haul: Satchel): string {
    return `Haul in the ${BIOMES[haul.biome].name}: ${haulSummary(haul)}`;
}

function takeCounts<K extends PropertyKey>(from: Counts<K>, take: Counts<K>): void {
    for (const [k, n] of Object.entries(take) as [K, number][]) {
        const left = (from[k] ?? 0) - n;
        if (left > 0) from[k] = left;
        else delete from[k];
    }
}

function giveCounts<K extends PropertyKey>(to: Counts<K>, give: Counts<K>): void {
    for (const [k, n] of Object.entries(give) as [K, number][]) to[k] = (to[k] ?? 0) + n;
}

function takeComponents(stacks: ComponentStack[], type: ComponentType, count: number): void {
    let left = count;
    // Partial stacks first, so the bag compacts.
    const ordered = stacks.filter((s) => s.type === type).sort((a, b) => a.quantity - b.quantity);
    for (const s of ordered) {
        if (left <= 0) break;
        const n = Math.min(s.quantity, left);
        s.quantity -= n;
        left -= n;
    }
    for (let i = stacks.length - 1; i >= 0; i--) if (stacks[i]!.quantity <= 0) stacks.splice(i, 1);
}

function giveComponents(stacks: ComponentStack[], type: ComponentType, count: number): void {
    const def = COMPONENT_DEFS[type];
    if (!def) return;
    let left = count;
    while (left > 0) {
        const stack = stacks.find((s) => s.type === type && s.quantity < def.stackMax);
        if (stack) {
            const n = Math.min(def.stackMax - stack.quantity, left);
            stack.quantity += n;
            left -= n;
        } else {
            const n = Math.min(def.stackMax, left);
            stacks.push({ id: Math.random().toString(), type, quantity: n });
            left -= n;
        }
    }
}

/** Removes a haul from the player (mutates; for an Immer draft). */
export function removeHaul(b: Belongings, c: HaulContents): void {
    b.coins = Math.max(0, b.coins - c.coins);
    const gone = new Set(c.gear.map((l) => l.id));
    for (let i = b.inventory.length - 1; i >= 0; i--) {
        if (gone.has(b.inventory[i]!.id)) b.inventory.splice(i, 1);
    }
    for (const [t, n] of Object.entries(c.components) as [ComponentType, number][]) {
        takeComponents(b.components, t, n);
    }
    takeCounts(b.specials, c.specials);
    takeCounts(b.schematics, c.schematics);
    for (const [spell, levels] of Object.entries(c.scrolls) as [SpellType, Counts<SpellLevel>][]) {
        const held = b.scrolls[spell];
        if (!held) continue;
        takeCounts(held, levels ?? {});
        if (!Object.keys(held).length) delete b.scrolls[spell];
    }
    takeCounts(b.passiveScrolls, c.passiveScrolls);
    takeCounts(b.sealedScrolls, c.sealedScrolls);
}

/** Gives a haul back to the player (mutates; for an Immer draft). */
export function addHaul(b: Belongings, c: HaulContents): void {
    b.coins += c.coins;
    b.inventory.push(...c.gear);
    for (const [t, n] of Object.entries(c.components) as [ComponentType, number][]) {
        giveComponents(b.components, t, n);
    }
    giveCounts(b.specials, c.specials);
    giveCounts(b.schematics, c.schematics);
    for (const [spell, levels] of Object.entries(c.scrolls) as [SpellType, Counts<SpellLevel>][]) {
        giveCounts((b.scrolls[spell] ??= {}), levels ?? {});
    }
    giveCounts(b.passiveScrolls, c.passiveScrolls);
    giveCounts(b.sealedScrolls, c.sealedScrolls);
}

/** An empty haul. */
export const emptyHaul = (): HaulContents => ({
    coins: 0,
    gear: [],
    components: {},
    specials: {},
    schematics: {},
    scrolls: {},
    passiveScrolls: {},
    sealedScrolls: {},
});

const isRecord = (v: unknown): v is Record<string, unknown> =>
    !!v && typeof v === "object" && !Array.isArray(v);

/** A saved satchel, or null if missing or malformed. */
export function migrateHaul(
    saved: unknown,
    isBiome: (id: unknown) => id is BiomeId
): Satchel | null {
    if (!isRecord(saved) || !isBiome(saved.biome)) return null;
    if (typeof saved.x !== "number" || typeof saved.y !== "number") return null;
    const base = emptyHaul();
    const c = { ...base, ...saved } as Satchel;
    if (typeof c.coins !== "number" || !Array.isArray(c.gear)) return null;
    for (const k of [
        "components",
        "specials",
        "schematics",
        "scrolls",
        "passiveScrolls",
        "sealedScrolls",
    ] as const) {
        if (!isRecord(c[k])) (c as unknown as Record<string, unknown>)[k] = {};
    }
    return c;
}

/** A saved trip snapshot, or null if missing or malformed. */
export function migrateTrip(saved: unknown): TripSnapshot | null {
    if (!isRecord(saved) || typeof saved.coins !== "number" || !Array.isArray(saved.gear)) {
        return null;
    }
    return {
        coins: saved.coins,
        gear: saved.gear.filter((g): g is string => typeof g === "string"),
        components: isRecord(saved.components)
            ? (saved.components as TripSnapshot["components"])
            : {},
        specials: isRecord(saved.specials) ? (saved.specials as Record<string, number>) : {},
        schematics: isRecord(saved.schematics) ? (saved.schematics as Record<string, number>) : {},
        scrolls: isRecord(saved.scrolls) ? (saved.scrolls as ScrollCounts) : {},
        passiveScrolls: isRecord(saved.passiveScrolls)
            ? (saved.passiveScrolls as TripSnapshot["passiveScrolls"])
            : {},
        sealedScrolls: isRecord(saved.sealedScrolls)
            ? (saved.sealedScrolls as TripSnapshot["sealedScrolls"])
            : {},
    };
}
