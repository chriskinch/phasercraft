import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BIOME_IDS, type BiomeId } from "@/scenes/biomes/biomes";
import { BOSS_ARENA_POI } from "@/lib/biomeBoss";
import { freshQuests, MILESTONES, type QuestState } from "@/lib/questBoard";
import { BOSS_DIRECTION, compassPoint, topGoal, type GoalProgress } from "./goalLine";

const paidUpTo = (last: number): QuestState => ({
    ...freshQuests(),
    status: Object.fromEntries(MILESTONES.filter((m) => m.n <= last).map((m) => [m.n, "paid"])),
});

const text = (progress: Partial<GoalProgress> = {}) =>
    topGoal({
        level: { currentLevel: 1 },
        ascension: null,
        quests: freshQuests(),
        bossKills: {},
        ...progress,
    })?.text ?? null;

describe("topGoal", () => {
    it("names the first unpaid milestone, with its count", () => {
        expect(text()).toBe("Kill 10 enemies in the Forest (0/10)");
        expect(text({ quests: paidUpTo(1) })).toBe("Equip an item from a drop");
    });

    it("says to claim a milestone that is done but unpaid", () => {
        const quests = { ...freshQuests(), status: { 1: "done" as const } };
        expect(text({ quests })).toBe("Claim your reward at the quest board");
    });

    it.each([
        [9, "Defeat the Thornmane, far southeast in the Forest"],
        [11, "Defeat the Dune Wyrm, far southeast in the Desert"],
        [13, "Defeat the Winter King, far southeast in the Tundra"],
    ])("after milestone %i, names the boss and where it is", (last, expected) => {
        expect(text({ quests: paidUpTo(last) })).toBe(expected);
    });

    it("leads with the altar from level 45 until ascended", () => {
        const at = (currentLevel: number, ascension: unknown = null) =>
            text({ level: { currentLevel }, ascension });
        expect(at(44)).toMatch(/^Kill 10/);
        expect(at(45)).toBe("Reach level 50, then ascend at the altar");
        expect(at(49)).toBe("Reach level 50, then ascend at the altar");
        expect(at(50)).toBe("Ascend at the altar");
        expect(at(50, { class: "knight" })).toMatch(/^Kill 10/);
    });

    it("names the next living boss once the ladder is paid, then nothing", () => {
        const quests = paidUpTo(14);
        expect(text({ quests, bossKills: { forest: 1 } })).toMatch(/Dune Wyrm/);
        expect(text({ quests, bossKills: { forest: 1, desert: 1, tundra: 1 } })).toBeNull();
    });

    it("keeps the same id while a count goes up", () => {
        const goal = (forestKills: number) =>
            topGoal({
                level: { currentLevel: 1 },
                ascension: null,
                quests: { ...freshQuests(), forestKills },
                bossKills: {},
            });
        expect(goal(4)!.text).not.toBe(goal(3)!.text);
        expect(goal(4)!.id).toBe(goal(3)!.id);
    });
});

describe("compass", () => {
    it.each([
        [10, 0, "east"],
        [10, 10, "southeast"],
        [0, 10, "south"],
        [-10, 10, "southwest"],
        [-10, 0, "west"],
        [-10, -10, "northwest"],
        [0, -10, "north"],
        [10, -10, "northeast"],
    ])("points (%i, %i) %s", (x, y, point) => {
        expect(compassPoint({ x: 0, y: 0 }, { x, y })).toBe(point);
    });

    // The maps are generated: a moved arena must move the wording with it.
    it.each(BIOME_IDS)("matches the %s map", (biome: BiomeId) => {
        interface Zone {
            name: string;
            x: number;
            y: number;
            width: number;
            height: number;
        }
        const map = JSON.parse(
            readFileSync(`public/graphics/tilesets/biomes/${biome}-map.tmj`, "utf8")
        ) as { layers: { objects?: Zone[] }[] };
        const centre = (name: string) => {
            const zone = map.layers.flatMap((l) => l.objects ?? []).find((o) => o.name === name)!;
            return { x: zone.x + zone.width / 2, y: zone.y + zone.height / 2 };
        };
        expect(BOSS_DIRECTION[biome]).toBe(
            compassPoint(centre("player-start"), centre(BOSS_ARENA_POI))
        );
    });
});
