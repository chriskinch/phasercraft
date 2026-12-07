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

    it('lists a species\' scroll schools, each "?" until a seal of it is looted', () => {
        renderWithProviders(<Bestiary />, {
            preloadedGame: {
                bestiary: { imp: { kills: 4, seenDrops: ["sealed:fire", "sealed:frost"] } },
            },
        });

        fireEvent.click(creatures().getByRole("button", { name: "Imp" }));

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

        fireEvent.click(minibosses().getByRole("button", { name: "Troll Miniboss" }));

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
        const panel = within(screen.getByRole("group", { name: "Filters" }));
        // Only what was seen: no unseen drop (cloth) is offered.
        expect(panel.queryByRole("button", { name: /cloth/i })).toBeNull();

        fireEvent.click(panel.getByRole("button", { name: /scrap/i }));
        expect(
            creatures()
                .getAllByRole("button")
                .map((b) => b.getAttribute("aria-label"))
        ).toEqual(["Imp", "Orc"]);
        expect(screen.queryByRole("list", { name: "Minibosses" })).toBeNull();

        fireEvent.click(panel.getByRole("button", { name: "Fire scroll" }));
        expect(
            creatures()
                .getAllByRole("button")
                .map((b) => b.getAttribute("aria-label"))
        ).toEqual(["Imp"]);
        expect(screen.getByRole("button", { name: "Filter (2)" })).toBeInTheDocument();

        fireEvent.click(panel.getByRole("button", { name: /orc tooth/i }));
        expect(screen.getByText("No creatures match")).toBeInTheDocument();

        fireEvent.click(panel.getByRole("button", { name: "Clear" }));
        expect(creatures().getAllByRole("button")).toHaveLength(Object.keys(enemyTypes).length);
    });

    it("offers nothing to filter by on a fresh save", () => {
        renderWithProviders(<Bestiary />, { preloadedGame: { bestiary: {} } });
        fireEvent.click(screen.getByRole("button", { name: "Filter" }));
        expect(screen.getByText("Slay creatures to filter by their drops")).toBeInTheDocument();
    });
});
