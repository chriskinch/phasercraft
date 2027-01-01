import { BIOMES, biomeSpecies } from "@/scenes/biomes/biomes";
import { entrySpecies, isBestiaryId, isMiniboss, type Bestiary } from "@/lib/bestiary";
import { isMonsterPart, MONSTER_PART_SOURCES, type ComponentType } from "@/types/game";

// The town quest board (#1165, docs/specs/quest-board.md): a fixed ladder of
// 14 milestones that teach the game's systems and chapter goals. Three are on
// show at a time; each pays once, on the next visit to the board. Rewards are
// placeholders until playtest tuning. Pure functions over the saved `quests`
// slice; the goal line (#1160) reads nextMilestone and milestoneProgress.

export type MilestoneState = "open" | "done" | "paid";

export interface QuestState {
    /** Ladder number → state. Missing means open. */
    status: Partial<Record<number, "done" | "paid">>;
    /** Kills in the Forest (milestone 1). */
    forestKills: number;
    /** Forest POIs reached, by landmark name (milestones 4 and 6). */
    landmarks: string[];
    /** Forest monster parts picked up after Desert opened (milestone 11). */
    forestParts: number;
}

export type QuestReward =
    | { kind: "coins"; amount: number }
    | { kind: "gear"; slot: "body" | "weapon"; quality: "common" | "rare" | "epic" }
    | { kind: "sealedScroll"; count: number }
    | { kind: "special" }
    | { kind: "materials" }
    | { kind: "passive" }
    | { kind: "schematic" }
    | { kind: "soulPrism" };

export interface Milestone {
    n: number;
    name: string;
    reward: QuestReward;
    rewardText: string;
    /** For counted milestones: how many are needed, and how many so far. */
    target?: number;
    count?: (q: QuestState) => number;
}

export const FOREST_KILLS_NEEDED = 10;
export const FOREST_POIS_NEEDED = 3;
export const FOREST_PARTS_NEEDED = 10;
export const SPELL_LEVEL_NEEDED = 3;
export const STANDING_STONES = "standing-stones";

export const MILESTONES: readonly Milestone[] = [
    {
        n: 1,
        name: "Kill 10 enemies in the Forest",
        reward: { kind: "coins", amount: 50 },
        rewardText: "50 coins",
        target: FOREST_KILLS_NEEDED,
        count: (q) => q.forestKills,
    },
    {
        n: 2,
        name: "Equip an item from a drop",
        reward: { kind: "gear", slot: "body", quality: "common" },
        rewardText: "Common chest piece",
    },
    {
        n: 3,
        name: "Sell something to the Merchant",
        reward: { kind: "coins", amount: 100 },
        rewardText: "100 coins",
    },
    {
        n: 4,
        name: "Reach the Standing Stones",
        reward: { kind: "sealedScroll", count: 1 },
        rewardText: "Sealed scroll of your school",
    },
    {
        n: 5,
        name: "Unseal a scroll at the Arcanum",
        reward: { kind: "sealedScroll", count: 1 },
        rewardText: "Sealed scroll of your school",
    },
    {
        n: 6,
        name: "Find 3 Forest points of interest",
        reward: { kind: "special" },
        rewardText: "Random special item",
        target: FOREST_POIS_NEEDED,
        count: (q) => q.landmarks.length,
    },
    {
        n: 7,
        name: "Craft at the Blacksmith from a schematic",
        reward: { kind: "materials" },
        rewardText: "5 of each basic material",
    },
    { n: 8, name: "Kill a miniboss", reward: { kind: "passive" }, rewardText: "Passive" },
    {
        n: 9,
        name: "Attune a passive",
        reward: { kind: "coins", amount: 300 },
        rewardText: "300 coins",
    },
    {
        n: 10,
        name: "Defeat the Forest boss",
        reward: { kind: "gear", slot: "weapon", quality: "rare" },
        rewardText: "Rare weapon",
    },
    {
        n: 11,
        name: "Collect 10 Forest monster parts after opening Desert",
        reward: { kind: "schematic" },
        rewardText: "New schematic",
        target: FOREST_PARTS_NEEDED,
        count: (q) => q.forestParts,
    },
    {
        n: 12,
        name: "Defeat the Desert boss",
        reward: { kind: "gear", slot: "weapon", quality: "epic" },
        rewardText: "Epic weapon",
    },
    {
        n: 13,
        name: "Merge a spell to level 3",
        reward: { kind: "sealedScroll", count: 3 },
        rewardText: "Sealed scroll × 3",
    },
    {
        n: 14,
        name: "Defeat the Tundra boss",
        reward: { kind: "soulPrism" },
        rewardText: "Soul Prism",
    },
];

export const MILESTONE_COUNT = MILESTONES.length;
/** How many milestones the board shows at once. */
export const BOARD_SIZE = 3;

export const milestone = (n: number): Milestone | undefined => MILESTONES.find((m) => m.n === n);

export const freshQuests = (): QuestState => ({
    status: {},
    forestKills: 0,
    landmarks: [],
    forestParts: 0,
});

