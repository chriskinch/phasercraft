import { ASCENSION_LEVEL } from "@/config/classes";
import { BIOME_IDS, BIOMES, type BiomeId } from "@/scenes/biomes/biomes";
import { bossName, type BossKills } from "@/lib/biomeUnlocks";
import type { Point } from "@/lib/biomeBoss";
import {
    milestone,
    milestoneProgress,
    milestoneState,
    nextMilestone,
    type QuestState,
} from "@/lib/questBoard";

// The HUD goal line (#1160, docs/specs/goal-line.md): one line naming the
// player's top goal. Pure rules over the saved game; GoalLine.tsx shows them.

/** From this level until ascended, the altar leads every other goal. */
export const ALTAR_GOAL_LEVEL = 45;

/** The milestones met by killing a biome's boss. */
const BOSS_MILESTONES: Partial<Record<number, BiomeId>> = {
    10: "forest",
    12: "desert",
    14: "tundra",
};

const COMPASS_POINTS = [
    "east",
    "southeast",
    "south",
    "southwest",
    "west",
    "northwest",
    "north",
    "northeast",
] as const;
export type CompassPoint = (typeof COMPASS_POINTS)[number];

/** The 8-way compass point from `from` to `to`, in map coordinates (y down). */
export function compassPoint(from: Point, to: Point): CompassPoint {
    const eighths = Math.round(Math.atan2(to.y - from.y, to.x - from.x) / (Math.PI / 4));
    return COMPASS_POINTS[(eighths + 8) % 8]!;
}

/**
 * Where each boss's arena lies from its biome's entrance. Fixed here because
 * the line names it in town too, where no biome map is loaded; goalLine.test.ts
 * checks it against the shipped maps.
 */
export const BOSS_DIRECTION: Record<BiomeId, CompassPoint> = {
    forest: "southeast",
    desert: "southeast",
    tundra: "southeast",
};

export interface Goal {
    /** Which goal this is. A count going up changes `text`, not `id`. */
    id: string;
    text: string;
}

/** What the goal line reads from the game slice. */
export interface GoalProgress {
    level: { currentLevel: number };
    ascension: unknown;
    quests: QuestState;
    bossKills: BossKills;
}

const bossGoal = (biome: BiomeId): Goal => ({
    id: `boss-${biome}`,
    text: `Defeat the ${bossName(biome)}, far ${BOSS_DIRECTION[biome]} in the ${BIOMES[biome].name}`,
});

/** The player's top goal, or null when nothing is left to do. */
export function topGoal({ level, ascension, quests, bossKills }: GoalProgress): Goal | null {
    if (!ascension && level.currentLevel >= ALTAR_GOAL_LEVEL) {
        return level.currentLevel >= ASCENSION_LEVEL
            ? { id: "ascend", text: "Ascend at the altar" }
            : {
                  id: "reach-altar-level",
                  text: `Reach level ${ASCENSION_LEVEL}, then ascend at the altar`,
              };
    }

    const n = nextMilestone(quests);
    if (n !== null) {
        if (milestoneState(quests, n) === "done") {
            return { id: `claim-${n}`, text: "Claim your reward at the quest board" };
        }
        const biome = BOSS_MILESTONES[n];
        if (biome) return bossGoal(biome);
        const progress = milestoneProgress(quests, n);
        const name = milestone(n)!.name;
        return { id: `milestone-${n}`, text: progress ? `${name} (${progress})` : name };
    }

    const living = BIOME_IDS.find((biome) => !bossKills[biome]);
    return living ? bossGoal(living) : null;
}
