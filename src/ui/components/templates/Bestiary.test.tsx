import { describe, it, expect } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import Bestiary from "@components/Bestiary";
import enemyTypes from "@config/enemies";
import { HIDDEN_DROPS } from "@/lib/bestiary";
import { BIOME_IDS, BIOMES, biomeSpecies } from "@/scenes/biomes/biomes";

// The bestiary screen (#636): silhouettes until the first kill, then the
// species' name, kills and its drops — each "???" until picked up from it.

const list = () => within(screen.getByRole("region", { name: "Creature list" }));
// A creature can live in several biomes: its first tile.
const tile = (name: string) => list().getAllByRole("button", { name })[0]!;
const shown = () =>
    list()
        .queryAllByRole("button")
        .map((b) => b.getAttribute("aria-label"));
// Tiles per biome: its creatures, its boss (#1156), and the creatures' minibosses.
const listed = BIOME_IDS.reduce((n, biome) => n + biomeSpecies(BIOMES[biome]).length, 0);
const bosses = BIOME_IDS.length;
const details = () => within(screen.getByRole("region", { name: "Creature details" }));

describe("Bestiary template", () => {
    it("shows every species as an unknown silhouette on a fresh save", () => {
        renderWithProviders(<Bestiary />, { preloadedGame: { bestiary: {} } });

        expect(list().getAllByRole("button", { name: "Unknown creature" })).toHaveLength(
            listed - bosses
        );
        expect(list().getAllByRole("button", { name: "Unknown miniboss" })).toHaveLength(
            listed - bosses
        );
        expect(list().getAllByRole("button", { name: "Unknown boss" })).toHaveLength(bosses);
        for (const biome of BIOME_IDS)
            expect(list().getByRole("heading", { name: BIOMES[biome].name })).toBeInTheDocument();
        expect(
            list()
                .getAllByTestId("creature-portrait")
                .every((p) => p.dataset.silhouette === "true")
        ).toBe(true);
        expect(details().getByText("???")).toBeInTheDocument();
        expect(details().getByText("Not yet slain")).toBeInTheDocument();
        expect(details().queryByRole("list", { name: "Drops" })).toBeNull();
    });

    it("unlocks a species on its first kill, with its biomes and kill count", () => {
        renderWithProviders(<Bestiary />, {
            preloadedGame: { bestiary: { imp: { kills: 3, seenDrops: [] } } },
        });

        fireEvent.click(tile("Imp"));

        expect(details().getByRole("heading", { name: "Imp" })).toBeInTheDocument();
        expect(details().getByText("Forest, Desert")).toBeInTheDocument();
        expect(details().getByText("Slain: 3")).toBeInTheDocument();
        expect(details().getByTestId("creature-portrait").dataset.silhouette).toBeUndefined();
    });

    it("unlocks a miniboss apart from its creature", () => {
        renderWithProviders(<Bestiary />, {
            preloadedGame: {
                bestiary: { "miniboss:orc": { kills: 1, seenDrops: ["orc-tooth"] } },
            },
        });

        expect(list().queryByRole("button", { name: "Orc" })).toBeNull();
        fireEvent.click(tile("Orc Miniboss"));

        expect(details().getByRole("heading", { name: "Orc Miniboss" })).toBeInTheDocument();
        expect(details().getByText("Slain: 1")).toBeInTheDocument();
        expect(details().getByText("Orc Tooth")).toBeInTheDocument();
    });

    it("reveals only the drops picked up from that species, bar coins, gems, scrolls and schematics", () => {
        renderWithProviders(<Bestiary />, {
            preloadedGame: {
                bestiary: {
                    fungant: {
                        kills: 1,
                        seenDrops: ["coin", "scroll", "schematic", "spore-cap", "scrap"],
                    },
                },
            },
        });

        fireEvent.click(tile("Fungant"));

        const drops = within(details().getByRole("list", { name: "Drops" })).getAllByRole(
            "listitem"
        );
        expect(drops).toHaveLength(
            enemyTypes.fungant.loot_table.filter((e) => !HIDDEN_DROPS.has(e.name)).length
        );
        const seen = drops.filter((d) => d.dataset.seen === "true");
        expect(seen.map((d) => d.textContent).sort()).toEqual(["Scrap", "Spore Cap"]);
        expect(details().queryByText("Coins")).toBeNull();
        expect(details().queryByText("Spell scroll")).toBeNull();
        expect(details().queryByText("Schematic")).toBeNull();
    });

    it('shows a "?" tile for a looted random special, which has no one sprite', () => {
        renderWithProviders(<Bestiary />, {
            preloadedGame: { bestiary: { boar: { kills: 1, seenDrops: ["special"] } } },
        });

        fireEvent.click(tile("Boar"));

        const special = details().getByText("Special item").closest("li") as HTMLElement;
        expect(within(special).getByTestId("mystery-icon")).toHaveTextContent("?");
        expect(details().getAllByTestId("mystery-icon")).toHaveLength(1);
    });

    it('lists a species\' scroll schools, each "?" until a seal of it is looted', () => {
        renderWithProviders(<Bestiary />, {
            preloadedGame: {
                bestiary: { imp: { kills: 4, seenDrops: ["sealed:fire", "sealed:frost"] } },
            },
        });

        fireEvent.click(tile("Imp"));

        const schools = within(details().getByRole("list", { name: "Scroll schools" }))
            .getAllByRole("listitem")
            .map((li) => [li.dataset.revealed, li.textContent?.trim()]);
        expect(schools).toEqual([
            ["true", "Fire"],
            ["false", "?"],
        ]);
        expect(details().getByLabelText("Unknown school")).toBeInTheDocument();
    });

    it("reveals a miniboss's species schools from its own drops only", () => {
        renderWithProviders(<Bestiary />, {
            preloadedGame: {
                bestiary: {
                    troll: { kills: 1, seenDrops: ["sealed:frost"] },
                    "miniboss:troll": { kills: 1, seenDrops: ["sealed:earth"] },
                },
            },
        });

        fireEvent.click(tile("Troll Miniboss"));

        const items = within(details().getByRole("list", { name: "Scroll schools" })).getAllByRole(
            "listitem"
        );
        expect(items.map((li) => li.textContent?.trim())).toEqual(["?", "Earth"]);
    });

    it("hides scroll schools until the first kill", () => {
        renderWithProviders(<Bestiary />, { preloadedGame: { bestiary: {} } });

        expect(details().queryByRole("list", { name: "Scroll schools" })).toBeNull();
    });

    it("filters to entries seen dropping every selected item and school", () => {
        renderWithProviders(<Bestiary />, {
            preloadedGame: {
                bestiary: {
                    imp: { kills: 2, seenDrops: ["scrap", "sealed:fire"] },
                    orc: { kills: 1, seenDrops: ["scrap", "orc-tooth"] },
                    "miniboss:orc": { kills: 1, seenDrops: ["orc-tooth"] },
                },
            },
        });

        fireEvent.click(screen.getByRole("button", { name: "Filter" }));
        // Full pane: the lists give way to every option, seen or not.
        expect(screen.queryByRole("region", { name: "Creature list" })).toBeNull();
        const panel = within(screen.getByRole("region", { name: "Filters" }));
        expect(panel.getByRole("button", { name: /cloth/i })).toBeInTheDocument();

        fireEvent.click(panel.getByRole("button", { name: /scrap/i }));
        fireEvent.click(panel.getByRole("button", { name: "Fire scroll" }));
        fireEvent.click(panel.getByRole("button", { name: "Apply" }));

        expect(new Set(shown())).toEqual(new Set(["Imp"]));
        expect(screen.getByRole("button", { name: "Filter (2)" })).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Filter (2)" }));
        fireEvent.click(screen.getByRole("button", { name: "Clear" }));
        fireEvent.click(screen.getByRole("button", { name: "Apply" }));
        expect(shown()).toHaveLength(listed * 2 - bosses);
    });

    it("hints at the biome of an unseen drop without showing its holder", () => {
        renderWithProviders(<Bestiary />, { preloadedGame: { bestiary: {} } });

        fireEvent.click(screen.getByRole("button", { name: "Filter" }));
        fireEvent.click(screen.getByRole("button", { name: /orc tooth/i }));
        fireEvent.click(screen.getByRole("button", { name: "Apply" }));

        const orcBiomes = BIOME_IDS.filter((biome) =>
            (BIOMES[biome].enemies as string[]).includes("orc")
        );
        expect(
            list()
                .getAllByRole("heading")
                .map((h) => h.textContent)
        ).toEqual(orcBiomes.map((biome) => BIOMES[biome].name));
        expect(shown()).toEqual([]);
        expect(list().getAllByText("Not yet found here")).toHaveLength(orcBiomes.length);
    });

    it("cancels without changing the filter", () => {
        renderWithProviders(<Bestiary />, { preloadedGame: { bestiary: {} } });

        fireEvent.click(screen.getByRole("button", { name: "Filter" }));
        fireEvent.click(screen.getByRole("button", { name: /orc tooth/i }));
        fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

        expect(screen.getByRole("button", { name: "Filter" })).toBeInTheDocument();
        expect(shown()).toHaveLength(listed * 2 - bosses);
    });
});
