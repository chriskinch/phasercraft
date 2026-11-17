// @vitest-environment node
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
    COMPONENT_DEFS,
    COMPONENT_TYPES,
    MERCHANT_PART_TYPES,
    MONSTER_PART_SOURCES,
    MONSTER_PART_TYPES,
    isMonsterPart,
} from "./game";

const ROOT = path.resolve(__dirname, "../..");

interface AtlasJson {
    frames: { filename: string; frame: { x: number; y: number; w: number; h: number } }[];
}
const atlas = JSON.parse(
    readFileSync(path.join(ROOT, "public/graphics/atlas/monster-parts.json"), "utf8")
) as AtlasJson;

describe("monster parts catalog (#630)", () => {
    it("has 15 parts, one per Phase 17 species", () => {
        expect(MONSTER_PART_TYPES).toHaveLength(15);
        const species = MONSTER_PART_TYPES.map((t) => MONSTER_PART_SOURCES[t].species);
        expect(new Set(species).size).toBe(15);
        expect(species).toEqual(
            expect.arrayContaining([
                "fungant",
                "gnome",
                "boar",
                "fairy",
                "fungiant",
                "bandit",
                "orc",
                "bog-horror",
                "devil",
                "dinosaur",
                "frost-ninja",
                "gel-slime",
                "troll",
                "hexer",
                "bonecaller",
            ])
        );
    });

    it("gives every part a complete component def keyed by its own icon", () => {
        for (const type of MONSTER_PART_TYPES) {
            const def = COMPONENT_DEFS[type];
            expect(COMPONENT_TYPES).toContain(type);
            expect(def.icon).toBe(type);
            expect(def.name.length).toBeGreaterThan(0);
            expect(def.lore.length).toBeGreaterThan(0);
            expect(def.description.length).toBeGreaterThan(0);
            expect(def.stackMax).toBeGreaterThan(0);
            expect(def.sellValue).toBeGreaterThan(0);
            expect(Number.isInteger(def.stackMax)).toBe(true);
            expect(Number.isInteger(def.sellValue)).toBe(true);
            const { tier } = MONSTER_PART_SOURCES[type];
            expect(tier).toBeGreaterThanOrEqual(1);
            expect(tier).toBeLessThanOrEqual(6);
        }
    });

    it("prices rarer parts higher and stacks them smaller", () => {
        const byTier = [...MONSTER_PART_TYPES].sort(
            (a, b) => MONSTER_PART_SOURCES[a].tier - MONSTER_PART_SOURCES[b].tier
        );
        for (let i = 1; i < byTier.length; i++) {
            const prev = COMPONENT_DEFS[byTier[i - 1]!];
            const cur = COMPONENT_DEFS[byTier[i]!];
            expect(cur.sellValue).toBeGreaterThanOrEqual(prev.sellValue);
            expect(cur.stackMax).toBeLessThanOrEqual(prev.stackMax);
        }
    });

    it("gives every part a monster-parts atlas frame and a loot icon image", () => {
        for (const type of MONSTER_PART_TYPES) {
            const entry = atlas.frames.find((f) => f.filename === type);
            expect(entry, `atlas frame "${type}"`).toBeDefined();
            expect(entry!.frame).toMatchObject({ w: 16, h: 16 });
            expect(
                existsSync(path.join(ROOT, `public/graphics/images/loot/crafting/${type}.png`))
            ).toBe(true);
        }
    });

    it("keeps every atlas frame name unique and every cell distinct", () => {
        const names = atlas.frames.map((f) => f.filename);
        expect(new Set(names).size).toBe(names.length);
        const cells = atlas.frames.map((f) => `${f.frame.x},${f.frame.y}`);
        expect(new Set(cells).size).toBe(cells.length);
    });

    it("keeps monster parts out of the Merchant's buy list", () => {
        expect(MERCHANT_PART_TYPES).toEqual(["scrap", "cloth", "ichor", "bone"]);
        for (const type of MONSTER_PART_TYPES) {
            expect(isMonsterPart(type)).toBe(true);
            expect(MERCHANT_PART_TYPES).not.toContain(type);
        }
        for (const type of MERCHANT_PART_TYPES) expect(isMonsterPart(type)).toBe(false);
    });
});
