// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
    ASCENSION_PATHS,
    altarHint,
    altarState,
    ascensionPreview,
    ascensionPreviews,
    RESPEC_COST,
    respecShortfall,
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

    it("is ascended once ascended, at any level (opens the respec picker)", () => {
        const ascension = { class: "paladin", second: "Cleric" } as const;
        expect(altarState(50, ascension)).toBe("ascended");
        expect(altarState(10, ascension)).toBe("ascended");
    });
});

describe("altarHint", () => {
    it("tells a locked player the level they need", () => {
        expect(altarHint("locked")).toBe("Reach level 50");
    });

    it("names the open altar and removes the label once ascended", () => {
        expect(altarHint("open")).toBe("Altar of Ascension");
        expect(altarHint("ascended")).toBe("");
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

describe("respecShortfall (respec cost, step 7b)", () => {
    it("costs 1000 coins and 1 Soul Prism", () => {
        expect(RESPEC_COST).toEqual({ coins: 1000, special: "soul-prism", specials: 1 });
    });

    it("is empty when both are covered", () => {
        expect(respecShortfall({ coins: 1000, specials: { "soul-prism": 1 } })).toEqual([]);
    });

    it("names what is missing", () => {
        expect(respecShortfall({ coins: 800, specials: {} })).toEqual([
            "200 more coins",
            "1 more Soul Prism",
        ]);
        expect(respecShortfall({ coins: 5000, specials: { "soul-prism": 0 } })).toEqual([
            "1 more Soul Prism",
        ]);
    });
});