export const milestoneState = (q: QuestState, n: number): MilestoneState => q.status[n] ?? "open";

/** The board's rows: the first BOARD_SIZE unpaid milestones, in ladder order. */
export const shownMilestones = (q: QuestState): number[] =>
    MILESTONES.filter((m) => milestoneState(q, m.n) !== "paid")
        .slice(0, BOARD_SIZE)
        .map((m) => m.n);

/** The first unpaid milestone, or null once the ladder is complete. */
export const nextMilestone = (q: QuestState): number | null => shownMilestones(q)[0] ?? null;

/** "4/10" for a counted milestone that is still open; null otherwise. */
export function milestoneProgress(q: QuestState, n: number): string | null {
    const m = milestone(n);
    if (!m?.target || !m.count || milestoneState(q, n) !== "open") return null;
    return `${Math.min(m.count(q), m.target)}/${m.target}`;
}

/** Marks `n` done unless it is already done or paid. Mutates (immer). */
export function markDone(q: QuestState, n: number): void {
    if (!q.status[n]) q.status[n] = "done";
}

/**
 * A visit to the board: pays every shown milestone that is done, letting the
 * next one come up (and pay, if done) until the shown three are all open.
 * Mutates (immer); returns the milestones paid, in order.
 */
export function payDue(q: QuestState): number[] {
    const paid: number[] = [];
    for (;;) {
        const due = shownMilestones(q).find((n) => milestoneState(q, n) === "done");
        if (due === undefined) return paid;
        q.status[due] = "paid";
        paid.push(due);
    }
}

const FOREST_SPECIES = new Set<string>(biomeSpecies(BIOMES.forest));

/** A Forest monster part (milestone 11). */
export const isForestPart = (type: ComponentType): boolean =>
    isMonsterPart(type) && FOREST_SPECIES.has(MONSTER_PART_SOURCES[type].species);

/** Bestiary kills of Forest species, for saves from before the board. */
export function forestKillsIn(bestiary: Bestiary | undefined): number {
    return Object.entries(bestiary ?? {}).reduce(
        (sum, [id, entry]) =>
            isBestiaryId(id) && !isMiniboss(id) && FOREST_SPECIES.has(entrySpecies(id))
                ? sum + (entry?.kills ?? 0)
                : sum,
        0
    );
}

export const minibossKillsIn = (bestiary: Bestiary | undefined): number =>
    Object.entries(bestiary ?? {}).reduce(
        (sum, [id, entry]) => (isMiniboss(id) ? sum + (entry?.kills ?? 0) : sum),
        0
    );

/** What a save shows about the player, for milestones read from state. */
export interface SaveEvidence {
    bestiary?: Bestiary;
    equipped: boolean;
    learnedPassives: number;
    topSpellLevel: number;
    bossKills: Partial<Record<string, number>>;
}

// Milestones a save leaves no trace of (sell, Standing Stones, unseal, POIs,
// craft, parts run): on an old save they count done when a later one is met.
const UNTRACEABLE = [3, 4, 5, 6, 7, 11];

/**
 * The quest state an old save (no `quests` slice) starts with: what it shows
 * it has met is done, unpaid; an untraceable milestone is done if a later
 * milestone is met (Chris, 2026-12-24).
 */
export function questsFromSave(evidence: SaveEvidence): QuestState {
    const q = freshQuests();
    q.forestKills = forestKillsIn(evidence.bestiary);
    const met = new Set<number>();
    if (q.forestKills >= FOREST_KILLS_NEEDED) met.add(1);
    if (evidence.equipped) met.add(2);
    if (minibossKillsIn(evidence.bestiary) > 0) met.add(8);
    if (evidence.learnedPassives > 0) met.add(9);
    if ((evidence.bossKills.forest ?? 0) > 0) met.add(10);
    if ((evidence.bossKills.desert ?? 0) > 0) met.add(12);
    if (evidence.topSpellLevel >= SPELL_LEVEL_NEEDED) met.add(13);
    if ((evidence.bossKills.tundra ?? 0) > 0) met.add(14);
    const highest = Math.max(0, ...met);
    for (const n of UNTRACEABLE) if (n < highest) met.add(n);
    for (const n of met) q.status[n] = "done";
    return q;
}

/** Normalises a saved `quests` slice; bad fields fall back to fresh ones. */
export function migrateQuests(saved: unknown): QuestState | null {
    if (!saved || typeof saved !== "object") return null;
    const s = saved as Partial<QuestState>;
    const q = freshQuests();
    for (const m of MILESTONES) {
        const v = s.status?.[m.n];
        if (v === "done" || v === "paid") q.status[m.n] = v;
    }
    if (typeof s.forestKills === "number" && s.forestKills >= 0) q.forestKills = s.forestKills;
    if (Array.isArray(s.landmarks))
        q.landmarks = [...new Set(s.landmarks.filter((l) => typeof l === "string"))];
    if (typeof s.forestParts === "number" && s.forestParts >= 0) q.forestParts = s.forestParts;
    return q;
}
