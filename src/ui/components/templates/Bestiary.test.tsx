import { describe, it, expect } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { renderWithProviders } from "@ui/test-utils/renderWithProviders";
import Bestiary from "@components/Bestiary";
import enemyTypes from "@config/enemies.json";
import { HIDDEN_DROPS } from "@/lib/bestiary";

// The bestiary screen (#636): silhouettes until the first kill, then the
// species' name, kills and its drops — each "???" until picked up from it.

const creatures = () => within(screen.getByRole("list", { name: "Creatures" }));
const minibosses = () => within(screen.getByRole("list", { name: "Minibosses" }));
const details = () => within(screen.getByRole("region", { name: "Creature details" }));

describe("Bestiary template", () => {
    it("shows every species as an unknown silhouette on a fresh save", () => {
        renderWithProviders(<Bestiary />, { preloadedGame: { bestiary: {} } });

        const tiles = creatures().getAllByRole("button", { name: "Unknown creature" });
        expect(tiles).toHaveLength(Object.keys(enemyTypes).length);
        expect(minibosses().getAllByRole("button", { name: "Unknown miniboss" })).toHaveLength(
            Object.keys(enemyTypes).length
        );
        expect(
            creatures()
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

        fireEvent.click(creatures().getByRole("button", { name: "Imp" }));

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

        expect(creatures().queryByRole("button", { name: "Orc" })).toBeNull();
        fireEvent.click(minibosses().getByRole("button", { name: "Orc Miniboss" }));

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

        fireEvent.click(creatures().getByRole("button", { name: "Fungant" }));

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
});
