import { describe, it, expect } from "vitest";
import {
    ASCENSION_PATHS,
    altarHint,
    altarState,
    ascensionPreview,
    ascensionPreviews,
} from "./ascensionAltar";

describe("altarState (gating)", () => {
    it("is locked below level 50", () => {
        expect(altarState(1, null)).toBe("locked");
        expect(altarState(49, null)).toBe("locked");
    });

    it("opens at level 50 and above while not ascended", () => {
        expect(altarState(50, null)).toBe("open");
        expect(altarState(100, null)).toBe("open");
    });

    it("stays shut once ascended, at any level (the respec seam)", () => {
        const ascension = { class: "paladin", second: "Cleric" } as const;
        expect(altarState(50, ascension)).toBe("ascended");
        expect(altarState(10, ascension)).toBe("ascended");
    });
});

describe("altarHint", () => {
    it("tells a locked player the level they need", () => {
        expect(altarHint("locked", null)).toBe("Reach level 50");
    });

    it("names the altar when open and the ascended class once ascended", () => {
        expect(altarHint("open", null)).toBe("Altar of Ascension");
        expect(altarHint("ascended", { class: "death knight", second: "Occultist" })).toBe(
            "Death Knight"
        );
    });
});

describe("ascensionPreview (picker mapping)", () => {
    it("offers all 5 classes as the second, own class included", () => {
        expect(ASCENSION_PATHS).toHaveLength(5);
        expect(ascensionPreviews("Warrior").map((p) => p.second)).toEqual(ASCENSION_PATHS);
        expect(ASCENSION_PATHS).toContain("Warrior");
    });

    it("maps every Warrior path to its ascended name, portrait and schools gained", () => {
        const byPick = Object.fromEntries(
            ascensionPreviews("Warrior").map((p) => [
                p.second,
                { title: p.title, texture: p.texture, gained: p.gained },
            ])
        );
        expect(byPick).toEqual({
            Cleric: {
                title: "Paladin",
                texture: "paladin",
                gained: ["beam", "flare", "holy", "light", "smite"],
            },
            Mage: {
                title: "Enchanter",
                texture: "enchanter",
                gained: [
                    "beam",
                    "earth",
                    "flare",
                    "fortify",
                    "frost",
                    "lava",
                    "lightning",
                    "time",
                    "water",
                ],
            },
            Occultist: {
                title: "Death Knight",
                texture: "death-knight",
                gained: ["blood", "dark", "frost", "shadow", "time", "water"],
            },
            Ranger: {
                title: "Warden",
                texture: "warden",
                gained: ["beam", "earth", "fortify", "lava", "lightning"],
            },
            Warrior: {
                title: "Knight",
                texture: "knight",
                gained: ["beam", "flare", "lightning"],
            },
        });
    });

    it("lists every school the ascended class has, base schools included", () => {
        const priest = ascensionPreview("Cleric", "Cleric");
        expect(priest.title).toBe("Priest");
        expect(priest.schools).toEqual(["divine", "fire", "flare", "holy", "light"]);
        expect(priest.gained).toEqual(["divine", "flare", "holy"]);
    });

    it("is order-independent in name, so either base reaches the same class", () => {
        for (const base of ASCENSION_PATHS) {
            for (const second of ASCENSION_PATHS) {
                const preview = ascensionPreview(base, second);
                expect(preview.title).toBe(ascensionPreview(second, base).title);
                expect(preview.gained.every((s) => preview.schools.includes(s))).toBe(true);
            }
        }
    });
});
