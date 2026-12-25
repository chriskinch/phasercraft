import { describe, it, expect } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import { BIOME_IDS, BIOMES } from "@/scenes/biomes/biomes";
import BiomeSelect from "@components/BiomeSelect";

// Template tests for the temporary destination picker. Verify picking a biome
// records the right travel request and closes the overlay — the actual scene
// transition is TownScene's job (see BiomeScene.test.ts / TownScene coverage),
// not this component's.

describe("BiomeSelect template", () => {
    it("lists every biome by name", () => {
        renderWithProviders(<BiomeSelect />);

        BIOME_IDS.forEach((id) => {
            expect(screen.getByText(BIOMES[id].name)).toBeInTheDocument();
        });
    });

    it("dispatches requestTravel for the clicked biome and closes the overlay", () => {
        const { store } = renderWithProviders(<BiomeSelect />, {
            preloadedGame: {
                showUi: true,
                menu: "biomeSelect",
                unlockedBiomes: ["forest", "desert", "tundra"],
            },
        });

        const desertItem = screen.getByText(BIOMES.desert.name).closest("li");
        expect(desertItem).not.toBeNull();
        fireEvent.click((desertItem as HTMLLIElement).querySelector("button") as HTMLButtonElement);

        expect(store.getState().game.travelRequest).toBe("desert");
        expect(store.getState().game.showUi).toBe(false);
    });

    it("shows a locked biome as locked, with how to open it and no Travel (#1155)", () => {
        renderWithProviders(<BiomeSelect />, {
            preloadedGame: { unlockedBiomes: ["forest"] },
        });

        const item = (id: "forest" | "desert" | "tundra") =>
            screen.getByText(BIOMES[id].name).closest("li") as HTMLLIElement;
        expect(item("forest").querySelector("button")).not.toBeNull();
        for (const [id, hint] of [
            ["desert", "Defeat the Thornmane in the Forest"],
            ["tundra", "Defeat the Dune Wyrm in the Desert"],
        ] as const) {
            expect(item(id).querySelector("button")).toBeNull();
            expect(item(id).textContent).toContain("Locked");
            expect(item(id).textContent).toContain(hint);
        }
    });

    it("ticks each biome whose boss has died, and no other (#1162)", () => {
        renderWithProviders(<BiomeSelect />, {
            preloadedGame: {
                unlockedBiomes: ["forest", "desert"],
                bossKills: { forest: 2 },
            },
        });

        const item = (id: "forest" | "desert" | "tundra") =>
            screen.getByText(BIOMES[id].name).closest("li") as HTMLLIElement;
        expect(item("forest").textContent).toContain("✓ Boss defeated");
        expect(item("desert").textContent).not.toContain("Boss defeated");
        expect(item("tundra").textContent).not.toContain("Boss defeated");
    });

    it("shows no level or level range for any biome (#1162)", () => {
        renderWithProviders(<BiomeSelect />, {
            preloadedGame: { unlockedBiomes: ["forest", "desert", "tundra"] },
        });

        BIOME_IDS.forEach((id) => {
            const text = screen.getByText(BIOMES[id].name).closest("li")?.textContent ?? "";
            expect(text).not.toMatch(/\bLv\b|\blevel\b|\d+\s*[–-]\s*\d+/i);
        });
    });
});
